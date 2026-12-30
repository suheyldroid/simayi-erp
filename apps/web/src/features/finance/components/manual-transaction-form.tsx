import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { branchCacheScope } from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
import { useOrganizationScope } from '@/lib/organization-navigation'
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
import { errorMessage, financeApi } from '../api'
import {
  FinancePageModel,
  ledgerKindLabel,
  type DraftTransactionPatch,
  type FinanceTransaction,
  type ManualTransactionInput,
} from '../model'

function newRequestKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
    return crypto.randomUUID()
  return `txn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

type ManualTransactionFormProps =
  | {
      draft?: undefined
      pending: boolean
      error: unknown
      onClose: () => void
      onSubmit: (body: ManualTransactionInput) => void
      onUpdate?: undefined
    }
  | {
      draft: FinanceTransaction
      pending: boolean
      error: unknown
      onClose: () => void
      onSubmit?: undefined
      onUpdate: (body: DraftTransactionPatch) => void
    }

export function ManualTransactionForm({
  draft,
  pending,
  error,
  onClose,
  onSubmit,
  onUpdate,
}: ManualTransactionFormProps) {
  const amountId = useId()
  const dateId = useId()
  const noteId = useId()
  const debitId = useId()
  const creditId = useId()
  const statusId = useId()
  const { branchUuid } = useOrganizationScope()
  const scope = organizationCacheScope()
  const branchScope = branchCacheScope(branchUuid)
  const isEditing = draft !== undefined
  const [amount, setAmount] = useState(draft?.amount ?? '')
  const [date, setDate] = useState(
    () => draft?.occurredAt ?? new Date().toISOString().slice(0, 10)
  )
  const [note, setNote] = useState(draft?.note ?? '')
  const [debitLedgerUuid, setDebitLedgerUuid] = useState<string | null>(
    draft?.debitLedgerUuid ?? null
  )
  const [creditLedgerUuid, setCreditLedgerUuid] = useState<string | null>(
    draft?.creditLedgerUuid ?? null
  )
  const [status, setStatus] = useState<'draft' | 'posted'>('posted')
  const [requestKey, setRequestKey] = useState(newRequestKey)
  const [validationError, setValidationError] = useState<string | null>(null)
  const ledgers = useQuery({
    queryKey: [
      'finance',
      scope,
      'ledgers',
      'manual-select',
      branchScope,
      branchUuid,
    ],
    queryFn: async () => {
      const page = await financeApi.ledgers({
        page: 0,
        pageSize: 100,
        branchUuid,
      })
      return page.items.filter((ledger) => ledger.active)
    },
  })

  function bumpRequestKey() {
    setRequestKey(newRequestKey())
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <SheetContent className='flex w-full flex-col gap-0 sm:max-w-md'>
        <SheetHeader>
          <SheetTitle>
            {isEditing
              ? t('operations:finance.transactions.edit')
              : t('operations:finance.transactions.create')}
          </SheetTitle>
          <SheetDescription>
            {isEditing
              ? t('operations:finance.transactions.editDescription')
              : t('operations:finance.transactions.createDescription')}
          </SheetDescription>
        </SheetHeader>
        <form
          className='flex min-h-0 flex-1 flex-col'
          onSubmit={(event) => {
            event.preventDefault()
            if (pending) return
            if (isEditing) {
              const parsed = FinancePageModel.draftPatch.safeParse({
                version: draft.version,
                debitLedgerUuid: debitLedgerUuid ?? undefined,
                creditLedgerUuid: creditLedgerUuid ?? undefined,
                amount,
                date,
                note,
              })
              if (!parsed.success) {
                setValidationError(
                  parsed.error.issues[0]?.message ??
                    t('operations:finance.form.checkEntry')
                )
                return
              }
              setValidationError(null)
              onUpdate(parsed.data)
              return
            }
            const parsed = FinancePageModel.manualCreate.safeParse({
              debitLedgerUuid,
              creditLedgerUuid,
              amount,
              date,
              note,
              requestKey,
              status,
            })
            if (!parsed.success) {
              setValidationError(
                parsed.error.issues[0]?.message ??
                  t('operations:finance.form.checkEntry')
              )
              return
            }
            setValidationError(null)
            onSubmit(parsed.data)
          }}
        >
          <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-4'>
            <fieldset disabled={pending} className='space-y-4'>
              <div className='space-y-2'>
                <Label htmlFor={debitId}>
                  {t('operations:finance.transactions.columns.debit')}
                </Label>
                <Select
                  value={debitLedgerUuid ?? undefined}
                  onValueChange={(value) => {
                    setDebitLedgerUuid(value)
                    bumpRequestKey()
                  }}
                >
                  <SelectTrigger id={debitId} className='w-full'>
                    <SelectValue
                      placeholder={t(
                        'operations:finance.transactions.ledgerPlaceholder'
                      )}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {(ledgers.data ?? []).map((ledger) => (
                      <SelectItem key={ledger.uuid} value={ledger.uuid}>
                        {ledger.name} ({ledgerKindLabel(ledger.kind)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className='space-y-2'>
                <Label htmlFor={creditId}>
                  {t('operations:finance.transactions.columns.credit')}
                </Label>
                <Select
                  value={creditLedgerUuid ?? undefined}
                  onValueChange={(value) => {
                    setCreditLedgerUuid(value)
                    bumpRequestKey()
                  }}
                >
                  <SelectTrigger id={creditId} className='w-full'>
                    <SelectValue
                      placeholder={t(
                        'operations:finance.transactions.ledgerPlaceholder'
                      )}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {(ledgers.data ?? []).map((ledger) => (
                      <SelectItem key={ledger.uuid} value={ledger.uuid}>
                        {ledger.name} ({ledgerKindLabel(ledger.kind)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className='space-y-2'>
                <Label htmlFor={amountId}>
                  {t('operations:finance.form.amount')}
                </Label>
                <Input
                  id={amountId}
                  value={amount}
                  onChange={(event) => {
                    setAmount(event.target.value)
                    bumpRequestKey()
                  }}
                  inputMode='decimal'
                  maxLength={20}
                  required
                />
              </div>
              <div className='space-y-2'>
                <Label htmlFor={dateId}>
                  {t('operations:finance.form.date')}
                </Label>
                <Input
                  id={dateId}
                  type='date'
                  value={date}
                  onChange={(event) => {
                    setDate(event.target.value)
                    bumpRequestKey()
                  }}
                  required
                />
              </div>
              {!isEditing && (
                <div className='space-y-2'>
                  <Label htmlFor={statusId}>
                    {t('operations:finance.transactions.columns.status')}
                  </Label>
                  <Select
                    value={status}
                    onValueChange={(value) => {
                      setStatus(value === 'draft' ? 'draft' : 'posted')
                      bumpRequestKey()
                    }}
                  >
                    <SelectTrigger id={statusId} className='w-full'>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value='posted'>
                        {t('operations:finance.status.posted')}
                      </SelectItem>
                      <SelectItem value='draft'>
                        {t('operations:finance.status.draft')}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className='space-y-2'>
                <Label htmlFor={noteId}>
                  {t('operations:finance.form.note')}
                </Label>
                <Input
                  id={noteId}
                  value={note}
                  onChange={(event) => {
                    setNote(event.target.value)
                    bumpRequestKey()
                  }}
                  maxLength={500}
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
            <Button type='submit' disabled={pending}>
              {pending
                ? t('operations:common.saving')
                : isEditing
                  ? t('operations:common.save')
                  : t('operations:finance.transactions.create')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
