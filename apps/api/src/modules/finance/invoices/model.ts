import { t, type UnwrapSchema } from "elysia";
import type { Prisma } from "../../../../prisma/generated/prisma/client";
import { InvoicePlain } from "../../../../prisma/generated/typebox/Invoice";
import { MediaFilePlain } from "../../../../prisma/generated/typebox/MediaFile";
import { pageQuery, resourceParams, resourceUuid } from "@/lib/dto";
import { dayString, invoiceStatus } from "../model";

/** Stored invoice kinds: 10 purchase, 20 sale, 30 purchase return, 40 sale return. */
export const invoiceKind = {
  purchase: 10,
  sale: 20,
  purchaseReturn: 30,
  saleReturn: 40,
} as const;

export type InvoiceKindName =
  "purchase" | "sale" | "purchase_return" | "sale_return";

const invoiceKindNames: Record<number, InvoiceKindName> = {
  [invoiceKind.purchase]: "purchase",
  [invoiceKind.sale]: "sale",
  [invoiceKind.purchaseReturn]: "purchase_return",
  [invoiceKind.saleReturn]: "sale_return",
};

/** Every stored kind is known; an unknown value is a data defect. */
export function invoiceKindName(value: number): InvoiceKindName {
  const name = invoiceKindNames[value];
  if (name === undefined) throw new Error(`Unknown invoice kind ${value}`);
  return name;
}

export const invoiceKindValues: Record<InvoiceKindName, number> = {
  purchase: invoiceKind.purchase,
  sale: invoiceKind.sale,
  purchase_return: invoiceKind.purchaseReturn,
  sale_return: invoiceKind.saleReturn,
};

/** Stored document types: 10 paper, 20 e_invoice, 30 e_archive. */
export const invoiceDocumentType = {
  paper: 10,
  eInvoice: 20,
  eArchive: 30,
} as const;

export type InvoiceDocumentTypeName = "paper" | "e_invoice" | "e_archive";

const invoiceDocumentTypeNames: Record<number, InvoiceDocumentTypeName> = {
  [invoiceDocumentType.paper]: "paper",
  [invoiceDocumentType.eInvoice]: "e_invoice",
  [invoiceDocumentType.eArchive]: "e_archive",
};

export function invoiceDocumentTypeName(
  value: number,
): InvoiceDocumentTypeName {
  const name = invoiceDocumentTypeNames[value];
  if (name === undefined)
    throw new Error(`Unknown invoice document type ${value}`);
  return name;
}

export const invoiceDocumentTypeValues: Record<
  InvoiceDocumentTypeName,
  number
> = {
  paper: invoiceDocumentType.paper,
  e_invoice: invoiceDocumentType.eInvoice,
  e_archive: invoiceDocumentType.eArchive,
};

export type InvoiceStatusName = "draft" | "posted" | "cancelled";

const invoiceStatusNames: Record<number, InvoiceStatusName> = {
  [invoiceStatus.draft]: "draft",
  [invoiceStatus.posted]: "posted",
  [invoiceStatus.cancelled]: "cancelled",
};

export function invoiceStatusName(value: number): InvoiceStatusName {
  const name = invoiceStatusNames[value];
  if (name === undefined) throw new Error(`Unknown invoice status ${value}`);
  return name;
}

export const invoiceStatusValues: Record<InvoiceStatusName, number> = {
  draft: invoiceStatus.draft,
  posted: invoiceStatus.posted,
  cancelled: invoiceStatus.cancelled,
};

/** Stored discount types: 0 none, 10 percent, 20 fixed amount. */
export const invoiceDiscountType = {
  none: 0,
  percent: 10,
  amount: 20,
} as const;

export type InvoiceDiscountTypeName = "none" | "percent" | "amount";

const invoiceDiscountTypeNames: Record<number, InvoiceDiscountTypeName> = {
  [invoiceDiscountType.none]: "none",
  [invoiceDiscountType.percent]: "percent",
  [invoiceDiscountType.amount]: "amount",
};

export function invoiceDiscountTypeName(
  value: number,
): InvoiceDiscountTypeName {
  const name = invoiceDiscountTypeNames[value];
  if (name === undefined)
    throw new Error(`Unknown invoice discount type ${value}`);
  return name;
}

export const invoiceDiscountTypeValues: Record<
  InvoiceDiscountTypeName,
  number
> = {
  none: invoiceDiscountType.none,
  percent: invoiceDiscountType.percent,
  amount: invoiceDiscountType.amount,
};

export const invoiceSummarySelect = {
  uuid: true,
  number: true,
  kind: true,
  documentType: true,
  status: true,
  date: true,
  dueDate: true,
  subtotal: true,
  discountType: true,
  discountPercent: true,
  discountAmount: true,
  discountTotal: true,
  vatTotal: true,
  total: true,
  depositOffset: true,
  payableTotal: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  supplier: { select: { uuid: true, name: true } },
} satisfies Prisma.InvoiceSelect;

export type InvoiceSummaryRecord = Prisma.InvoiceGetPayload<{
  select: typeof invoiceSummarySelect;
}>;

