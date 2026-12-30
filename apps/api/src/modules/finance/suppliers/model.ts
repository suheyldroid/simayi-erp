import { t, type UnwrapSchema } from "elysia";
import { pageQuery, resourceUuid } from "@/lib/dto";
import {
  cashMoneyBody,
  dayString,
  transactionSelect,
  type TransactionRecord,
} from "../model";

/**
 * The supplier account is the organization's own view of one shared current
 * account: every row is one posted transaction that touched this supplier, and
 * the amount is payable-positive (debt is positive, a payment is negative).
 */
export const supplierEntrySelect = transactionSelect;

export type SupplierEntryRecord = TransactionRecord;

const entry = t.Object({
  uuid: resourceUuid,
  kind: t.String({ maxLength: 30 }),
  amount: t.String(),
  occurredAt: dayString,
  note: t.String({ maxLength: 500 }),
  purchaseOrderUuid: t.Nullable(resourceUuid),
  purchaseOrderReference: t.Nullable(t.String({ maxLength: 64 })),
  invoiceUuid: t.Nullable(resourceUuid),
  branchUuid: t.Nullable(resourceUuid),
  branchName: t.Nullable(t.String({ maxLength: 100 })),
  transactionUuid: resourceUuid,
  createdAt: t.String({ format: "date-time" }),
  createdById: t.Nullable(t.String()),
});

export const SupplierLedgerModel = {
  params: t.Object({ uuid: resourceUuid }),
  query: pageQuery,
  paymentBody: cashMoneyBody,
  entry,
  ledger: t.Object({
    outstanding: t.String(),
    pendingProvision: t.String(),
    projectedOutstanding: t.String(),
    pendingPricingCount: t.Integer({ minimum: 0 }),
    items: t.Array(entry),
    total: t.Integer(),
    limit: t.Integer(),
    offset: t.Integer(),
  }),
} as const;
export type SupplierLedgerModel = {
  [K in keyof typeof SupplierLedgerModel]: UnwrapSchema<
    (typeof SupplierLedgerModel)[K]
  >;
};
