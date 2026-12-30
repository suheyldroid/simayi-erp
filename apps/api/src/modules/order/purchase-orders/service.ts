import { Prisma } from "../../../../prisma/generated/prisma/client";
import createError from "http-errors";
import { Decimal, decimal } from "@/lib/decimal";
import { prisma } from "@/lib/prisma";
import type { TenantActor } from "@/lib/tenant";
import { CatalogService } from "@/lib/catalog";
import { BranchesService } from "@/modules/branches/service";
import { reservationStatus } from "../../finance/model";
import { FinanceService } from "../../finance/service";
import { SupplierService } from "../../supplier/service";
import { OrderService } from "../service";
import { PurchaseOrdersFormatter } from "./formatter";
import {
  purchaseOrderSelect,
  purchaseOrderStatuses,
  type PurchaseOrdersDatabase,
  type PurchaseOrdersModel,
  type PurchaseOrdersRecord,
} from "./model";

const open = new Set([10, 20, 25]);
const maximumAmount = new Decimal(10).pow(13);

export abstract class PurchaseOrdersService {
  static flag(
    value: boolean | "true" | "false" | undefined,
  ): boolean | undefined {
    if (value === undefined) return undefined;
    return value === true || value === "true";
  }

  static assertOpen(order: { status: number }): void {
    if (!open.has(order.status))
      throw new createError.UnprocessableEntity(
        "Completed and cancelled orders are read-only",
      );
  }

  /**
   * Branch lifecycle locks come first (deterministic branch order), then the
   * purchase order lock. Callers pass every branch whose balance or lifecycle
   * this write depends on; stale/deactivated branches fail before any write.
   */
  static async write<T>(
    organizationId: string,
    branchUuids: readonly (string | null | undefined)[],
    run: (db: Prisma.TransactionClient) => Promise<T>,
    isolationLevel: Prisma.TransactionIsolationLevel = Prisma
      .TransactionIsolationLevel.Serializable,
  ): Promise<T> {
    return prisma.$transaction(
      async (db) => {
        const branches = [
          ...new Set(
            branchUuids.filter((uuid): uuid is string => uuid != null),
          ),
        ].sort();
        for (const branchUuid of branches)
          await BranchesService.requireByUuid(db, organizationId, branchUuid, {
            active: true,
            lock: "shared",
          });
        // pg_advisory_xact_lock returns void; execute it without a result row.
        await db.$executeRaw(
          Prisma.sql`SELECT pg_advisory_xact_lock(814206::bigint)`,
        );
        return run(db);
      },
      { isolationLevel },
    );
  }

  /** Integer-internal lookup scoped to the actor organization. */
  static async load(
    db: PurchaseOrdersDatabase,
    organizationId: string,
    id: number,
  ): Promise<PurchaseOrdersRecord> {
    const row = await db.purchaseOrder.findUnique({
      where: { organizationId_id: { organizationId, id: id } },
      select: purchaseOrderSelect,
    });
    if (!row) throw new createError.NotFound("Purchase order was not found");
    return row;
  }

  /** Public UUID boundary; cross-organization UUIDs stay invisible. */
  static async resolve(
    db: PurchaseOrdersDatabase,
    organizationId: string,
    uuid: string,
  ): Promise<PurchaseOrdersRecord> {
    const row = await db.purchaseOrder.findFirst({
      where: { organizationId, uuid },
      select: purchaseOrderSelect,
    });
    if (!row) throw new createError.NotFound("Purchase order was not found");
    return row;
  }

  static async claim(
    db: Prisma.TransactionClient,
    organizationId: string,
    id: number,
    version: number,
    data: Prisma.PurchaseOrderUncheckedUpdateManyInput,
  ): Promise<void> {
    const saved = await db.purchaseOrder.updateMany({
      where: { organizationId, id, version },
      data: {
        organizationId,
        ...data,
        version: { increment: 1 },
        updatedAt: new Date(),
      },
    });
    if (saved.count !== 1)
      throw new createError.Conflict(
        "The purchase order was changed. Reload and retry.",
      );
  }

  static async supplier(
    db: PurchaseOrdersDatabase,
    organizationId: string,
    uuid: string,
  ) {
    return SupplierService.loadByUuid(db, organizationId, uuid);
  }

