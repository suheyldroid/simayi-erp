import {
  invoiceDiscountTypeName,
  invoiceDocumentTypeName,
  invoiceKindName,
  invoiceStatusName,
  type InvoiceDetailRecord,
  type InvoiceSummaryRecord,
  type InvoicesModel,
} from "./model";

/** Invoice decimals travel as exact strings. */
export abstract class InvoicesFormatter {
  static toSummary(row: InvoiceSummaryRecord): InvoicesModel["summary"] {
    return {
      uuid: row.uuid,
      number: row.number,
      kind: invoiceKindName(row.kind),
      documentType: invoiceDocumentTypeName(row.documentType),
      status: invoiceStatusName(row.status),
      date: row.date.toISOString().slice(0, 10),
      dueDate: row.dueDate ? row.dueDate.toISOString().slice(0, 10) : null,
      supplierUuid: row.supplier.uuid,
      supplierName: row.supplier.name,
      subtotal: row.subtotal.toString(),
      discountType: invoiceDiscountTypeName(row.discountType),
      discountValue:
        row.discountPercent?.toString() ??
        row.discountAmount?.toString() ??
        "0",
      discountTotal: row.discountTotal.toString(),
      vatTotal: row.vatTotal.toString(),
      total: row.total.toString(),
      depositOffset: row.depositOffset.toString(),
      payableTotal: row.payableTotal.toString(),
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  static toDetail(row: InvoiceDetailRecord): InvoicesModel["detail"] {
    return {
      ...InvoicesFormatter.toSummary(row),
      notes: row.notes,
      supplierSnapshot: {
        name: row.supplierName,
        taxId: row.supplierTaxId,
        line1: row.supplierLine1,
        line2: row.supplierLine2,
        postalCode: row.supplierPostalCode,
        postalCity: row.supplierPostalCity,
        province: row.supplierProvince,
        country: row.supplierCountry,
      },
      document: row.document,
      purchaseOrderUuid: row.purchaseOrder?.uuid ?? null,
      purchaseOrderReference: row.purchaseOrder?.reference ?? null,
    };
  }
}