export const invoiceDetailSelect = {
  ...invoiceSummarySelect,
  id: true,
  supplierId: true,
  purchaseOrderId: true,
  notes: true,
  supplierName: true,
  supplierTaxId: true,
  supplierLine1: true,
  supplierLine2: true,
  supplierPostalCode: true,
  supplierPostalCity: true,
  supplierProvince: true,
  supplierCountry: true,
  purchaseOrder: { select: { uuid: true, reference: true } },
  document: { select: { uuid: true, originalName: true } },
} satisfies Prisma.InvoiceSelect;

export type InvoiceDetailRecord = Prisma.InvoiceGetPayload<{
  select: typeof invoiceDetailSelect;
}>;

const number = {
  ...InvoicePlain.properties.number,
  minLength: 1,
  maxLength: 64,
  pattern: "\\S",
};
const notes = {
  ...InvoicePlain.properties.notes,
  maxLength: 500,
};
const version = {
  ...InvoicePlain.properties.version,
  minimum: 0,
};
const createdAt = InvoicePlain.properties.createdAt;
const updatedAt = InvoicePlain.properties.updatedAt;

/**
 * Exact non-negative decimals transported as strings. SCALE/INTEGER limits
 * mirror the database columns; the service parses every value with the shared
 * exact decimal helper and never converts money through a JavaScript number.
 */
const amountString = t.String({
  pattern: "^\\d{1,13}(?:\\.\\d{1,6})?$",
  maxLength: 20,
});

const kind = t.Union([
  t.Literal("purchase"),
  t.Literal("sale"),
  t.Literal("purchase_return"),
  t.Literal("sale_return"),
]);
const documentType = t.Union([
  t.Literal("paper"),
  t.Literal("e_invoice"),
  t.Literal("e_archive"),
]);
const status = t.Union([
  t.Literal("draft"),
  t.Literal("posted"),
  t.Literal("cancelled"),
]);
const discountType = t.Union([
  t.Literal("none"),
  t.Literal("percent"),
  t.Literal("amount"),
]);

const requestKey = t.String({
  minLength: 1,
  maxLength: 100,
  pattern: "\\S",
});

const summary = t.Object({
  uuid: resourceUuid,
  number: t.String({ maxLength: 64 }),
  kind,
  documentType,
  status,
  date: dayString,
  dueDate: t.Nullable(dayString),
  supplierUuid: resourceUuid,
  supplierName: t.String({ maxLength: 100 }),
  subtotal: t.String(),
  discountType,
  discountValue: t.String(),
  discountTotal: t.String(),
  vatTotal: t.String(),
  total: t.String(),
  depositOffset: t.String(),
  payableTotal: t.String(),
  version,
  createdAt,
  updatedAt,
});

const supplierSnapshot = t.Object({
  name: t.String({ maxLength: 100 }),
  taxId: t.String({ maxLength: 50 }),
  line1: t.String({ maxLength: 50 }),
  line2: t.String({ maxLength: 50 }),
  postalCode: t.String({ maxLength: 10 }),
  postalCity: t.String({ maxLength: 50 }),
  province: t.String({ maxLength: 50 }),
  country: t.String({ maxLength: 50 }),
});

const document = t.Object({
  uuid: resourceUuid,
  originalName: MediaFilePlain.properties.originalName,
});

const detail = t.Object({
  ...summary.properties,
  notes: t.String({ maxLength: 500 }),
  supplierSnapshot,
  document: t.Nullable(document),
  purchaseOrderUuid: t.Nullable(resourceUuid),
  purchaseOrderReference: t.Nullable(t.String({ maxLength: 64 })),
});

const editable = {
  supplierUuid: resourceUuid,
  number,
  kind,
  documentType,
  date: dayString,
  dueDate: t.Nullable(dayString),
  notes,
  subtotal: amountString,
  discountType,
  discountValue: amountString,
  vatTotal: amountString,
  depositOffset: amountString,
  purchaseOrderUuid: t.Optional(t.Nullable(resourceUuid)),
  documentUuid: t.Optional(t.Nullable(resourceUuid)),
};

export const InvoicesModel = {
  params: resourceParams,
  query: t.Object({
    ...pageQuery.properties,
    kind: t.Optional(kind),
    status: t.Optional(status),
  }),
  summary,
  detail,
  list: t.Object({
    items: t.Array(summary),
    total: t.Integer(),
    limit: t.Integer(),
    offset: t.Integer(),
  }),
  storeBody: t.Object(
    { ...editable, requestKey },
    { additionalProperties: false },
  ),
  patchBody: t.Object(
    { ...editable, version },
    { additionalProperties: false },
  ),
  versionBody: t.Object({ version }, { additionalProperties: false }),
  document,
  documentUpload: t.Object(
    { file: t.File({ description: "Invoice PDF, up to 8 MiB" }) },
    { additionalProperties: false },
  ),
} as const;
export type InvoicesModel = {
  [K in keyof typeof InvoicesModel]: UnwrapSchema<(typeof InvoicesModel)[K]>;
};
