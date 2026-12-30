import { Prisma } from "../../../../../prisma/generated/prisma/client";
import createError from "http-errors";
import { Decimal } from "@/lib/decimal";
import { prisma } from "@/lib/prisma";
import type { TenantActor } from "@/lib/tenant";
import { BranchesService } from "@/modules/branches/service";
import { ItemStockService } from "../../../items/stock/service";
import { OrderService } from "../../service";
import { PurchaseOrdersService } from "../service";
import { ReceiptsFormatter } from "./formatter";
import { receiptSelect, type ReceiveModel } from "./model";

/** One validated receipt request row paired with its exact target movement. */
type PreparedReceipt = {
  lineUuid: string;
  destination: string;
  quantity: Prisma.Decimal;
  notes: string | null;
};

export abstract class ReceiveService {
  static async receive(
    actor: TenantActor,
    orderUuid: string,
    body: ReceiveModel["body"],
  ): Promise<ReceiveModel["created"]> {
    const organizationId = actor.organizationId;
    if (body.requestKey.toLowerCase().startsWith("direct:"))
      throw new createError.UnprocessableEntity(
        "Request keys beginning with direct: are reserved for direct receipts",
      );
    // PostgreSQL canonicalizes UUID columns to lowercase; normalize the public
    // identities before duplicate detection and replay comparison so an
    // uppercase retry of the same request is still the same request.
    const lineUuids = body.items.map((entry) => entry.lineUuid.toLowerCase());
    if (new Set(lineUuids).size !== lineUuids.length)
      throw new createError.UnprocessableEntity(
        "Each purchase line can appear only once per receipt request",
      );
    // A branch-origin order defaults each destination to its source branch; a
    // company-origin order has no physical origin and needs an explicit one.
    const existingOrder = await PurchaseOrdersService.resolve(
      prisma,
      organizationId,
      orderUuid,
    );
    const originUuid = existingOrder.branch?.uuid ?? null;
    const prepared: PreparedReceipt[] = body.items.map((entry) => {
      const destination = (entry.branchUuid ?? originUuid)?.toLowerCase();
      if (destination === undefined)
        throw new createError.UnprocessableEntity(
          "Every receipt entry needs a destination branch for a company-origin purchase order",
        );
      return {
        lineUuid: entry.lineUuid.toLowerCase(),
        destination,
        quantity: OrderService.quantity(entry.quantity),
        notes: ItemStockService.notes(entry.notes),
      };
    });
    const branchUuids = [...new Set(prepared.map((row) => row.destination))];
    // A committed request is immutable and replayable regardless of later
    // order status, branch deactivation or a stale version, so replay is
    // resolved before any branch lifecycle guard is required.
    const replay = await ReceiveService.replay(
      prisma,
      organizationId,
      existingOrder,
      body.requestKey,
      prepared,
    );
    if (replay !== null) return replay;
    return PurchaseOrdersService.write(
      organizationId,
      branchUuids,
      async (db) => {
        const order = await PurchaseOrdersService.resolve(
          db,
          organizationId,
          orderUuid,
        );
        // Re-check inside the transaction: a concurrent first commit with the
        // same key wins before this transaction mutates anything.
        const committed = await ReceiveService.replay(
          db,
          organizationId,
          order,
          body.requestKey,
          prepared,
        );
        if (committed !== null) return committed;
        if (order.status !== 20)
          throw new createError.UnprocessableEntity(
            "Only placed orders can be received",
          );
        await PurchaseOrdersService.claim(
          db,
          organizationId,
          order.id,
          body.version,
          {},
        );
        await ItemStockService.lock(db);
        const branches = new Map<string, number>();
        for (const branchUuid of branchUuids) {
          const branch = await BranchesService.requireByUuid(
            db,
            organizationId,
            branchUuid,
            { active: true, lock: "none" },
          );
          branches.set(branchUuid, branch.id);
        }
        let provisionChanged = false;
        for (const request of prepared) {
          const line = await db.purchaseOrderLineItem.findFirst({
            where: {
              organizationId,
              uuid: request.lineUuid,
              orderId: order.id,
            },
            select: {
              id: true,
              uuid: true,
              quantity: true,
              received: true,
              packQuantityNative: true,
              unitCode: true,
              purchasePrice: true,
              discount: true,
              item: { select: { id: true, uuid: true } },
            },
          });
          if (!line)
            throw new createError.NotFound("Purchase order line was not found");
          const branchId = branches.get(request.destination);
          if (branchId === undefined)
            throw new createError.InternalServerError(
              "Receipt destination branch was not resolved",
            );
          const posted = await ReceiveService.post(db, actor, {
            order: { id: order.id, uuid: order.uuid },
            line,
            branchId,
            branchUuid: request.destination,
            requestKey: body.requestKey,
            quantity: request.quantity,
            notes: request.notes,
            acceptExcess: body.acceptExcess,
          });
          provisionChanged ||= posted.provisionChanged;
        }
        // The open provision values each line at the greater of ordered and
        // received, so it changes only when a saved line now exceeds its plan.
        // Refresh the stored total and reservation once in that case, while
        // the order lock is still held.
        if (provisionChanged)
          await PurchaseOrdersService.recalculate(db, actor, order.id);
        const created = await db.purchaseReceipt.findMany({
          where: {
            organizationId,
            orderId: order.id,
            requestKey: body.requestKey,
          },
          select: receiptSelect,
          orderBy: { id: "asc" },
        });
        return {
          orderVersion: order.version + 1,
          receipts: created.map((row) => ReceiptsFormatter.toReceipt(row)),
        };
      },
    );
  }

