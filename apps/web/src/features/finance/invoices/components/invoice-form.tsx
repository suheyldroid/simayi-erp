import { useId, useState } from 'react'
import { skipToken, useMutation, useQuery } from '@tanstack/react-query'
import { t } from '@/lib/i18n'
import { organizationCacheScope } from '@/lib/tenant'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { purchasingApi } from '@/features/purchasing/api'
import { purchaseOrderStatusLabel } from '@/features/purchasing/model'
import { supplierApi } from '@/features/supplier/api'
import {
  SupplierSelect,
  type SupplierOption,
} from '@/features/supplier/components/supplier-select'
import { errorMessage, invoicesApi } from '../api'
import {
  InvoiceModel,
  invoiceDiscountTypeLabel,
  invoiceDocumentTypeLabel,
  invoiceKindLabel,
  previewInvoiceTotals,
  type InvoiceCreateInput,
  type InvoiceDetail,
  type InvoiceDiscountType,
  type InvoiceDocumentType,
  type InvoiceKind,
  type InvoicePatchInput,
} from '../model'

const COMPLETED_ORDER_STATUS = 30
const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024

function newRequestKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
    return crypto.randomUUID()
  return `invoice-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

type InvoiceFormProps = {
  pending: boolean
  error: unknown
  onClose: () => void
} & (
  | { record?: undefined; onCreate: (body: InvoiceCreateInput) => void }
  | { record: InvoiceDetail; onUpdate: (body: InvoicePatchInput) => void }
)

export function InvoiceForm(props: InvoiceFormProps) {
  const { record, pending: saving, error, onClose } = props
  const upload = useMutation({ mutationFn: invoicesApi.uploadDocument })
  const pending = saving || upload.isPending
  const numberId = useId()
  const kindId = useId()
  const documentTypeId = useId()
  const dateId = useId()
  const dueDateId = useId()
  const notesId = useId()
  const discountTypeId = useId()
  const discountValueId = useId()
  const depositId = useId()
  const orderId = useId()
  const orderSearchId = useId()
  const subtotalId = useId()
  const vatTotalId = useId()
  const fileId = useId()

  const [supplier, setSupplier] = useState<SupplierOption | null>(() =>
    record === undefined
      ? null
      : {
          uuid: record.supplierUuid,
          name: record.supplierName,
          contact: '',
        }
  )
  const [number, setNumber] = useState(record?.number ?? '')
  const [kind, setKind] = useState<InvoiceKind>(record?.kind ?? 'purchase')
  const [documentType, setDocumentType] = useState<InvoiceDocumentType>(
    record?.documentType ?? 'paper'
  )
  const [date, setDate] = useState(
    record?.date ?? new Date().toISOString().slice(0, 10)
  )
  const [dueDate, setDueDate] = useState(record?.dueDate ?? '')
  const [notes, setNotes] = useState(record?.notes ?? '')
  const [subtotal, setSubtotal] = useState(record?.subtotal ?? '')
  const [vatTotal, setVatTotal] = useState(record?.vatTotal ?? '0')
  const [discountType, setDiscountType] = useState<InvoiceDiscountType>(
    record?.discountType ?? 'none'
  )
  const [discountValue, setDiscountValue] = useState(
    record?.discountValue ?? '0'
  )
  const [depositOffset, setDepositOffset] = useState(
    record?.depositOffset ?? '0'
  )
  const [purchaseOrderUuid, setPurchaseOrderUuid] = useState<string | null>(
    record?.purchaseOrderUuid ?? null
  )
  const [purchaseOrderLabel, setPurchaseOrderLabel] = useState(
    record?.purchaseOrderReference ?? record?.purchaseOrderUuid ?? ''
  )
  const [orderSearch, setOrderSearch] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [documentChange, setDocumentChange] =
    useState<InvoiceDetail['document']>()
  const attachedDocument =
    documentChange === undefined ? (record?.document ?? null) : documentChange
  const [requestKey, setRequestKey] = useState(newRequestKey)
  const [validationError, setValidationError] = useState<string | null>(null)

  /** Any changed intent gets a fresh replay key; retries keep it. */
  function touch() {
    setValidationError(null)
    if (record === undefined) setRequestKey(newRequestKey())
  }

  const snapshot = useQuery({
    queryKey: [
      'supplier',
      organizationCacheScope(),
      'detail',
      supplier?.uuid ?? 'none',
    ],
    queryFn: () => supplierApi.get(supplier?.uuid as string),
    enabled: supplier != null,
  })

  const orderSearchTerm = orderSearch.trim()
  const orders = useQuery({
    queryKey: [
      'purchasing',
      'orders',
      'invoice-select',
      organizationCacheScope(),
      supplier?.uuid ?? 'none',
      orderSearchTerm,
    ],
    queryFn:
      kind === 'purchase' && supplier !== null
        ? () =>
            purchasingApi.orders({
              pageSize: 100,
              supplierUuid: supplier.uuid,
              status: COMPLETED_ORDER_STATUS,
              search: orderSearchTerm,
            })
        : skipToken,
  })
  const completedOrders = orders.data?.items ?? []

  const snapshotData = snapshot.data
  const address = snapshotData
    ? [
        snapshotData.line1,
        snapshotData.line2,
        snapshotData.postalCode,
        snapshotData.postalCity,
        snapshotData.province,
        snapshotData.country,
      ]
        .filter((part) => part.trim() !== '')
        .join(' / ')
    : ''

  const amounts = {
    subtotal,
    vatTotal,
    discountType,
    discountValue: discountType === 'none' ? '0' : discountValue,
    depositOffset,
  }
  const totals = previewInvoiceTotals(amounts)

  function submit() {
    if (pending || supplier === null) return
    setValidationError(null)
    if (
      purchaseOrderUuid !== null &&
      file === null &&
      attachedDocument === null
    ) {
      setValidationError(t('operations:finance.invoices.documents.required'))
      return
    }
    const parsed = InvoiceModel.draftInput.safeParse({
      supplierUuid: supplier.uuid,
      number,
      kind,
      documentType,
      date,
      dueDate,
      notes,
      ...amounts,
      purchaseOrderUuid,
    })
    if (!parsed.success) {
      setValidationError(parsed.error.issues[0].message)
      return
    }
    const body = parsed.data
    function save(documentUuid?: string | null) {
      const draft = { ...body, documentUuid }
      if (props.record === undefined) props.onCreate({ ...draft, requestKey })
      else props.onUpdate({ ...draft, version: props.record.version })
    }

    if (file === null) {
      save(
        documentChange === undefined
          ? undefined
          : (documentChange?.uuid ?? null)
      )
      return
    }
    if (file.size === 0 || file.size > MAX_DOCUMENT_BYTES) {
      setValidationError(
        file.size === 0
          ? t('operations:finance.invoices.documents.emptyFile')
          : t('operations:finance.invoices.documents.tooLarge')
      )
      return
    }
    upload.mutate(file, {
      onSuccess: (nextDocument) => {
        // Retry the draft save with the same uploaded UUID, not a second file.
        setDocumentChange(nextDocument)
        setFile(null)
        save(nextDocument.uuid)
      },
    })
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <SheetContent className='flex w-full flex-col gap-0 sm:max-w-2xl'>
        <SheetHeader>
          <SheetTitle>
            {record === undefined
              ? t('operations:finance.invoices.form.createTitle')
              : t('operations:finance.invoices.form.editTitle')}
          </SheetTitle>
          <SheetDescription>
            {record === undefined
              ? t('operations:finance.invoices.form.createDescription')
              : t('operations:finance.invoices.form.editDescription')}
          </SheetDescription>
        </SheetHeader>
        <form
          className='flex min-h-0 flex-1 flex-col'
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <div className='min-h-0 flex-1 space-y-6 overflow-y-auto p-4'>
            <fieldset disabled={pending} className='space-y-4'>
              <SupplierSelect
                label={t('operations:finance.invoices.form.supplier')}
                value={supplier}
                disabled={pending}
                onChange={(next) => {
                  setSupplier(next)
                  setPurchaseOrderUuid(null)
                  setPurchaseOrderLabel('')
                  setOrderSearch('')
                  touch()
                }}
              />

              {supplier != null && (
                <div className='space-y-2 rounded-md border border-border p-3 text-sm'>
                  <p className='font-medium'>
                    {t('operations:finance.invoices.form.snapshotTitle')}
                  </p>
                  {snapshot.isPending && (
                    <p role='status' className='text-muted-foreground'>
                      {t('operations:finance.invoices.form.snapshotLoading')}
                    </p>
                  )}
                  {snapshot.isError && (
                    <p role='alert' className='text-destructive'>
                      {errorMessage(snapshot.error)}
                    </p>
                  )}
                  {snapshotData && (
                    <dl className='grid gap-1 sm:grid-cols-[auto_1fr]'>
                      <dt>
                        {t('operations:finance.invoices.form.snapshotName')}
                      </dt>
                      <dd>{snapshotData.name}</dd>
                      <dt>{t('operations:finance.invoices.form.taxId')}</dt>
                      <dd>{snapshotData.taxId || '—'}</dd>
                      <dt>{t('operations:finance.invoices.form.address')}</dt>
                      <dd>
                        {address ||
                          t('operations:finance.invoices.form.noAddress')}
                      </dd>
                    </dl>
                  )}
                  <p className='text-xs text-muted-foreground'>
                    {t('operations:finance.invoices.form.snapshotHint')}
                  </p>
                </div>
              )}

              <div className='grid gap-4 sm:grid-cols-2'>
                <div className='space-y-2'>
                  <Label htmlFor={numberId}>
                    {t('operations:finance.invoices.form.number')}
                  </Label>
                  <Input
                    id={numberId}
                    name='number'
                    value={number}
                    onChange={(event) => {
                      setNumber(event.target.value)
                      touch()
                    }}
                    maxLength={64}
                    required
                  />
                </div>
                <div className='space-y-2'>
                  <Label htmlFor={documentTypeId}>
                    {t('operations:finance.invoices.form.documentType')}
                  </Label>
                  <Select
                    value={documentType}
                    disabled={pending}
                    onValueChange={(value) => {
                      setDocumentType(value as InvoiceDocumentType)
                      touch()
                    }}
                  >
                    <SelectTrigger id={documentTypeId} className='w-full'>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(['paper', 'e_invoice', 'e_archive'] as const).map(
                        (value) => (
                          <SelectItem key={value} value={value}>
                            {invoiceDocumentTypeLabel(value)}
                          </SelectItem>
                        )
                      )}
                    </SelectContent>
                  </Select>
                  <p className='text-xs text-muted-foreground'>
                    {t('operations:finance.invoices.form.documentTypeHint')}
                  </p>
                </div>
              </div>

              <div className='grid gap-4 sm:grid-cols-2'>
                <div className='space-y-2'>
                  <Label htmlFor={kindId}>
                    {t('operations:finance.invoices.form.kind')}
                  </Label>
                  <Select
                    value={kind}
                    disabled={pending}
                    onValueChange={(value) => {
                      const next = value as InvoiceKind
                      setKind(next)
                      if (next !== 'purchase') {
                        setPurchaseOrderUuid(null)
                        setPurchaseOrderLabel('')
                        setOrderSearch('')
                      }
                      touch()
                    }}
                  >
                    <SelectTrigger id={kindId} className='w-full'>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(
                        [
                          'purchase',
                          'sale',
                          'purchase_return',
                          'sale_return',
                        ] as const
                      ).map((value) => (
                        <SelectItem key={value} value={value}>
                          {invoiceKindLabel(value)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className='space-y-2'>
                  <Label htmlFor={dateId}>
                    {t('operations:finance.invoices.form.date')}
                  </Label>
                  <Input
                    id={dateId}
                    name='date'
                    type='date'
                    value={date}
                    onChange={(event) => {
                      setDate(event.target.value)
                      touch()
                    }}
                    required
                  />
                </div>
                <div className='space-y-2'>
                  <Label htmlFor={dueDateId}>
                    {t('operations:finance.invoices.form.dueDate')}
                  </Label>
                  <Input
                    id={dueDateId}
                    name='dueDate'
                    type='date'
                    value={dueDate}
                    onChange={(event) => {
                      setDueDate(event.target.value)
                      touch()
                    }}
                  />
                </div>
              </div>

              <div className='grid gap-4 sm:grid-cols-2'>
                <div className='space-y-2'>
                  <Label htmlFor={subtotalId}>
                    {t('operations:finance.invoices.form.subtotal')}
                  </Label>
                  <Input
                    id={subtotalId}
                    name='subtotal'
                    inputMode='decimal'
                    value={subtotal}
                    maxLength={20}
                    required
                    onChange={(event) => {
                      setSubtotal(event.target.value)
                      touch()
                    }}
                  />
                </div>
                <div className='space-y-2'>
                  <Label htmlFor={vatTotalId}>
                    {t('operations:finance.invoices.detail.totals.vat')}
                  </Label>
                  <Input
                    id={vatTotalId}
                    name='vatTotal'
                    inputMode='decimal'
                    value={vatTotal}
                    maxLength={20}
                    required
                    onChange={(event) => {
                      setVatTotal(event.target.value)
                      touch()
                    }}
                  />
                </div>
              </div>

              {kind === 'purchase' && (
                <div className='space-y-2'>
                  {supplier !== null && (
                    <div className='space-y-2'>
                      <Label htmlFor={orderSearchId}>
                        {t(
                          'operations:finance.invoices.form.purchaseOrderSearch'
                        )}
                      </Label>
                      <Input
                        id={orderSearchId}
                        type='search'
                        value={orderSearch}
                        autoComplete='off'
                        onChange={(event) => setOrderSearch(event.target.value)}
                        onKeyDown={(event) => {
                          if (
                            event.key === 'Enter' &&
                            !event.nativeEvent.isComposing
                          )
                            event.preventDefault()
                        }}
                      />
                    </div>
                  )}
                  <Label htmlFor={orderId}>
                    {t('operations:finance.invoices.form.purchaseOrder')}
                  </Label>
                  <Select
                    value={purchaseOrderUuid ?? 'none'}
                    disabled={pending || supplier === null}
                    onValueChange={(value) => {
                      if (value === 'none') {
                        setPurchaseOrderUuid(null)
                        setPurchaseOrderLabel('')
                      } else {
                        const order = completedOrders.find(
                          (candidate) => candidate.uuid === value
                        )
                        setPurchaseOrderUuid(value)
                        setPurchaseOrderLabel(
                          order === undefined
                            ? purchaseOrderLabel
                            : `${order.reference} · ${purchaseOrderStatusLabel(order.status)}`
                        )
                      }
                      touch()
                    }}
                  >
                    <SelectTrigger id={orderId} className='w-full'>
                      <SelectValue
                        placeholder={t(
                          'operations:finance.invoices.form.purchaseOrderNone'
                        )}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value='none'>
                        {t(
                          'operations:finance.invoices.form.purchaseOrderNone'
                        )}
                      </SelectItem>
                      {purchaseOrderUuid !== null &&
                        !completedOrders.some(
                          (order) => order.uuid === purchaseOrderUuid
                        ) && (
                          <SelectItem value={purchaseOrderUuid}>
                            {purchaseOrderLabel || purchaseOrderUuid}
                          </SelectItem>
                        )}
                      {completedOrders.map((order) => (
                        <SelectItem key={order.uuid} value={order.uuid}>
                          {order.reference} ·{' '}
                          {purchaseOrderStatusLabel(order.status)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className='text-xs text-muted-foreground'>
                    {t('operations:finance.invoices.form.purchaseOrderHint')}
                  </p>
                  {supplier !== null && orders.isPending && (
                    <p role='status' className='text-xs text-muted-foreground'>
                      {t(
                        'operations:finance.invoices.form.purchaseOrderLoading'
                      )}
                    </p>
                  )}
                  {orders.isSuccess && completedOrders.length === 0 && (
                    <p role='status' className='text-xs text-muted-foreground'>
                      {t('operations:finance.invoices.form.purchaseOrderEmpty')}
                    </p>
                  )}
                  {orders.isError && (
                    <p role='alert' className='text-xs text-destructive'>
                      {errorMessage(orders.error)}
                    </p>
                  )}
                </div>
              )}

              <div className='grid gap-4 sm:grid-cols-3'>
                <div className='space-y-2'>
                  <Label htmlFor={discountTypeId}>
                    {t('operations:finance.invoices.form.discount')}
                  </Label>
                  <Select
                    value={discountType}
                    disabled={pending}
                    onValueChange={(value) => {
                      const next = value as InvoiceDiscountType
                      setDiscountType(next)
                      if (next === 'none') setDiscountValue('0')
                      touch()
                    }}
                  >
                    <SelectTrigger id={discountTypeId} className='w-full'>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(['none', 'percent', 'amount'] as const).map((value) => (
                        <SelectItem key={value} value={value}>
                          {invoiceDiscountTypeLabel(value)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {discountType !== 'none' && (
                  <div className='space-y-2'>
                    <Label htmlFor={discountValueId}>
                      {t('operations:finance.invoices.form.discountValue')}
                    </Label>
                    <Input
                      id={discountValueId}
                      name='discountValue'
                      value={discountValue}
                      onChange={(event) => {
                        setDiscountValue(event.target.value)
                        touch()
                      }}
                      inputMode='decimal'
                      maxLength={20}
                    />
                  </div>
                )}
                <div className='space-y-2'>
                  <Label htmlFor={depositId}>
                    {t('operations:finance.invoices.form.depositOffset')}
                  </Label>
                  <Input
                    id={depositId}
                    name='depositOffset'
                    value={depositOffset}
                    onChange={(event) => {
                      setDepositOffset(event.target.value)
                      touch()
                    }}
                    inputMode='decimal'
                    maxLength={20}
                  />
                </div>
              </div>
              <p className='text-xs text-muted-foreground'>
                {t('operations:finance.invoices.form.depositHint')}
              </p>

              {totals !== null && (
                <dl className='grid gap-3 border border-border p-3 text-sm sm:grid-cols-3'>
                  <div>
                    <dt className='text-muted-foreground'>
                      {t('operations:finance.invoices.detail.totals.discount')}
                    </dt>
                    <dd className='tabular-nums'>{totals.discountTotal} TRY</dd>
                  </div>
                  <div>
                    <dt className='text-muted-foreground'>
                      {t('operations:finance.invoices.detail.totals.total')}
                    </dt>
                    <dd className='tabular-nums'>{totals.total} TRY</dd>
                  </div>
                  <div>
                    <dt className='text-muted-foreground'>
                      {t('operations:finance.invoices.detail.totals.payable')}
                    </dt>
                    <dd className='font-medium tabular-nums'>
                      {totals.payableTotal} TRY
                    </dd>
                  </div>
                </dl>
              )}

              <div className='space-y-2'>
                <Label htmlFor={fileId}>
                  {t('operations:finance.invoices.documents.label')}
                </Label>
                <Input
                  id={fileId}
                  type='file'
                  accept='.pdf,application/pdf'
                  aria-describedby={`${fileId}-hint`}
                  onChange={(event) => {
                    const selected = event.currentTarget.files?.[0]
                    if (!selected) return
                    event.currentTarget.value = ''
                    setFile(selected)
                    upload.reset()
                    touch()
                  }}
                />
                <p
                  id={`${fileId}-hint`}
                  className='text-xs text-muted-foreground'
                >
                  {t('operations:finance.invoices.documents.hint')}{' '}
                  {purchaseOrderUuid !== null &&
                    t('operations:finance.invoices.documents.required')}
                </p>
                {attachedDocument !== null && (
                  <div className='flex flex-wrap items-center gap-2'>
                    <p className='text-sm wrap-anywhere'>
                      {t('operations:finance.invoices.documents.attached', {
                        name: attachedDocument.originalName,
                      })}
                    </p>
                    {file === null && purchaseOrderUuid === null && (
                      <Button
                        type='button'
                        size='sm'
                        variant='outline'
                        onClick={() => {
                          setDocumentChange(null)
                          touch()
                        }}
                      >
                        {t('operations:finance.invoices.documents.remove')}
                      </Button>
                    )}
                  </div>
                )}
                {file !== null && (
                  <div className='flex flex-wrap items-center gap-2'>
                    <p className='text-sm wrap-anywhere'>
                      {t('operations:finance.invoices.documents.selected', {
                        name: file.name,
                      })}
                    </p>
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      onClick={() => {
                        setFile(null)
                        upload.reset()
                        touch()
                      }}
                    >
                      {t(
                        'operations:finance.invoices.documents.clearSelection'
                      )}
                    </Button>
                  </div>
                )}
                {upload.isError && (
                  <p role='alert' className='text-sm text-destructive'>
                    {t('operations:finance.invoices.documents.uploadFailed', {
                      message: errorMessage(upload.error),
                    })}
                  </p>
                )}
              </div>

              <div className='space-y-2'>
                <Label htmlFor={notesId}>
                  {t('operations:finance.invoices.form.notes')}
                </Label>
                <Textarea
                  id={notesId}
                  name='notes'
                  value={notes}
                  maxLength={500}
                  rows={3}
                  onChange={(event) => {
                    setNotes(event.target.value)
                    touch()
                  }}
                />
              </div>
            </fieldset>

            {(validationError != null || error != null) && (
              <p role='alert' className='text-sm text-destructive'>
                {validationError ?? errorMessage(error)}
              </p>
            )}
          </div>
          <SheetFooter className='border-t p-4'>
            <Button
              type='button'
              variant='outline'
              onClick={onClose}
              disabled={pending}
            >
              {t('operations:common.cancel')}
            </Button>
            <Button type='submit' disabled={pending || supplier === null}>
              {upload.isPending
                ? t('operations:finance.invoices.documents.uploading')
                : saving
                  ? t('operations:common.saving')
                  : record === undefined
                    ? t('operations:finance.invoices.form.save')
                    : t('operations:finance.invoices.form.saveChanges')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