  /**
   * Shared creation of an ordinary purchase order row. Callers own the write
   * transaction, its locks and any reservation or completion write that must
   * land atomically with the order.
   */
  static async create(
    db: Prisma.TransactionClient,
    actor: TenantActor,
    input: {
      supplierId: number;
      branchId: number | null;
      reference?: string;
      description?: string;
      link?: string;
      supplierReference?: string;
      startDate?: string | null;
      targetDate?: string | null;
      barcodeData?: string;
      status?: number;
      issueDate?: Date | null;
    },
  ): Promise<PurchaseOrdersRecord> {
    const organizationId = actor.organizationId;
    const reference = await OrderService.reference(
      "PURCHASEORDER_REFERENCE_PATTERN",
      input.reference,
      async () =>
        (
          await db.purchaseOrder.aggregate({
            where: { organizationId },
            _max: { referenceInt: true },
          })
        )._max.referenceInt ?? 0n,
      async (value) =>
        (await db.purchaseOrder.findUnique({
          where: {
            organizationId_reference: { organizationId, reference: value },
          },
          select: { id: true },
        })) != null,
    );
    const barcode = CatalogService.barcode(input.barcodeData ?? "");
    return db.purchaseOrder.create({
      data: {
        organizationId,
        reference: reference.reference,
        referenceInt: reference.referenceInt,
        description: input.description?.trim() ?? "",
        link: input.link?.trim() ?? "",
        supplierReference: input.supplierReference?.trim() ?? "",
        supplierId: input.supplierId,
        branchId: input.branchId,
        startDate: OrderService.optionalDay(input.startDate) ?? null,
        targetDate: OrderService.optionalDay(input.targetDate) ?? null,
        createdById: actor.userId,
        updatedAt: new Date(),
        barcodeData: barcode.barcodeData,
        barcodeHash: barcode.barcodeHash,
        status: input.status ?? 10,
        issueDate: input.issueDate ?? null,
      },
      select: purchaseOrderSelect,
    });
  }

  /**
   * Exact subtotal of priced item and extra lines. Missing prices remain
   * explicit so completion can reject them without treating them as zero.
   * Open orders value each item at the greater of ordered and received so an
   * accepted over-delivery never understates the provision; completed orders
   * value only received items, skipping zero-received lines entirely.
   */
  static async totals(
    db: Prisma.TransactionClient,
    organizationId: string,
    orderId: number,
    mode: "open" | "completed",
  ): Promise<{
    total: Prisma.Decimal | null;
    missingPriceCount: number;
    lineCount: number;
    hasIncompleteDelivery: boolean;
  }> {
    const lines = await db.purchaseOrderLineItem.findMany({
      where: { organizationId, orderId },
      select: {
        quantity: true,
        received: true,
        purchasePrice: true,
        discount: true,
      },
    });
    const extras = await db.purchaseOrderExtraLine.findMany({
      where: { organizationId, orderId },
      select: {
        quantity: true,
        price: true,
        discount: true,
      },
    });
    let amount = new Decimal(0);
    let missingPriceCount = 0;
    let lineCount = 0;
    let hasIncompleteDelivery = false;
    const add = (
      quantity: Prisma.Decimal,
      price: Prisma.Decimal | null,
      discount: Prisma.Decimal,
    ) => {
      lineCount += 1;
      if (price === null) {
        missingPriceCount += 1;
        return;
      }
      amount = amount.plus(
        quantity.mul(price).mul(new Decimal(1).minus(discount.div(100))),
      );
    };
    for (const line of lines) {
      if (mode === "completed") {
        hasIncompleteDelivery ||= line.received.lt(line.quantity);
        if (line.received.lte(0)) continue;
        add(line.received, line.purchasePrice, line.discount);
        continue;
      }
      const quantity = line.received.gt(line.quantity)
        ? line.received
        : line.quantity;
      add(quantity, line.purchasePrice, line.discount);
    }
    for (const extra of extras)
      add(extra.quantity, extra.price, extra.discount);
    return {
      total: lineCount > missingPriceCount ? amount.toDecimalPlaces(6) : null,
      missingPriceCount,
      lineCount,
      hasIncompleteDelivery,
    };
  }