  /**
   * Posts one immutable delivery event: validates the cumulative quantity and
   * exact stock precision, adds the branch balance with its item tracking
   * entry, snapshots the line facts on the receipt and advances the line's
   * received quantity. Callers hold the order lock and own the transaction.
   */
  static async post(
    db: Prisma.TransactionClient,
    actor: TenantActor,
    input: {
      order: { id: number; uuid: string };
      line: {
        id: number;
        uuid: string;
        quantity: Prisma.Decimal;
        received: Prisma.Decimal;
        packQuantityNative: Prisma.Decimal | null;
        unitCode: string | null;
        purchasePrice: Prisma.Decimal | null;
        discount: Prisma.Decimal | null;
        item: { id: number; uuid: string } | null;
      };
      branchId: number;
      branchUuid: string;
      requestKey: string;
      quantity: Prisma.Decimal;
      notes: string | null;
      acceptExcess?: boolean;
      occurredAt?: Date;
    },
  ): Promise<{ provisionChanged: boolean }> {
    const { line, quantity } = input;
    if (!line.item)
      throw new createError.UnprocessableEntity("Line has no item");
    const nextReceived = line.received.plus(quantity);
    if (nextReceived.gte(10_000_000_000))
      throw new createError.UnprocessableEntity(
        "Received quantity exceeds the supported precision",
      );
    const pack = line.packQuantityNative ?? new Decimal(1);
    if (pack.lte(0))
      throw new createError.UnprocessableEntity(
        "Line pack quantity must be greater than zero",
      );
    const stockQuantity = quantity.mul(pack);
    if (
      stockQuantity.lte(0) ||
      stockQuantity.decimalPlaces() > 5 ||
      stockQuantity.gte(new Decimal(10).pow(15))
    )
      throw new createError.UnprocessableEntity(
        "Stock quantity exceeds the supported precision",
      );
    if (nextReceived.gt(line.quantity) && input.acceptExcess !== true)
      throw new createError.UnprocessableEntity(
        "Receipt exceeds the ordered quantity; confirm accepting excess",
      );
    const organizationId = actor.organizationId;
    const provisionChanged = nextReceived.gt(line.quantity);
    await ItemStockService.change(
      db,
      {
        organizationId,
        branchId: input.branchId,
        branchUuid: input.branchUuid,
        userId: actor.userId,
      },
      line.item.id,
      "add",
      stockQuantity,
      {
        trackingType: 70,
        notes: input.notes,
        deltas: {
          purchaseOrderUuid: input.order.uuid,
          lineUuid: line.uuid,
          quantity: quantity.toString(),
          requestKey: input.requestKey,
        },
      },
    );
    await db.purchaseReceipt.create({
      data: {
        organizationId,
        orderId: input.order.id,
        lineId: line.id,
        branchId: input.branchId,
        itemId: line.item.id,
        itemUuid: line.item.uuid,
        quantity,
        stockQuantity,
        unitCode: line.unitCode,
        packQuantityNative: line.packQuantityNative,
        purchasePrice: line.purchasePrice,
        discount: line.discount,
        notes: input.notes,
        createdById: actor.userId,
        requestKey: input.requestKey,
        ...(input.occurredAt === undefined
          ? {}
          : { occurredAt: input.occurredAt }),
      },
    });
    await db.purchaseOrderLineItem.update({
      where: { organizationId_id: { organizationId, id: line.id } },
      data: { organizationId, received: nextReceived },
    });
    return { provisionChanged };
  }

