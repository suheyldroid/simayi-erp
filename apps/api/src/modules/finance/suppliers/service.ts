import { Prisma } from "../../../../prisma/generated/prisma/client";
import { Decimal } from "@/lib/decimal";
import { prisma } from "@/lib/prisma";
import type { TenantActor } from "@/lib/tenant";
import { FinanceFormatter } from "../formatter";
import {
  reservationStatus,
  transactionStatus,
  transactionSelect,
} from "../model";
import { FinanceService } from "../service";
import type { SupplierLedgerModel } from "./model";

export abstract class SupplierLedgerService {
  /**
   * The company's statement for the supplier's current account. Rows are every
   * posted transaction of this company on that account - including manual
   * current-account entries and entries that touch two current accounts - so
   * two suppliers linked to one contact account always see the same balance.
   * Amounts are payable-positive: a debit on the current account reduces what
   * we owe (negative) and a credit increases it (positive). `outstanding` is
   * the same account balance for this company, negated, so rows and total
   * always describe the same posted money; drafts never appear as debt.
   * Pending provision is the active on-hold purchase reservations of the
   * shared current account (or of the supplier itself before it is linked);
   * it is a read-only projection and is never posted as a statement row.
   */
  static async index(
    actor: TenantActor,
    supplierUuid: string,
    query: SupplierLedgerModel["query"],
  ): Promise<SupplierLedgerModel["ledger"]> {
    const organizationId = actor.organizationId;
    return prisma.$transaction(
      async (db) => {
        const supplier = await FinanceService.supplier(
          db,
          organizationId,
          supplierUuid,
        );
        const ledger = supplier.currentLedger;
        const reservationWhere: Prisma.PurchaseReservationWhereInput =
          ledger === null
            ? {
                organizationId,
                status: reservationStatus.onHold,
                supplierId: supplier.id,
              }
            : {
                organizationId,
                status: reservationStatus.onHold,
                supplier: { organizationId, currentLedgerId: ledger.id },
              };
        const provisionGroups = await db.purchaseReservation.groupBy({
          by: ["pricingIncomplete"],
          where: reservationWhere,
          _sum: { amount: true },
          _count: { _all: true },
        });
        let pendingProvision = new Decimal(0);
        let pendingPricingCount = 0;
        for (const group of provisionGroups) {
          pendingProvision = pendingProvision.plus(
            group._sum.amount ?? new Decimal(0),
          );
          if (group.pricingIncomplete) pendingPricingCount += group._count._all;
        }
        if (ledger === null)
          return {
            outstanding: "0",
            pendingProvision: pendingProvision.toString(),
            projectedOutstanding: pendingProvision.toString(),
            pendingPricingCount,
            items: [],
            total: 0,
            limit: query.limit,
            offset: query.offset,
          };
        const where: Prisma.TransactionWhereInput = {
          organizationId,
          status: transactionStatus.posted,
          OR: [{ debitLedgerId: ledger.id }, { creditLedgerId: ledger.id }],
        };
        const [rows, total, balance] = await Promise.all([
          db.transaction.findMany({
            where,
            select: transactionSelect,
            orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
            take: query.limit,
            skip: query.offset,
          }),
          db.transaction.count({ where }),
          // Signed balance is debit minus credit; the supplier statement is
          // payable-positive, so the exact outstanding is its negation.
          FinanceService.balance(db, organizationId, ledger.id),
        ]);
        const outstanding = new Decimal(balance.toString()).neg();
        return {
          outstanding: outstanding.toString(),
          pendingProvision: pendingProvision.toString(),
          projectedOutstanding: outstanding.plus(pendingProvision).toString(),
          pendingPricingCount,
          items: rows.map((row) =>
            FinanceFormatter.toSupplierEntry(row, ledger.id),
          ),
          total,
          limit: query.limit,
          offset: query.offset,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  /** One explicit supplier payment; a credit (advance) balance is allowed. */
  static async storePayment(
    actor: TenantActor,
    supplierUuid: string,
    body: SupplierLedgerModel["paymentBody"],
  ): Promise<SupplierLedgerModel["entry"]> {
    const created = await FinanceService.storeSupplierPayment(
      actor,
      supplierUuid,
      body,
    );
    const supplier = await FinanceService.supplier(
      prisma,
      actor.organizationId,
      supplierUuid,
    );
    if (supplier.currentLedger === null)
      throw new Error("The supplier payment did not resolve a current account");
    return FinanceFormatter.toSupplierEntry(created, supplier.currentLedger.id);
  }
}
