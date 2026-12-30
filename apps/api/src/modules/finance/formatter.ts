import type {
  AdminLedgerRecord,
  FinanceModel,
  LedgerRecord,
  TransactionRecord,
} from "./model";
import {
  ledgerKindName,
  transactionKind,
  transactionKindName,
  transactionStatusName,
} from "./model";
import type { AdminFinanceModel } from "./admin/model";
import type {
  SupplierEntryRecord,
  SupplierLedgerModel,
} from "./suppliers/model";

export abstract class FinanceFormatter {
  static toLedger(row: LedgerRecord, balance: string): FinanceModel["ledger"] {
    return {
      uuid: row.uuid,
      name: row.name,
      kind: ledgerKindName(row.kind),
      active: row.active,
      version: row.version,
      contactUuid: row.ownerContact?.uuid ?? null,
      contactName: row.ownerContact?.displayName ?? null,
      ownerOrganizationId: row.ownerOrganizationId,
      ownerBranchUuid: row.ownerBranch?.uuid ?? null,
      ownerBranchName: row.ownerBranch?.name ?? null,
      balance,
    };
  }

  static toAdminLedger(row: AdminLedgerRecord): AdminFinanceModel["ledger"] {
    return {
      uuid: row.uuid,
      name: row.name,
      kind: ledgerKindName(row.kind),
      active: row.active,
      version: row.version,
      contactUuid: row.ownerContact?.uuid ?? null,
      contactName: row.ownerContact?.displayName ?? null,
      ownerOrganizationId: row.ownerOrganizationId,
      ownerBranchUuid: row.ownerBranch?.uuid ?? null,
      ownerBranchName: row.ownerBranch?.name ?? null,
      organizationIds: row.organizations.map((row) => row.id).sort(),
    };
  }

  static toTransaction(row: TransactionRecord) {
    return {
      uuid: row.uuid,
      kind: transactionKindName(row.kind),
      status: transactionStatusName(row.status),
      amount: row.amount.toString(),
      occurredAt: row.occurredAt.toISOString().slice(0, 10),
      note: row.note,
      debitLedgerUuid: row.debitLedger.uuid,
      debitLedgerName: row.debitLedger.name,
      debitLedgerKind: ledgerKindName(row.debitLedger.kind),
      creditLedgerUuid: row.creditLedger.uuid,
      creditLedgerName: row.creditLedger.name,
      creditLedgerKind: ledgerKindName(row.creditLedger.kind),
      // Provenance of the linked document, never the current request context.
      branchUuid: row.branch?.uuid ?? null,
      branchName: row.branch?.name ?? null,
      supplierUuid: row.supplier?.uuid ?? null,
      supplierName: row.supplier?.name ?? null,
      saleUuid: row.build?.uuid ?? null,
      saleReference: row.build?.reference ?? null,
      purchaseOrderUuid: row.purchaseOrder?.uuid ?? null,
      purchaseOrderReference: row.purchaseOrder?.reference ?? null,
      invoiceUuid: row.invoice?.uuid ?? null,
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      createdById: row.createdById,
    };
  }

  /**
   * One row of the company's statement for a supplier current account, as
   * payable-positive money: a debit on the current account reduces what we owe
   * (negative) and a credit increases it (positive). The target account id
   * decides the sign, so a transaction touching two current accounts is still
   * unambiguous and every supplier sharing one contact account sees the same
   * balance.
   */
  static toSupplierEntry(
    row: SupplierEntryRecord,
    ledgerId: number,
  ): SupplierLedgerModel["entry"] {
    const amount =
      row.debitLedgerId === ledgerId
        ? row.amount.neg()
        : row.creditLedgerId === ledgerId
          ? row.amount
          : null;
    if (amount === null)
      throw new Error(
        "A supplier ledger entry must touch the supplier current account",
      );
    const kind =
      row.kind === transactionKind.supplierPayment
        ? "payment"
        : row.kind === transactionKind.purchase
          ? "purchase"
          : transactionKindName(row.kind);
    return {
      uuid: row.uuid,
      kind,
      amount: amount.toString(),
      occurredAt: row.occurredAt.toISOString().slice(0, 10),
      note: row.note,
      purchaseOrderUuid: row.purchaseOrder?.uuid ?? null,
      purchaseOrderReference: row.purchaseOrder?.reference ?? null,
      invoiceUuid: row.invoice?.uuid ?? null,
      branchUuid: row.branch?.uuid ?? null,
      branchName: row.branch?.name ?? null,
      transactionUuid: row.uuid,
      createdAt: row.createdAt.toISOString(),
      createdById: row.createdById,
    };
  }
}