  /**
   * Immutable replay of one request key. The committed events must match the
   * caller's exact intent: one event per requested line, the same destination
   * branch per line, the same normalized order quantity and the same notes.
   */
  private static async replay(
    db: Prisma.TransactionClient | typeof prisma,
    organizationId: string,
    order: { uuid: string; version: number },
    requestKey: string,
    requests: readonly PreparedReceipt[],
  ): Promise<ReceiveModel["created"] | null> {
    const rows = await db.purchaseReceipt.findMany({
      where: { organizationId, requestKey },
      select: receiptSelect,
      orderBy: { id: "asc" },
    });
    if (rows.length === 0) return null;
    const mismatch = () =>
      new createError.Conflict(
        "This receipt request key was already used for a different delivery",
      );
    if (rows.length !== requests.length) throw mismatch();
    const byLine = new Map(rows.map((row) => [row.line.uuid, row]));
    if (byLine.size !== rows.length) throw mismatch();
    for (const request of requests) {
      const row = byLine.get(request.lineUuid);
      if (!row || row.order.uuid !== order.uuid) throw mismatch();
      if (row.branch.uuid !== request.destination) throw mismatch();
      if (!row.quantity.equals(request.quantity)) throw mismatch();
      if (row.notes !== request.notes) throw mismatch();
    }
    return {
      orderVersion: order.version,
      receipts: rows.map((row) => ReceiptsFormatter.toReceipt(row)),
    };
  }

  static async index(
    actor: TenantActor,
    orderUuid: string,
    query: ReceiveModel["query"],
  ): Promise<ReceiveModel["list"]> {
    const organizationId = actor.organizationId;
    const order = await PurchaseOrdersService.resolve(
      prisma,
      organizationId,
      orderUuid,
    );
    const where: Prisma.PurchaseReceiptWhereInput = {
      organizationId,
      orderId: order.id,
    };
    if (query.lineUuid !== undefined) {
      const line = await prisma.purchaseOrderLineItem.findFirst({
        where: { organizationId, orderId: order.id, uuid: query.lineUuid },
        select: { id: true },
      });
      if (!line)
        throw new createError.NotFound("Purchase order line was not found");
      where.lineId = line.id;
    }
    if (query.branchUuid !== undefined)
      where.branchId = (
        await BranchesService.requireByUuid(
          prisma,
          organizationId,
          query.branchUuid,
          { active: false },
        )
      ).id;
    const [rows, total] = await prisma.$transaction([
      prisma.purchaseReceipt.findMany({
        where,
        select: receiptSelect,
        orderBy: [{ id: "desc" }],
        take: query.limit,
        skip: query.offset,
      }),
      prisma.purchaseReceipt.count({ where }),
    ]);
    return {
      items: rows.map((row) => ReceiptsFormatter.toReceipt(row)),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }
}
