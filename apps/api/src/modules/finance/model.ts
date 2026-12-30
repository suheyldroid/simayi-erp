import { t, type UnwrapSchema } from "elysia";
import type {
  Prisma,
  PrismaClient,
} from "../../../prisma/generated/prisma/client";
import { LedgerPlain } from "../../../prisma/generated/typebox/Ledger";
import { TransactionPlain } from "../../../prisma/generated/typebox/Transaction";
import { pageQuery, resourceParams, resourceUuid } from "@/lib/dto";

export type Database = Prisma.TransactionClient | PrismaClient;

/**
 * Stored ledger kinds. `income`, `expense` and `purchase` are internal
 * counterpart accounts; `deposit_paid` (asset) and `deposit_held` (liability)
 * are internal deposit counterpart accounts created only by invoice posting;
 * `legacy` is the clearly labelled cash account that receives migrated cash
 * whose old bank or branch was never recorded.
 */
export const ledgerKind = {
  current: "current",
  cash: "cash",
  bank: "bank",
  income: "income",
  expense: "expense",
  purchase: "purchase",
  /** Refundable deposits we paid; an asset consumed by an invoice offset. */
  depositPaid: "deposit_paid",
  /** Refundable deposits we hold; a liability consumed by an invoice offset. */
  depositHeld: "deposit_held",
  legacy: "legacy",
} as const;

export type LedgerKind = (typeof ledgerKind)[keyof typeof ledgerKind];

const ledgerKindNames: Record<string, LedgerKind> = {
  current: "current",
  cash: "cash",
  bank: "bank",
  income: "income",
  expense: "expense",
  purchase: "purchase",
  deposit_paid: "deposit_paid",
  deposit_held: "deposit_held",
  legacy: "legacy",
};

/** Every stored kind is known; an unknown value is a data defect. */
export function ledgerKindName(value: string): LedgerKind {
  const name = ledgerKindNames[value];
  if (name === undefined) throw new Error(`Unknown ledger kind ${value}`);
  return name;
}

/** Accounts that hold spendable cash (the migrated legacy cash included). */
export const cashLedgerKinds: readonly LedgerKind[] = [
  ledgerKind.cash,
  ledgerKind.bank,
  ledgerKind.legacy,
];

/** Stored transaction kinds. */
export const transactionKind = {
  income: 20,
  expense: 30,
  supplierPayment: 40,
  saleReceipt: 50,
  purchase: 60,
  purchaseInvoice: 61,
  saleInvoice: 62,
  purchaseReturn: 63,
  saleReturn: 64,
  depositOffset: 65,
  transfer: 70,
} as const;

export type TransactionKind =
  | "income"
  | "expense"
  | "supplier_payment"
  | "sale_receipt"
  | "purchase"
  | "purchase_invoice"
  | "sale_invoice"
  | "purchase_return"
  | "sale_return"
  | "deposit_offset"
  | "transfer";

const transactionKindNames: Record<number, TransactionKind> = {
  [transactionKind.income]: "income",
  [transactionKind.expense]: "expense",
  [transactionKind.supplierPayment]: "supplier_payment",
  [transactionKind.saleReceipt]: "sale_receipt",
  [transactionKind.purchase]: "purchase",
  [transactionKind.purchaseInvoice]: "purchase_invoice",
  [transactionKind.saleInvoice]: "sale_invoice",
  [transactionKind.purchaseReturn]: "purchase_return",
  [transactionKind.saleReturn]: "sale_return",
  [transactionKind.depositOffset]: "deposit_offset",
  [transactionKind.transfer]: "transfer",
};

/** Every stored kind is known; an unknown value is a data defect. */
export function transactionKindName(value: number): TransactionKind {
  const name = transactionKindNames[value];
  if (name === undefined) throw new Error(`Unknown transaction kind ${value}`);
  return name;
}

/** 10 draft, 20 posted, 30 cancelled. Only manual transfers use 10 and 30. */
export const transactionStatus = {
  draft: 10,
  posted: 20,
  cancelled: 30,
} as const;

export type TransactionStatus = "draft" | "posted" | "cancelled";

const transactionStatusNames: Record<number, TransactionStatus> = {
  [transactionStatus.draft]: "draft",
  [transactionStatus.posted]: "posted",
  [transactionStatus.cancelled]: "cancelled",
};