  /**
   * Recomputes the stored total, then refreshes the finance reservation of an
   * open order in the same transaction. The caller already holds the order lock,
   * so the finance lock stays last.
   */
  static async recalculate(
    db: Prisma.TransactionClient,
    actor: TenantActor,
    orderId: number,
  ): Promise<void> {
    const organizationId = actor.organizationId;
    const order = await PurchaseOrdersService.load(db, organizationId, orderId);
    const totals = await PurchaseOrdersService.totals(
      db,
      organizationId,
      orderId,
      "open",
    );
    const rounded = totals.total === null ? null : totals.total.toFixed(6);
    if (rounded) decimal(rounded, 6, 13);
    await db.purchaseOrder.update({
      where: { organizationId_id: { organizationId, id: orderId } },
      data: { organizationId, totalPrice: rounded },
    });
    if (!open.has(order.status)) return;
    const reservation = await FinanceService.purchaseReservation(
      db,
      organizationId,
      order.id,
    );
    if (reservation !== null && reservation.status !== reservationStatus.onHold)
      return;
    await FinanceService.savePurchaseReservation(db, actor, {
      purchaseOrderId: order.id,
      purchaseOrderReference: order.reference,
      supplierId: order.supplierId,
      amount: totals.total ?? new Decimal(0),
      pricingIncomplete: totals.lineCount === 0 || totals.missingPriceCount > 0,
      pricingIssueCount: totals.missingPriceCount,
    });
  }

  /** Edits an order line and refreshes the parent order in the same write. */
  static async changeUuid<T>(
    actor: TenantActor,
    uuid: string,
    version: number,
    change: (
      db: Prisma.TransactionClient,
      order: PurchaseOrdersRecord,
    ) => Promise<T>,
  ): Promise<T> {
    return PurchaseOrdersService.edit(
      actor,
      uuid,
      version,
      [],
      change,
      (result) => result,
    );
  }

  private static async edit<T, R>(
    actor: TenantActor,
    uuid: string,
    version: number,
    branchUuids: readonly string[],
    change: (
      db: Prisma.TransactionClient,
      order: PurchaseOrdersRecord,
    ) => Promise<T>,
    present: (result: T, db: Prisma.TransactionClient) => R | Promise<R>,
  ): Promise<R> {
    const organizationId = actor.organizationId;
    return PurchaseOrdersService.write(
      organizationId,
      branchUuids,
      async (db) => {
        const order = await PurchaseOrdersService.resolve(
          db,
          organizationId,
          uuid,
        );
        PurchaseOrdersService.assertOpen(order);
        await PurchaseOrdersService.claim(
          db,
          organizationId,
          order.id,
          version,
          {},
        );
        const result = await change(db, order);
        await PurchaseOrdersService.recalculate(db, actor, order.id);
        return present(result, db);
      },
    );
  }

