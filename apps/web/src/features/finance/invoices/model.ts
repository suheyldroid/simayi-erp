import { z } from 'zod'
import { t } from '@/lib/i18n'
import { resourceUuid } from '@/lib/resource-uuid'

const paging = {
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
}

export const invoiceKind = z.enum([
  'purchase',
  'sale',
  'purchase_return',
  'sale_return',
])
export const invoiceDocumentType = z.enum(['paper', 'e_invoice', 'e_archive'])
export const invoiceStatus = z.enum(['draft', 'posted', 'cancelled'])
export const invoiceDiscountType = z.enum(['none', 'percent', 'amount'])

export type InvoiceKind = z.infer<typeof invoiceKind>
export type InvoiceDocumentType = z.infer<typeof invoiceDocumentType>
export type InvoiceStatus = z.infer<typeof invoiceStatus>
export type InvoiceDiscountType = z.infer<typeof invoiceDiscountType>

/** Calendar-valid `YYYY-MM-DD`; the API transports real dates only. */
function isCalendarDay(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

const day = z
  .string()
  .trim()
  .regex(
    /^\d{4}-\d{2}-\d{2}$/,
    t('operations:finance.invoices.form.invalidDate')
  )
  .refine(isCalendarDay, t('operations:finance.invoices.form.invalidDate'))

const dayOrNull = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  day.nullable()
)

/** Exact decimal string helpers; money never becomes a JavaScript number. */
const SCALE = 6
const FACTOR = 10n ** BigInt(SCALE)

function normalizeDecimal(value: string): string {
  const normalized = value.trim().replace(/,/g, '.')
  return normalized.startsWith('.') ? `0${normalized}` : normalized
}

/** Scale a plain decimal string to a fixed 6-decimal BigInt. */
function scaleDecimal(value: string): bigint {
  const [integer = '0', fraction = ''] = normalizeDecimal(value).split('.')
  return (
    BigInt(integer || '0') * FACTOR +
    BigInt((fraction + '0'.repeat(SCALE)).slice(0, SCALE))
  )
}

/** Render a scaled BigInt back as a plain decimal string without rounding. */
function formatScaled(value: bigint): string {
  const negative = value < 0n
  const absolute = negative ? -value : value
  const integer = absolute / FACTOR
  const fraction = (absolute % FACTOR)
    .toString()
    .padStart(SCALE, '0')
    .replace(/0+$/, '')
  return `${negative ? '-' : ''}${integer}${fraction ? `.${fraction}` : ''}`
}

const moneyRegex = /^\d{1,13}(?:\.\d{1,6})?$/

/** Response contract; the server owns every total and never sends numbers. */
const money = z.string()

const supplierSnapshot = z.object({
  name: z.string(),
  taxId: z.string(),
  line1: z.string(),
  line2: z.string(),
  postalCode: z.string(),
  postalCity: z.string(),
  province: z.string(),
  country: z.string(),
})

const document = z.object({ uuid: resourceUuid, originalName: z.string() })