/** Every stored status is known; an unknown value is a data defect. */
export function transactionStatusName(value: number): TransactionStatus {
  const name = transactionStatusNames[value];
  if (name === undefined)
    throw new Error(`Unknown transaction status ${value}`);
  return name;
}

/** The single reservation lifecycle: on hold until released or completed. */
export const reservationStatus = {
  onHold: 10,
  cancelled: 30,
} as const;

/** Stored invoice statuses: 10 draft, 20 posted, 30 cancelled. */
export const invoiceStatus = {
  draft: 10,
  posted: 20,
  cancelled: 30,
} as const;

export const ledgerSelect = {
  id: true,
  uuid: true,
  name: true,
  kind: true,
  active: true,
  version: true,
  ownerOrganizationId: true,
  ownerContactId: true,
  ownerBranchId: true,
  createdAt: true,
  updatedAt: true,
  ownerContact: { select: { uuid: true, displayName: true } },
  ownerBranch: { select: { uuid: true, name: true } },
} satisfies Prisma.LedgerSelect;

export type LedgerRecord = Prisma.LedgerGetPayload<{
  select: typeof ledgerSelect;
}>;

export const adminLedgerSelect = {
  ...ledgerSelect,
  organizations: { select: { id: true } },
} satisfies Prisma.LedgerSelect;

export type AdminLedgerRecord = Prisma.LedgerGetPayload<{
  select: typeof adminLedgerSelect;
}>;

export const transactionSelect = {
  id: true,
  uuid: true,
  kind: true,
  status: true,
  amount: true,
  occurredAt: true,
  note: true,
  version: true,
  createdAt: true,
  createdById: true,
  branchId: true,
  debitLedgerId: true,
  creditLedgerId: true,
  buildId: true,
  supplierId: true,
  purchaseOrderId: true,
  invoiceId: true,
  debitLedger: { select: { uuid: true, name: true, kind: true } },
  creditLedger: { select: { uuid: true, name: true, kind: true } },
  branch: { select: { uuid: true, name: true } },
  supplier: { select: { uuid: true, name: true } },
  build: { select: { uuid: true, reference: true } },
  purchaseOrder: {
    select: {
      uuid: true,
      reference: true,
    },
  },
  invoice: { select: { uuid: true } },
} satisfies Prisma.TransactionSelect;

export type TransactionRecord = Prisma.TransactionGetPayload<{
  select: typeof transactionSelect;
}>;

export const dayString = t.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" });
// Exact decimal strings; Prismabox types Decimal as Number. A positive amount
// never carries a sign or a zero value, and at most 13 integer digits with 6
// fraction digits fit DECIMAL(19,6).
export const positiveMoney = t.String({
  pattern: "^(?!0+(?:\\.0+)?$)\\d{1,13}(?:\\.\\d{1,6})?$",
  maxLength: 20,
});
const note = {
  ...TransactionPlain.properties.note,
  maxLength: 500,
};
const requestKey = t.String({
  minLength: 1,
  maxLength: 100,
  pattern: "\\S",
});

/** A cash-moving convenience action names the cash or bank account it hits. */
export const cashMoneyBody = t.Object(
  {
    cashLedgerUuid: resourceUuid,
    amount: positiveMoney,
    date: dayString,
    note: t.Optional(note),
    requestKey,
  },
  { additionalProperties: false },
);

/** Signed balance string: posted debits minus credits, or the positive hold. */
const balance = t.String();

const ledgerKinds = t.Union([
  t.Literal("current"),
  t.Literal("cash"),
  t.Literal("bank"),
  t.Literal("income"),
  t.Literal("expense"),
  t.Literal("purchase"),
  t.Literal("deposit_paid"),
  t.Literal("deposit_held"),
  t.Literal("legacy"),
]);

const ledger = t.Object({
  uuid: resourceUuid,
  name: { ...LedgerPlain.properties.name, maxLength: 100 },
  kind: ledgerKinds,
  active: LedgerPlain.properties.active,
  version: LedgerPlain.properties.version,
  contactUuid: t.Nullable(resourceUuid),
  contactName: t.Nullable(t.String({ maxLength: 200 })),
  ownerOrganizationId: t.Nullable(t.String()),
  ownerBranchUuid: t.Nullable(resourceUuid),
  ownerBranchName: t.Nullable(t.String({ maxLength: 100 })),
  /** Signed balance of this organization's posted rows: debit minus credit. */
  balance,
});