  static async index(
    actor: TenantActor,
    query: PurchaseOrdersModel["query"],
  ): Promise<PurchaseOrdersModel["list"]> {
    const organizationId = actor.organizationId;
    if (query.status !== undefined && !purchaseOrderStatuses.has(query.status))
      throw new createError.UnprocessableEntity(
        "Unknown purchase order status",
      );
    const isOpen = PurchaseOrdersService.flag(query.open);
    // Company mode (no branch context) sees every origin. A branch context
    // lists only orders that originated there unless the caller names an
    // explicit origin or asks for company-origin orders.
    const company = PurchaseOrdersService.flag(query.company);
    let origin: number | null | undefined;
    if (query.branchUuid !== undefined)
      origin = (
        await BranchesService.requireByUuid(
          prisma,
          organizationId,
          query.branchUuid,
          { active: false },
        )
      ).id;
    else if (company === true) origin = null;
    else if (actor.branchId !== null) origin = actor.branchId;
    const where: Prisma.PurchaseOrderWhereInput = {
      organizationId,
      AND: [
        origin === undefined ? {} : { branchId: origin },
        query.supplierUuid === undefined
          ? {}
          : { supplier: { is: { organizationId, uuid: query.supplierUuid } } },
        query.status === undefined ? {} : { status: query.status },
        isOpen ? { status: { in: [...open] } } : {},
        query.search
          ? {
              OR: [
                { reference: { contains: query.search, mode: "insensitive" } },
                {
                  supplierReference: {
                    contains: query.search,
                    mode: "insensitive",
                  },
                },
                {
                  description: { contains: query.search, mode: "insensitive" },
                },
                {
                  supplier: {
                    organizationId,
                    name: { contains: query.search, mode: "insensitive" },
                  },
                },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await prisma.$transaction([
      prisma.purchaseOrder.findMany({
        where,
        select: purchaseOrderSelect,
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        take: query.limit,
        skip: query.offset,
      }),
      prisma.purchaseOrder.count({ where }),
    ]);
    return {
      items: rows.map((row) => PurchaseOrdersFormatter.toOrder(row)),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  static async show(
    actor: TenantActor,
    uuid: string,
  ): Promise<PurchaseOrdersModel["order"]> {
    const organizationId = actor.organizationId;
    return PurchaseOrdersFormatter.toOrder(
      await PurchaseOrdersService.resolve(prisma, organizationId, uuid),
    );
  }

  static async store(actor: TenantActor, body: PurchaseOrdersModel["body"]) {
    const organizationId = actor.organizationId;
    // Omitted origin follows the caller's selected branch; an explicit null
    // always creates a company-origin order, even from a branch context.
    const originUuid =
      body.branchUuid === undefined ? actor.branchUuid : body.branchUuid;
    return PurchaseOrdersService.write(
      organizationId,
      [originUuid],
      async (db) => {
        const branchId =
          originUuid === null
            ? null
            : (
                await BranchesService.requireByUuid(
                  db,
                  organizationId,
                  originUuid,
                  { active: true, lock: "none" },
                )
              ).id;
        const supplier = await PurchaseOrdersService.supplier(
          db,
          organizationId,
          body.supplierUuid,
        );
        const created = await PurchaseOrdersService.create(db, actor, {
          supplierId: supplier.id,
          branchId,
          reference: body.reference,
          description: body.description,
          link: body.link,
          supplierReference: body.supplierReference,
          startDate: body.startDate,
          targetDate: body.targetDate,
          barcodeData: body.barcodeData,
        });
        // The order and its reservation are one transaction: the finance record
        // exists from creation, holds zero until priced lines appear, and is
        // flagged as pending pricing meanwhile.
        await PurchaseOrdersService.recalculate(db, actor, created.id);
        return PurchaseOrdersFormatter.toOrder(created);
      },
    );
  }

  static async update(
    actor: TenantActor,
    uuid: string,
    body: PurchaseOrdersModel["patch"],
  ) {
    const organizationId = actor.organizationId;
    return PurchaseOrdersService.edit(
      actor,
      uuid,
      body.version,
      body.branchUuid == null ? [] : [body.branchUuid],
      async (db, existing) => {
        // Origin is a commercial fact: it may only change while the order is
        // still a draft and no delivery event exists.
        let origin: number | null | undefined;
        if (body.branchUuid !== undefined) {
          const current = existing.branch?.uuid ?? null;
          if (body.branchUuid !== current) {
            if (existing.status !== 10)
              throw new createError.UnprocessableEntity(
                "The purchase origin cannot change after the order became operational",
              );
            const [events, received] = await Promise.all([
              db.purchaseReceipt.count({
                where: { organizationId, orderId: existing.id },
              }),
              db.purchaseOrderLineItem.count({
                where: {
                  organizationId,
                  orderId: existing.id,
                  received: { gt: new Prisma.Decimal(0) },
                },
              }),
            ]);
            if (events > 0 || received > 0)
              throw new createError.UnprocessableEntity(
                "The purchase origin cannot change after stock was received",
              );
            origin =
              body.branchUuid === null
                ? null
                : (
                    await BranchesService.requireByUuid(
                      db,
                      organizationId,
                      body.branchUuid,
                      { active: true, lock: "none" },
                    )
                  ).id;
          }
        }
        // PostgreSQL uuid columns canonicalize to lowercase; normalize the
        // input before change detection so casing alone is not a change.
        const supplierUuid =
          body.supplierUuid === undefined
            ? undefined
            : body.supplierUuid.toLowerCase();
        const supplierChanged =
          supplierUuid !== undefined &&
          supplierUuid !== (existing.supplier?.uuid ?? null);
        if (
          supplierChanged &&
          (await db.purchaseOrderLineItem.count({
            where: { organizationId, orderId: existing.id },
          })) > 0
        )
          throw new createError.UnprocessableEntity(
            "Supplier cannot change after lines are added",
          );
        const supplier =
          supplierUuid === undefined
            ? null
            : await PurchaseOrdersService.supplier(
                db,
                organizationId,
                supplierUuid,
              );
        const barcode =
          body.barcodeData === undefined
            ? null
            : CatalogService.barcode(body.barcodeData);
        await db.purchaseOrder.update({
          where: {
            organizationId_id: { organizationId, id: existing.id },
          },
          data: {
            organizationId,
            ...(origin === undefined ? {} : { branchId: origin }),
            ...(supplier === null ? {} : { supplierId: supplier.id }),
            ...(body.description === undefined
              ? {}
              : { description: body.description.trim() }),
            ...(body.link === undefined ? {} : { link: body.link.trim() }),
            ...(body.supplierReference === undefined
              ? {}
              : { supplierReference: body.supplierReference.trim() }),
            ...(body.startDate === undefined
              ? {}
              : { startDate: OrderService.optionalDay(body.startDate) }),
            ...(body.targetDate === undefined
              ? {}
              : { targetDate: OrderService.optionalDay(body.targetDate) }),
            ...(barcode
              ? {
                  barcodeData: barcode.barcodeData,
                  barcodeHash: barcode.barcodeHash,
                }
              : {}),
          },
        });
        return existing.id;
      },
      async (id, db) =>
        PurchaseOrdersFormatter.toOrder(
          await PurchaseOrdersService.load(db, organizationId, id),
        ),
    );
  }

  static async place(actor: TenantActor, uuid: string, version: number) {
    return PurchaseOrdersService.transition(actor, uuid, version, (order) => {
      if (order.status !== 10 && order.status !== 25)
        throw new createError.UnprocessableEntity(
          "Only pending or on-hold orders can be placed",
        );
      return {
        status: 20,
        ...(order.status === 10 || order.issueDate == null
          ? { issueDate: OrderService.today() }
          : {}),
      };
    });
  }

  static async hold(actor: TenantActor, uuid: string, version: number) {
    return PurchaseOrdersService.transition(actor, uuid, version, (order) => {
      if (order.status !== 10 && order.status !== 20)
        throw new createError.UnprocessableEntity(
          "Only pending or placed orders can be put on hold",
        );
      return { status: 25 };
    });
  }

  static async cancel(actor: TenantActor, uuid: string, version: number) {
    const organizationId = actor.organizationId;
    return PurchaseOrdersService.transition(
      actor,
      uuid,
      version,
      async (order, db) => {
        PurchaseOrdersService.assertOpen(order);
        // Any receipt history, including legacy baselines, means stock was
        // received; cancellation never reverses stock.
        const [line, receipt] = await Promise.all([
          db.purchaseOrderLineItem.findFirst({
            where: {
              organizationId,
              orderId: order.id,
              received: { gt: new Prisma.Decimal(0) },
            },
            select: { id: true },
          }),
          db.purchaseReceipt.findFirst({
            where: {
              organizationId,
              orderId: order.id,
              quantity: { gt: new Prisma.Decimal(0) },
            },
            select: { id: true },
          }),
        ]);
        if (line || receipt)
          throw new createError.UnprocessableEntity(
            "Orders with received stock cannot be cancelled",
          );
        return { status: 40 };
      },
    );
  }

  /**
   * Validates the completed totals, closes the order and posts the purchase
   * payable. The caller holds the order lock in the write transaction; direct
   * receive reuses this after creating the order and its full receipt.
   */
  static async close(
    db: Prisma.TransactionClient,
    actor: TenantActor,
    order: PurchaseOrdersRecord,
    input: {
      version: number;
      acceptIncomplete?: boolean;
      day?: Date;
    },
  ): Promise<void> {
    const organizationId = actor.organizationId;
    if (order.status !== 20)
      throw new createError.UnprocessableEntity(
        "Only placed orders can be completed",
      );
    // Completion closes the reservation and posts a payable, not cash.
    const totals = await PurchaseOrdersService.totals(
      db,
      organizationId,
      order.id,
      "completed",
    );
    if (totals.lineCount === 0)
      throw new createError.UnprocessableEntity(
        "A purchase order with no received items or extra lines cannot be completed; cancel it instead",
      );
    if (totals.hasIncompleteDelivery && input.acceptIncomplete !== true)
      throw new createError.UnprocessableEntity(
        "Some lines are not fully received",
      );
    if (totals.missingPriceCount > 0)
      throw new createError.UnprocessableEntity(
        "Every received purchase line and extra line must have a price before completion",
      );
    if (totals.total === null)
      throw new createError.InternalServerError(
        "Purchase order total was not resolved",
      );
    const total = totals.total;
    if (total.gte(maximumAmount))
      throw new createError.UnprocessableEntity(
        "Purchase order total exceeds the supported amount",
      );
    const supplierUuid = order.supplier?.uuid ?? null;
    if (supplierUuid === null)
      throw new createError.UnprocessableEntity(
        "Assign a supplier before completing this purchase order",
      );
    const supplier = await db.supplier.findFirst({
      where: { organizationId, uuid: supplierUuid },
      select: { id: true },
    });
    if (!supplier)
      throw new createError.UnprocessableEntity(
        "The purchase order supplier is not available in this organization",
      );
    const completeDate = input.day ?? OrderService.today();
    await PurchaseOrdersService.claim(
      db,
      organizationId,
      order.id,
      input.version,
      {
        status: 30,
        completeDate,
        receivedById: actor.userId,
        totalPrice: total.toFixed(6),
      },
    );
    await FinanceService.finalizePurchase(db, actor, {
      purchaseOrderId: order.id,
      purchaseOrderReference: order.reference,
      supplierId: supplier.id,
      amount: total,
      occurredAt: completeDate,
      branchId: order.branchId,
    });
  }

  static async complete(
    actor: TenantActor,
    uuid: string,
    body: PurchaseOrdersModel["completeBody"],
  ) {
    const organizationId = actor.organizationId;
    return PurchaseOrdersService.write(organizationId, [], async (db) => {
      const order = await PurchaseOrdersService.resolve(
        db,
        organizationId,
        uuid,
      );
      await PurchaseOrdersService.close(db, actor, order, {
        version: body.version,
        acceptIncomplete: body.acceptIncomplete,
      });
      return PurchaseOrdersFormatter.toOrder(
        await PurchaseOrdersService.load(db, organizationId, order.id),
      );
    });
  }

  private static async transition(
    actor: TenantActor,
    uuid: string,
    version: number,
    data: (
      order: PurchaseOrdersRecord,
      db: Prisma.TransactionClient,
    ) =>
      | Prisma.PurchaseOrderUncheckedUpdateManyInput
      | Promise<Prisma.PurchaseOrderUncheckedUpdateManyInput>,
  ) {
    const organizationId = actor.organizationId;
    return PurchaseOrdersService.write(organizationId, [], async (db) => {
      const order = await PurchaseOrdersService.resolve(
        db,
        organizationId,
        uuid,
      );
      const patch = await data(order, db);
      if (
        typeof patch.status !== "number" ||
        !purchaseOrderStatuses.has(patch.status)
      )
        throw new createError.InternalServerError(
          "Purchase order status was not resolved",
        );
      await PurchaseOrdersService.claim(
        db,
        organizationId,
        order.id,
        version,
        patch,
      );
      // Cancelling drops a reservation without ever touching cash; placing or
      // holding keeps it reserved until completion or cancellation.
      if (patch.status === 40)
        await FinanceService.releasePurchaseReservation(
          db,
          organizationId,
          order.id,
        );
      return PurchaseOrdersFormatter.toOrder(
        await PurchaseOrdersService.load(db, organizationId, order.id),
      );
    });
  }
}
