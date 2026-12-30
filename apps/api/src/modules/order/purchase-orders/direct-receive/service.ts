import { Prisma } from "../../../../../prisma/generated/prisma/client";
import createError from "http-errors";
import { Decimal } from "@/lib/decimal";
import { branchRequired } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { TenantActor } from "@/lib/tenant";
import { BranchesService } from "@/modules/branches/service";
import { ItemStockService } from "../../../items/stock/service";
import { OrderService } from "../../service";
import { LinesService } from "../lines/service";
import { PurchaseOrdersFormatter } from "../formatter";
import type { PurchaseOrdersModel, PurchaseOrdersRecord } from "../model";
import { ReceiveService } from "../receive/service";
import { PurchaseOrdersService } from "../service";
import type { DirectReceiveModel } from "./model";

type DirectItem = {
  itemUuid: string;
  quantity: Prisma.Decimal;
  purchasePrice: Prisma.Decimal | null;
};

/** Normalized retry intent compared against the committed receipt snapshot. */
type DirectIntent = {
  requestKey: string;
  supplierUuid: string;
  branchUuid: string;
  items: DirectItem[];
};

export abstract class DirectReceiveService {
  static async store(
    actor: TenantActor,
    body: DirectReceiveModel["body"],
  ): Promise<PurchaseOrdersModel["order"]> {
    const organizationId = actor.organizationId;
    if (actor.branchId === null || actor.branchUuid === null)
      throw branchRequired();
    const branchUuid = actor.branchUuid.toLowerCase();
    // Reserve the direct: prefix on the persisted receipt request key so normal
    // receipt replay keys can never collide with a direct receipt.
    const requestKey = `direct:${body.requestKey}`;
    const supplierUuid = body.supplierUuid.toLowerCase();
    const items: DirectItem[] = body.items.map((entry) => ({
      itemUuid: entry.itemUuid.toLowerCase(),
      quantity: OrderService.quantity(entry.quantity),
      purchasePrice:
        entry.purchasePrice === undefined
          ? null
          : OrderService.money(entry.purchasePrice),
    }));
    const intent: DirectIntent = {
      requestKey,
      supplierUuid,
      branchUuid,
      items,
    };
    // Replay is resolved before the branch lifecycle guard so an already
    // committed request stays replayable after branch deactivation.
    const replay = await DirectReceiveService.replay(
      prisma,
      organizationId,
      intent,
    );
    if (replay !== null) return PurchaseOrdersFormatter.toOrder(replay);
    const priced = items.every((item) => item.purchasePrice !== null);
    if (!priced && body.acceptUnpriced !== true)
      throw new createError.UnprocessableEntity(
        "Some received items have no purchase price; confirm accepting unpriced items",
      );
    return PurchaseOrdersService.write(
      organizationId,
      [branchUuid],
      async (db) => {
        // Concurrent same-key calls serialize on the order lock; the re-check
        // under READ COMMITTED sees the committed winner before any write.
        const committed = await DirectReceiveService.replay(
          db,
          organizationId,
          intent,
        );
        if (committed !== null)
          return PurchaseOrdersFormatter.toOrder(committed);
        const branch = await BranchesService.requireActor(db, actor, {
          active: true,
          lock: "none",
        });
        const supplier = await PurchaseOrdersService.supplier(
          db,
          organizationId,
          supplierUuid,
        );
        // One timestamp anchors the order issue day, the completed day and the
        // receipt UTC business day.
        const occurredAt = new Date();
        const day = OrderService.day(occurredAt.toISOString().slice(0, 10));
        const order = await PurchaseOrdersService.create(db, actor, {
          supplierId: supplier.id,
          branchId: branch.branchId,
          status: 20,
          issueDate: day,
        });
        // The order lock is held; the stock lock serializes item unit snapshots
        // and branch balance writes before the optional finance lock.
        await ItemStockService.lock(db);
        for (const item of items) {
          const resolved = await LinesService.item(
            db,
            organizationId,
            item.itemUuid,
          );
          const line = await db.purchaseOrderLineItem.create({
            data: {
              organizationId,
              orderId: order.id,
              itemId: resolved.id,
              unitCode: resolved.unitCode,
              quantity: item.quantity,
              received: new Decimal(0),
              purchasePrice: item.purchasePrice,
              discount: new Decimal(0),
              packQuantityNative: new Decimal(1),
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
          await ReceiveService.post(db, actor, {
            order: { id: order.id, uuid: order.uuid },
            line,
            branchId: branch.branchId,
            branchUuid: branch.branchUuid,
            requestKey,
            quantity: item.quantity,
            notes: null,
            occurredAt,
          });
        }
        if (priced) {
          await PurchaseOrdersService.close(db, actor, order, {
            version: order.version,
            day,
          });
        } else {
          // Unpriced receipts stay an open placed order with a refreshed
          // reservation; explicit completion prices nothing implicitly.
          await PurchaseOrdersService.recalculate(db, actor, order.id);
        }
        return PurchaseOrdersFormatter.toOrder(
          await PurchaseOrdersService.load(db, organizationId, order.id),
        );
      },
      Prisma.TransactionIsolationLevel.ReadCommitted,
    );
  }

  /**
   * Immutable replay of one direct request key. The committed receipt
   * snapshots plus the order supplier and branch must match the normalized
   * request; a different intent is a conflict, never a second order.
   */
  private static async replay(
    db: Prisma.TransactionClient | typeof prisma,
    organizationId: string,
    intent: DirectIntent,
  ): Promise<PurchaseOrdersRecord | null> {
    const rows = await db.purchaseReceipt.findMany({
      where: { organizationId, requestKey: intent.requestKey },
      select: {
        itemUuid: true,
        quantity: true,
        purchasePrice: true,
        legacyBaseline: true,
        branch: { select: { uuid: true } },
        order: {
          select: {
            uuid: true,
            branch: { select: { uuid: true } },
            supplier: { select: { uuid: true } },
          },
        },
      },
      orderBy: { id: "asc" },
    });
    if (rows.length === 0) return null;
    const mismatch = () =>
      new createError.Conflict(
        "This direct receipt request key was already used for a different receipt",
      );
    if (rows.length !== intent.items.length) throw mismatch();
    const first = rows[0];
    if (!first) throw mismatch();
    const orderUuid = first.order.uuid;
    if (
      first.order.supplier === null ||
      first.order.supplier.uuid.toLowerCase() !== intent.supplierUuid ||
      first.order.branch === null ||
      first.order.branch.uuid.toLowerCase() !== intent.branchUuid
    )
      throw mismatch();
    const remaining = [...intent.items];
    for (const row of rows) {
      if (row.legacyBaseline) throw mismatch();
      if (row.order.uuid !== orderUuid) throw mismatch();
      if (row.branch.uuid.toLowerCase() !== intent.branchUuid) throw mismatch();
      const itemUuid = row.itemUuid?.toLowerCase() ?? null;
      const index = remaining.findIndex(
        (item) =>
          item.itemUuid === itemUuid &&
          item.quantity.equals(row.quantity) &&
          ((item.purchasePrice === null && row.purchasePrice === null) ||
            (item.purchasePrice !== null &&
              row.purchasePrice !== null &&
              item.purchasePrice.equals(row.purchasePrice))),
      );
      if (index === -1) throw mismatch();
      remaining.splice(index, 1);
    }
    return PurchaseOrdersService.resolve(db, organizationId, orderUuid);
  }
}