const summary = z.object({
  uuid: resourceUuid,
  number: z.string(),
  kind: invoiceKind,
  documentType: invoiceDocumentType,
  status: invoiceStatus,
  date: day,
  dueDate: day.nullable(),
  supplierUuid: resourceUuid,
  supplierName: z.string(),
  subtotal: money,
  discountType: invoiceDiscountType,
  discountValue: money,
  discountTotal: money,
  vatTotal: money,
  total: money,
  depositOffset: money,
  payableTotal: money,
  version: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

const detail = summary.extend({
  notes: z.string(),
  supplierSnapshot,
  document: document.nullable(),
  purchaseOrderUuid: resourceUuid.nullable(),
  purchaseOrderReference: z.string().nullable(),
})

/** Input decimals are normalized to a plain dot decimal before validation. */
const moneyInput = z
  .string()
  .transform(normalizeDecimal)
  .pipe(
    z
      .string()
      .regex(moneyRegex, t('operations:finance.invoices.form.invalidAmount'))
  )

const amountsInput = z.object({
  subtotal: moneyInput,
  vatTotal: moneyInput,
  discountType: invoiceDiscountType,
  discountValue: moneyInput,
  depositOffset: moneyInput,
})

const PERCENT_DIVISOR = 100n * FACTOR

export function previewInvoiceTotals(input: z.input<typeof amountsInput>) {
  const parsed = amountsInput.safeParse(input)
  if (!parsed.success) return null
  const { subtotal, vatTotal, discountType, discountValue, depositOffset } =
    parsed.data
  const base = scaleDecimal(subtotal)
  const discount = scaleDecimal(discountValue)
  if (discountType === 'percent' && discount > PERCENT_DIVISOR) return null

  const discountTotal =
    discountType === 'percent'
      ? (base * discount + PERCENT_DIVISOR / 2n) / PERCENT_DIVISOR
      : discountType === 'amount'
        ? discount
        : 0n
  if (discountTotal > base) return null
  const total = base - discountTotal + scaleDecimal(vatTotal)
  const payableTotal = total - scaleDecimal(depositOffset)
  if (payableTotal < 0n) return null

  return {
    discountTotal: formatScaled(discountTotal),
    total: formatScaled(total),
    payableTotal: formatScaled(payableTotal),
  }
}

const editableFields = {
  supplierUuid: resourceUuid,
  number: z
    .string()
    .trim()
    .min(1, t('operations:finance.invoices.form.numberRequired'))
    .max(64),
  kind: invoiceKind,
  documentType: invoiceDocumentType,
  date: day,
  dueDate: dayOrNull,
  notes: z.string().trim().max(500),
  ...amountsInput.shape,
  documentUuid: resourceUuid.nullable().optional(),
  purchaseOrderUuid: resourceUuid.nullable().optional(),
}

const editableBase = z.object(editableFields)

type EditableDraft = z.infer<typeof editableBase>

function editableIssues(value: EditableDraft, ctx: z.RefinementCtx) {
  if (
    value.discountType === 'percent' &&
    moneyRegex.test(value.discountValue) &&
    scaleDecimal(value.discountValue) > PERCENT_DIVISOR
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['discountValue'],
      message: t('operations:finance.invoices.form.invalidRate'),
    })
  }
  if (value.purchaseOrderUuid != null && value.kind !== 'purchase') {
    ctx.addIssue({
      code: 'custom',
      path: ['purchaseOrderUuid'],
      message: t('operations:finance.invoices.form.purchaseOrderKind'),
    })
  }
}

const createInput = editableBase
  .extend({
    requestKey: z.string().trim().min(8).max(100),
  })
  .superRefine(editableIssues)

const patchInput = editableBase
  .extend({
    version: z.number().int().nonnegative(),
  })
  .superRefine(editableIssues)

const draftInput = editableBase.superRefine(editableIssues)

export const InvoiceModel = {
  summary,
  detail,
  document,
  draftInput,
  list: z.object({ items: z.array(summary), ...paging }),
  createInput,
  patchInput,
}

export type InvoiceSummary = z.infer<typeof summary>
export type InvoiceDetail = z.infer<typeof detail>
export type InvoiceCreateInput = z.infer<typeof createInput>
export type InvoicePatchInput = z.infer<typeof patchInput>

const kindKeys: Record<InvoiceKind, string> = {
  purchase: 'kinds.purchase',
  sale: 'kinds.sale',
  purchase_return: 'kinds.purchaseReturn',
  sale_return: 'kinds.saleReturn',
}

const documentTypeKeys: Record<InvoiceDocumentType, string> = {
  paper: 'documentTypes.paper',
  e_invoice: 'documentTypes.eInvoice',
  e_archive: 'documentTypes.eArchive',
}

const statusKeys: Record<InvoiceStatus, string> = {
  draft: 'statuses.draft',
  posted: 'statuses.posted',
  cancelled: 'statuses.cancelled',
}

const discountTypeKeys: Record<InvoiceDiscountType, string> = {
  none: 'discountTypes.none',
  percent: 'discountTypes.percent',
  amount: 'discountTypes.amount',
}

export function invoiceKindLabel(kind: InvoiceKind): string {
  return t(`operations:finance.invoices.${kindKeys[kind]}`)
}

export function invoiceDocumentTypeLabel(
  documentType: InvoiceDocumentType
): string {
  return t(`operations:finance.invoices.${documentTypeKeys[documentType]}`)
}

export function invoiceStatusLabel(status: InvoiceStatus): string {
  return t(`operations:finance.invoices.${statusKeys[status]}`)
}

export function invoiceDiscountTypeLabel(
  discountType: InvoiceDiscountType
): string {
  return t(`operations:finance.invoices.${discountTypeKeys[discountType]}`)
}
