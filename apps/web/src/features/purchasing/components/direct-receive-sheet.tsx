import { useId, useRef, useState, type FormEvent } from 'react'
import { PlusIcon } from '@animateicons/react/lucide/plus-icon'
import { isPositiveDecimal } from '@/lib/decimal-string'
import { t } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { ConfirmDialog } from '@/components/confirm-dialog'
import {
  ItemSelect,
  type ItemOption,
} from '@/features/items/components/item-select'
import type { SupplierOption } from '@/features/supplier/components/supplier-select'
import { errorMessage } from '../api'
import {
  MAX_DIRECT_RECEIVE_ITEMS,
  PurchasingModel,
  type DirectReceiveInput,
} from '../model'
import { ActiveSupplierSelect } from './active-supplier-select'

const quantityPattern = /^\d+(?:\.\d{1,5})?$/
const pricePattern = /^\d+(?:\.\d{1,6})?$/

function newRequestKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
    return crypto.randomUUID()
  return `direct-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function normalizeDecimal(value: string) {
  const normalized = value.trim().replace(/,/g, '.')
  return normalized.startsWith('.') ? `0${normalized}` : normalized
}

type DirectRow = {
  id: string
  item: ItemOption | null
  quantity: string
  purchasePrice: string
}

/**
 * One-step purchase receipt for an active branch. Every submit captures the
 * branch through the branch-scoped API client; the request key covers the
 * whole form intent and stays stable across retries of an unchanged failed
 * submit. Priced rows close the order, while missing prices require a separate
 * deliberate confirmation and leave the order open.
 */
export function DirectReceiveSheet({
  branch,
  fixedSupplier,
  pending,
  error,
  onClose,
  onSubmit,
}: {
  branch: { name: string; active: boolean }
  fixedSupplier?: SupplierOption
  pending: boolean
  error: unknown
  onClose: () => void
  onSubmit: (body: DirectReceiveInput) => void
}) {
  const formId = useId()
  const nextRowId = useRef(1)
  const createRow = (): DirectRow => ({
    id: `${formId}-row-${nextRowId.current++}`,
    item: null,
    quantity: '',
    purchasePrice: '',
  })
  const [supplier, setSupplier] = useState<SupplierOption | null>(
    fixedSupplier ?? null
  )
  const [rows, setRows] = useState<DirectRow[]>(() => [
    {
      id: `${formId}-row-0`,
      item: null,
      quantity: '',
      purchasePrice: '',
    },
  ])
  const [requestKey, setRequestKey] = useState(newRequestKey)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [unpricedOpen, setUnpricedOpen] = useState(false)
  const chosenSupplier = fixedSupplier ?? supplier
  const rowCountId = `${formId}-row-count`
  const missingPriceRows = rows.filter(
    (row) => row.item !== null && normalizeDecimal(row.purchasePrice) === ''
  )
  const missingPriceItems = missingPriceRows.map(
    (row) => row.item?.name ?? t('operations:purchasing.direct.untitledItem')
  )
  const missingPrice = missingPriceRows.length > 0

  function bumpRequestKey() {
    setRequestKey(newRequestKey())
  }

  function updateSupplier(next: SupplierOption | null) {
    setSupplier(next)
    setValidationError(null)
    bumpRequestKey()
  }

  function updateRow(id: string, patch: Partial<DirectRow>) {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row))
    )
    setValidationError(null)
    bumpRequestKey()
  }

  function addRow() {
    if (rows.length >= MAX_DIRECT_RECEIVE_ITEMS) return
    const next = createRow()
    setRows((current) => [...current, next])
    setValidationError(null)
    bumpRequestKey()
  }

  function removeRow(id: string) {
    if (rows.length <= 1) return
    setRows((current) => current.filter((row) => row.id !== id))
    setValidationError(null)
    bumpRequestKey()
  }

  function validateRows(): {
    items: DirectReceiveInput['items']
    missing: string[]
  } | null {
    if (!branch.active) {
      setValidationError(
        t('operations:purchasing.direct.branchInactive', {
          branch: branch.name,
        })
      )
      return null
    }
    if (chosenSupplier === null) {
      setValidationError(t('operations:purchasing.direct.chooseSupplier'))
      return null
    }
    if (rows.length === 0) {
      setValidationError(t('operations:purchasing.direct.noItems'))
      return null
    }
    if (rows.length > MAX_DIRECT_RECEIVE_ITEMS) {
      setValidationError(
        t('operations:purchasing.direct.maxRows', {
          max: MAX_DIRECT_RECEIVE_ITEMS,
        })
      )
      return null
    }
    const items: DirectReceiveInput['items'] = []
    const missing: string[] = []
    const seen = new Set<string>()
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index]
      if (!row) continue
      if (row.item === null) {
        setValidationError(
          t('operations:purchasing.direct.chooseItem', { index: index + 1 })
        )
        return null
      }
      if (!row.item.units) {
        setValidationError(
          t('operations:purchasing.direct.missingUnit', {
            item: row.item.name,
          })
        )
        return null
      }
      if (seen.has(row.item.uuid)) {
        setValidationError(
          t('operations:purchasing.direct.duplicateItem', {
            item: row.item.name,
          })
        )
        return null
      }
      seen.add(row.item.uuid)
      const quantity = normalizeDecimal(row.quantity)
      if (!quantityPattern.test(quantity) || !isPositiveDecimal(quantity)) {
        setValidationError(
          t('operations:purchasing.direct.invalidQuantity', {
            item: row.item.name,
          })
        )
        return null
      }
      const purchasePrice = normalizeDecimal(row.purchasePrice)
      if (purchasePrice === '') {
        missing.push(row.item.name)
      } else if (!pricePattern.test(purchasePrice)) {
        setValidationError(
          t('operations:purchasing.direct.invalidPrice', {
            item: row.item.name,
          })
        )
        return null
      }
      items.push({
        itemUuid: row.item.uuid,
        quantity,
        ...(purchasePrice === '' ? {} : { purchasePrice }),
      })
    }
    return { items, missing }
  }

  function submitPriced(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const validated = validateRows()
    if (validated === null) return
    if (validated.missing.length > 0) {
      setValidationError(null)
      setUnpricedOpen(true)
      return
    }
    if (chosenSupplier === null) return
    const parsed = PurchasingModel.directReceiveInput.safeParse({
      supplierUuid: chosenSupplier.uuid,
      requestKey,
      items: validated.items,
    })
    if (!parsed.success) {
      setValidationError(errorMessage(parsed.error))
      return
    }
    setValidationError(null)
    setUnpricedOpen(false)
    onSubmit(parsed.data)
  }

  function requestUnpriced() {
    if (pending) return
    const validated = validateRows()
    if (validated === null) return
    if (validated.missing.length === 0) return
    setValidationError(null)
    setUnpricedOpen(true)
  }

  function submitUnpriced() {
    if (pending) return
    const validated = validateRows()
    if (validated === null || chosenSupplier === null) return
    if (validated.missing.length === 0) {
      setUnpricedOpen(false)
      return
    }
    const parsed = PurchasingModel.directReceiveInput.safeParse({
      supplierUuid: chosenSupplier.uuid,
      requestKey,
      acceptUnpriced: true,
      items: validated.items,
    })
    if (!parsed.success) {
      setValidationError(errorMessage(parsed.error))
      return
    }
    setValidationError(null)
    setUnpricedOpen(false)
    onSubmit(parsed.data)
  }

  const invalid = validationError !== null
  return (
    <>
      <Sheet
        open
        onOpenChange={(open) => {
          if (!open && !pending) onClose()
        }}
      >
        <SheetContent
          className='flex w-full flex-col gap-0 sm:max-w-2xl'
          onEscapeKeyDown={(event) => {
            if (pending) event.preventDefault()
          }}
          onInteractOutside={(event) => {
            if (pending) event.preventDefault()
          }}
        >
          <SheetHeader>
            <SheetTitle>{t('operations:purchasing.direct.title')}</SheetTitle>
            <SheetDescription>
              {t('operations:purchasing.direct.description', {
                branch: branch.name,
              })}
            </SheetDescription>
          </SheetHeader>
          <form
            className='flex min-h-0 flex-1 flex-col'
            onSubmit={submitPriced}
          >
            <div className='min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-6'>
              <fieldset disabled={pending} className='space-y-5'>
                {fixedSupplier ? (
                  <div className='space-y-1'>
                    <p className='text-sm font-medium'>
                      {t('operations:purchasing.direct.supplier')}
                    </p>
                    <p className='text-sm'>
                      {fixedSupplier.name}
                      {fixedSupplier.contact
                        ? ` · ${fixedSupplier.contact}`
                        : ''}
                    </p>
                    <p className='text-xs text-muted-foreground'>
                      {t('operations:purchasing.direct.fixedSupplierHint')}
                    </p>
                  </div>
                ) : (
                  <ActiveSupplierSelect
                    label={t('operations:purchasing.direct.supplier')}
                    value={supplier}
                    disabled={pending}
                    onChange={updateSupplier}
                  />
                )}
                <div className='space-y-3'>
                  <div className='flex flex-wrap items-center justify-between gap-3'>
                    <div>
                      <h2 className='text-base font-semibold'>
                        {t('operations:purchasing.direct.itemsTitle')}
                      </h2>
                      <p className='text-xs text-muted-foreground'>
                        {t('operations:purchasing.direct.itemsHint')}
                      </p>
                    </div>
                    <Button
                      type='button'
                      variant='outline'
                      size='sm'
                      disabled={
                        pending || rows.length >= MAX_DIRECT_RECEIVE_ITEMS
                      }
                      aria-describedby={rowCountId}
                      onClick={addRow}
                    >
                      <PlusIcon size={14} aria-hidden='true' />
                      {t('operations:purchasing.direct.addRow')}
                    </Button>
                  </div>
                  <p id={rowCountId} className='text-xs text-muted-foreground'>
                    {t('operations:purchasing.direct.rowCount', {
                      count: rows.length,
                      max: MAX_DIRECT_RECEIVE_ITEMS,
                    })}
                  </p>
                  {rows.map((row, index) => {
                    const excluded = rows.flatMap((other) =>
                      other.id !== row.id && other.item !== null
                        ? [other.item.uuid]
                        : []
                    )
                    const quantityId = `${row.id}-quantity`
                    const priceId = `${row.id}-price`
                    const priceHintId = `${row.id}-price-hint`
                    const unitId = `${row.id}-unit`
                    return (
                      <div
                        key={row.id}
                        className='space-y-3 rounded-md border border-border p-3'
                      >
                        <div className='flex flex-wrap items-center justify-between gap-2'>
                          <p className='text-sm font-medium'>
                            {t('operations:purchasing.direct.rowHeading', {
                              index: index + 1,
                            })}
                          </p>
                          <Button
                            type='button'
                            variant='outline'
                            size='sm'
                            disabled={pending || rows.length <= 1}
                            aria-label={t(
                              'operations:purchasing.direct.removeRowLabel',
                              { index: index + 1 }
                            )}
                            onClick={() => removeRow(row.id)}
                          >
                            {t('operations:purchasing.direct.removeRow')}
                          </Button>
                        </div>
                        <ItemSelect
                          label={t('operations:purchasing.direct.itemLabel', {
                            index: index + 1,
                          })}
                          value={row.item}
                          excludeIds={excluded}
                          invalid={invalid}
                          disabled={pending}
                          onChange={(item) => updateRow(row.id, { item })}
                        />
                        <div className='grid gap-3 sm:grid-cols-2'>
                          <div className='space-y-2'>
                            <Label htmlFor={quantityId}>
                              {t('operations:purchasing.direct.quantity')}
                            </Label>
                            <Input
                              id={quantityId}
                              name={`quantity-${index + 1}`}
                              inputMode='decimal'
                              value={row.quantity}
                              disabled={pending}
                              aria-label={t(
                                'operations:purchasing.direct.quantityInputLabel',
                                { index: index + 1 }
                              )}
                              aria-invalid={invalid || undefined}
                              aria-describedby={unitId}
                              placeholder={t(
                                'operations:purchasing.direct.quantityPlaceholder'
                              )}
                              onChange={(event) =>
                                updateRow(row.id, {
                                  quantity: event.target.value,
                                })
                              }
                            />
                            <p
                              id={unitId}
                              className={cn(
                                'text-xs text-muted-foreground',
                                row.item !== null &&
                                  !row.item.units &&
                                  'text-destructive'
                              )}
                            >
                              {row.item
                                ? row.item.units
                                  ? t('operations:purchasing.direct.unitHint', {
                                      unit: row.item.units,
                                    })
                                  : t(
                                      'operations:purchasing.direct.unitMissingHint'
                                    )
                                : t(
                                    'operations:purchasing.direct.unitPlaceholder'
                                  )}
                            </p>
                          </div>
                          <div className='space-y-2'>
                            <Label htmlFor={priceId}>
                              {t('operations:purchasing.direct.unitPrice')}
                            </Label>
                            <Input
                              id={priceId}
                              name={`purchasePrice-${index + 1}`}
                              inputMode='decimal'
                              value={row.purchasePrice}
                              disabled={pending}
                              aria-label={t(
                                'operations:purchasing.direct.priceInputLabel',
                                { index: index + 1 }
                              )}
                              aria-invalid={invalid || undefined}
                              aria-describedby={priceHintId}
                              placeholder={t(
                                'operations:purchasing.direct.unitPricePlaceholder'
                              )}
                              onChange={(event) =>
                                updateRow(row.id, {
                                  purchasePrice: event.target.value,
                                })
                              }
                            />
                            <p
                              id={priceHintId}
                              className='text-xs text-muted-foreground'
                            >
                              {t('operations:purchasing.direct.unitPriceHint')}
                            </p>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
                {missingPrice && (
                  <div
                    role='alert'
                    className='space-y-1 border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive'
                  >
                    <p className='font-medium'>
                      {t('operations:purchasing.direct.unpricedWarningTitle')}
                    </p>
                    <p>
                      {t('operations:purchasing.direct.unpricedWarning', {
                        items: missingPriceItems.join(', '),
                      })}
                    </p>
                  </div>
                )}
                {(validationError !== null || error != null) && (
                  <p role='alert' className='text-sm text-destructive'>
                    {validationError ?? errorMessage(error)}
                  </p>
                )}
              </fieldset>
            </div>
            <SheetFooter className='border-t p-4'>
              <p className='me-auto max-w-md self-center text-xs text-muted-foreground'>
                {t('operations:purchasing.direct.immutableHint')}
              </p>
              <Button
                type='button'
                variant='outline'
                onClick={onClose}
                disabled={pending}
              >
                {t('operations:common.cancel')}
              </Button>
              {missingPrice ? (
                <Button
                  type='button'
                  variant='outline'
                  onClick={requestUnpriced}
                  disabled={pending}
                >
                  {pending
                    ? t('operations:purchasing.direct.pending')
                    : t('operations:purchasing.direct.submitUnpriced')}
                </Button>
              ) : (
                <Button type='submit' disabled={pending}>
                  {pending
                    ? t('operations:purchasing.direct.pending')
                    : t('operations:purchasing.direct.submitPriced')}
                </Button>
              )}
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        open={unpricedOpen}
        onOpenChange={(open) => {
          if (!open && pending) return
          setUnpricedOpen(open)
        }}
        title={t('operations:purchasing.direct.unpricedConfirmTitle')}
        desc={t('operations:purchasing.direct.unpricedConfirmDescription', {
          supplier: chosenSupplier?.name ?? '—',
          items:
            missingPriceItems.length > 0
              ? missingPriceItems.join(', ')
              : t('operations:purchasing.direct.untitledItem'),
        })}
        cancelBtnText={t('operations:purchasing.direct.keepEditing')}
        confirmText={t('operations:purchasing.direct.submitUnpriced')}
        disabled={pending || chosenSupplier === null}
        isLoading={pending}
        handleConfirm={submitUnpriced}
      >
        {validationError !== null && (
          <p role='alert' className='text-sm text-destructive'>
            {validationError}
          </p>
        )}
      </ConfirmDialog>
    </>
  )
}
