import { z } from 'zod'
import { t } from '@/lib/i18n'
import { resourceUuid } from '@/lib/resource-uuid'

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const paging = {
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
}

function normalizeAmount(value: string) {
  const normalized = value.trim().replace(/,/g, '.')
  return normalized.startsWith('.') ? `0${normalized}` : normalized
}

// Same exact string contract as the API: at most 13 integer digits and 6
// fraction digits, never a JavaScript number.
const positiveAmount = z
  .string()
  .transform(normalizeAmount)
  .pipe(
    z
      .string()
      .regex(
        /^(?!0+(?:\.0+)?$)\d{1,13}(?:\.\d{1,6})?$/,
        t('operations:common.positiveAmountHint')
      )
  )

const ledgerKind = z.enum([
  'current',
  'cash',
  'bank',
  'income',
  'expense',
  'purchase',
  'legacy',
  'deposit_paid',
  'deposit_held',
])

const transactionKind = z.enum([
  'income',
  'expense',
  'supplier_payment',
  'sale_receipt',
  'purchase',
  'transfer',
  'purchase_invoice',
  'sale_invoice',
  'purchase_return',
  'sale_return',
  'deposit_offset',
])

const transactionStatus = z.enum(['draft', 'posted', 'cancelled'])

const ledger = z.object({
  uuid: resourceUuid,
  name: z.string(),
  kind: ledgerKind,
  active: z.boolean(),
  version: z.number().int().nonnegative(),
  contactUuid: resourceUuid.nullable(),
  contactName: z.string().nullable(),
  ownerOrganizationId: z.string().nullable(),
  ownerBranchUuid: resourceUuid.nullable(),
  ownerBranchName: z.string().nullable(),
  balance: z.string(),
})

const transaction = z.object({
  uuid: resourceUuid,
  kind: transactionKind,
  status: transactionStatus,
  amount: z.string(),
  occurredAt: day,
  note: z.string(),
  debitLedgerUuid: resourceUuid,
  debitLedgerName: z.string(),
  debitLedgerKind: ledgerKind,
  creditLedgerUuid: resourceUuid,
  creditLedgerName: z.string(),
  creditLedgerKind: ledgerKind,
  branchUuid: resourceUuid.nullable(),
  branchName: z.string().nullable(),
  supplierUuid: resourceUuid.nullable(),
  supplierName: z.string().nullable(),
  saleUuid: resourceUuid.nullable(),
  saleReference: z.string().nullable(),
  purchaseOrderUuid: resourceUuid.nullable(),
  purchaseOrderReference: z.string().nullable(),
  invoiceUuid: resourceUuid.nullable(),
  version: z.number().int().nonnegative(),
  createdAt: z.string(),
  createdById: z.string().nullable(),
})

const supplierEntry = z.object({
  uuid: resourceUuid,
  kind: z.string().max(30),
  amount: z.string(),
  occurredAt: day,
  note: z.string(),
  branchUuid: resourceUuid.nullable(),
  branchName: z.string().nullable(),
  purchaseOrderUuid: resourceUuid.nullable(),
  purchaseOrderReference: z.string().nullable(),
  invoiceUuid: resourceUuid.nullable(),
  transactionUuid: resourceUuid,
  createdAt: z.string(),
  createdById: z.string().nullable(),
})

const summary = z.object({
  balance: z.string(),
  onHold: z.string(),
  availableBalance: z.string(),
  supplierPayable: z.string(),
  salesReceivable: z.string(),
  movementCount: z.number().int().nonnegative(),
  pendingPricingCount: z.number().int().nonnegative(),
})

const supplierLedger = z.object({
  outstanding: z.string(),
  pendingProvision: z.string(),
  projectedOutstanding: z.string(),
  pendingPricingCount: z.number().int().nonnegative(),
  items: z.array(supplierEntry),
  ...paging,
})

const moneyBody = {
  cashLedgerUuid: resourceUuid,
  amount: positiveAmount,
  date: day,
  note: z.string().trim().max(500).optional(),
  requestKey: z.string().trim().min(1).max(100),
}