const adminLedger = t.Object({
  uuid: resourceUuid,
  name: { ...LedgerPlain.properties.name, maxLength: 100 },
  kind: ledgerKinds,
  active: LedgerPlain.properties.active,
  version: LedgerPlain.properties.version,
  contactUuid: t.Nullable(resourceUuid),
  contactName: t.Nullable(t.String({ maxLength: 200 })),
  ownerOrganizationId: t.Nullable(t.String()),
  ownerBranchUuid: t.Nullable(resourceUuid),
  ownerBranchName: t.Nullable(t.String({ maxLength: 100 })),
  /** Native organization ids allowed to use this current account. */
  organizationIds: t.Array(t.String()),
});

const transaction = t.Object({
  uuid: resourceUuid,
  kind: t.Union([
    t.Literal("income"),
    t.Literal("expense"),
    t.Literal("supplier_payment"),
    t.Literal("sale_receipt"),
    t.Literal("purchase"),
    t.Literal("purchase_invoice"),
    t.Literal("sale_invoice"),
    t.Literal("purchase_return"),
    t.Literal("sale_return"),
    t.Literal("deposit_offset"),
    t.Literal("transfer"),
  ]),
  status: t.Union([
    t.Literal("draft"),
    t.Literal("posted"),
    t.Literal("cancelled"),
  ]),
  amount: t.String(),
  occurredAt: dayString,
  note,
  debitLedgerUuid: resourceUuid,
  debitLedgerName: t.String({ maxLength: 100 }),
  debitLedgerKind: ledgerKinds,
  creditLedgerUuid: resourceUuid,
  creditLedgerName: t.String({ maxLength: 100 }),
  creditLedgerKind: ledgerKinds,
  branchUuid: t.Nullable(resourceUuid),
  branchName: t.Nullable(t.String({ maxLength: 100 })),
  supplierUuid: t.Nullable(resourceUuid),
  supplierName: t.Nullable(t.String({ maxLength: 100 })),
  saleUuid: t.Nullable(resourceUuid),
  saleReference: t.Nullable(t.String({ maxLength: 64 })),
  purchaseOrderUuid: t.Nullable(resourceUuid),
  purchaseOrderReference: t.Nullable(t.String({ maxLength: 64 })),
  invoiceUuid: t.Nullable(resourceUuid),
  version: t.Integer({ minimum: 0 }),
  createdAt: TransactionPlain.properties.createdAt,
  createdById: TransactionPlain.properties.createdById,
});

export const FinanceModel = {
  params: resourceParams,
  query: pageQuery,
  cashMoneyBody,
  ledger,
  adminLedger,
  transaction,
  summary: t.Object({
    balance,
    onHold: balance,
    availableBalance: balance,
    supplierPayable: balance,
    salesReceivable: balance,
    movementCount: t.Integer({ minimum: 0 }),
    pendingPricingCount: t.Integer({ minimum: 0 }),
  }),
  list: t.Object({
    items: t.Array(transaction),
    total: t.Integer(),
    limit: t.Integer(),
    offset: t.Integer(),
  }),
  ledgerList: t.Object({
    items: t.Array(ledger),
    total: t.Integer(),
    limit: t.Integer(),
    offset: t.Integer(),
  }),
  /** Manual two-account entry, optionally left as a draft. */
  storeBody: t.Object(
    {
      debitLedgerUuid: resourceUuid,
      creditLedgerUuid: resourceUuid,
      amount: positiveMoney,
      date: dayString,
      note: t.Optional(note),
      requestKey,
      status: t.Union([t.Literal("draft"), t.Literal("posted")]),
    },
    { additionalProperties: false },
  ),
  patchBody: t.Object(
    {
      version: t.Integer({ minimum: 0 }),
      debitLedgerUuid: t.Optional(resourceUuid),
      creditLedgerUuid: t.Optional(resourceUuid),
      amount: t.Optional(positiveMoney),
      date: t.Optional(dayString),
      note: t.Optional(note),
    },
    { additionalProperties: false },
  ),
  versionBody: t.Object(
    { version: t.Integer({ minimum: 0 }) },
    { additionalProperties: false },
  ),
} as const;
export type FinanceModel = {
  [K in keyof typeof FinanceModel]: UnwrapSchema<(typeof FinanceModel)[K]>;
};