const manualCreate = z.object({
  debitLedgerUuid: resourceUuid,
  creditLedgerUuid: resourceUuid,
  amount: positiveAmount,
  date: day,
  note: z.string().trim().max(500).optional(),
  requestKey: z.string().trim().min(1).max(100),
  status: z.enum(['draft', 'posted']),
})

const draftPatch = z.object({
  version: z.number().int().nonnegative(),
  debitLedgerUuid: resourceUuid.optional(),
  creditLedgerUuid: resourceUuid.optional(),
  amount: positiveAmount.optional(),
  date: day.optional(),
  note: z.string().trim().max(500).optional(),
})

const versionBody = z.object({
  version: z.number().int().nonnegative(),
})

export const FinancePageModel = {
  ledger,
  transaction,
  supplierEntry,
  summary,
  supplierLedger,
  ledgerList: z.object({ items: z.array(ledger), ...paging }),
  transactionList: z.object({ items: z.array(transaction), ...paging }),
  moneyInput: z.object(moneyBody),
  manualCreate,
  draftPatch,
  versionBody,
}

export type FinanceLedger = z.infer<typeof ledger>
export type FinanceLedgerKind = z.infer<typeof ledgerKind>
export type FinanceTransaction = z.infer<typeof transaction>
export type FinanceTransactionKind = z.infer<typeof transactionKind>
export type FinanceTransactionStatus = z.infer<typeof transactionStatus>
export type SupplierLedgerEntry = z.infer<typeof supplierEntry>
export type FinanceSummary = z.infer<typeof summary>
export type SupplierLedger = z.infer<typeof supplierLedger>
export type MoneyInput = z.infer<typeof FinancePageModel.moneyInput>
export type ManualTransactionInput = z.infer<typeof manualCreate>
export type DraftTransactionPatch = z.infer<typeof draftPatch>

const ledgerKindKeys: Record<FinanceLedgerKind, string> = {
  current: 'ledgerKind.current',
  cash: 'ledgerKind.cash',
  bank: 'ledgerKind.bank',
  income: 'ledgerKind.income',
  expense: 'ledgerKind.expense',
  purchase: 'ledgerKind.purchase',
  legacy: 'ledgerKind.legacy',
  deposit_paid: 'ledgerKind.depositPaid',
  deposit_held: 'ledgerKind.depositHeld',
}

const transactionKindKeys: Record<FinanceTransactionKind, string> = {
  income: 'kind.income',
  expense: 'kind.expense',
  supplier_payment: 'kind.supplierPayment',
  sale_receipt: 'kind.saleReceipt',
  purchase: 'kind.purchase',
  transfer: 'kind.transfer',
  purchase_invoice: 'kind.purchaseInvoice',
  sale_invoice: 'kind.saleInvoice',
  purchase_return: 'kind.purchaseReturn',
  sale_return: 'kind.saleReturn',
  deposit_offset: 'kind.depositOffset',
}

const transactionStatusKeys: Record<FinanceTransactionStatus, string> = {
  draft: 'status.draft',
  posted: 'status.posted',
  cancelled: 'status.cancelled',
}

export function ledgerKindLabel(kind: FinanceLedgerKind): string {
  return t(`operations:finance.${ledgerKindKeys[kind]}`)
}

export function transactionKindLabel(kind: FinanceTransactionKind): string {
  return t(`operations:finance.${transactionKindKeys[kind]}`)
}

export function transactionStatusLabel(row: {
  status: FinanceTransactionStatus
}): string {
  return t(`operations:finance.${transactionStatusKeys[row.status]}`)
}

export function supplierEntryKindLabel(kind: string): string {
  if (kind === 'payment' || kind === 'supplier_payment')
    return t('operations:finance.kind.payment')
  if (kind === 'purchase') return t('operations:finance.kind.purchase')
  if (kind in transactionKindKeys)
    return t(
      `operations:finance.${transactionKindKeys[kind as FinanceTransactionKind]}`
    )
  return kind
}

/** Current-account sign: positive = receivable, negative = payable. */
export function currentBalanceLabel(balance: string): string {
  if (balance.startsWith('-')) {
    return t('operations:finance.balance.payable', {
      amount: balance.slice(1),
    })
  }
  return t('operations:finance.balance.receivable', { amount: balance })
}
