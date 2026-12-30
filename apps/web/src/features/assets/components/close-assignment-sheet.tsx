import { useId, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import type { BranchContext } from '@/lib/branch-boundary'
import {
  captureBranchScope,
  isBranchScopeCurrent,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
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
import { StatusBadge } from '@/components/ui/status-badge'
import { Textarea } from '@/components/ui/textarea'
import {
  assetApi,
  errorMessage,
  invalidateAssetOperationalCaches,
} from '../api'
import {
  AssetModel,
  parsePositiveInteger,
  type AssetAssignment,
  type AssetCloseInput,
  type AssetCloseKind,
  type AssetField,
} from '../model'
import { AssetValues } from './asset-values'

export function CloseAssignmentSheet({
  assignment,
  fields,
  branch,
  companyWide = false,
  onClose,
}: {
  assignment: AssetAssignment
  fields?: AssetField[]
  branch: BranchContext | null
  /** Company transport: closes custody in its original source branch. */
  companyWide?: boolean
  onClose: () => void
}) {
  const formId = useId()
  const client = useQueryClient()
  const branchActive =
    !companyWide &&
    branch !== null &&
    branch.branch.active &&
    branch.branchUuid === assignment.branch.uuid
  const [kind, setKind] = useState<AssetCloseKind>('return')
  const [quantity, setQuantity] = useState(String(assignment.remaining))
  const [note, setNote] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)

  const close = useMutation({
    mutationFn: (input: {
      assignmentUuid: string
      branchUuid: string | null
      sourceBranchUuid: string
      body: AssetCloseInput
      captured: CapturedBranchScope
    }) => assetApi.close(input.assignmentUuid, input.branchUuid, input.body),
    onSuccess: async (_result, input) => {
      await invalidateAssetOperationalCaches(client, {
        organizationScope: input.captured.organizationScope,
        branchUuid: input.sourceBranchUuid,
      })
      if (!isBranchScopeCurrent(input.captured)) return
      toast.success(
        input.body.kind === 'return'
          ? t('operations:assets.close.returned')
          : input.body.kind === 'lost'
            ? t('operations:assets.close.lost')
            : t('operations:assets.close.damaged')
      )
      onClose()
    },
  })
  const pending = close.isPending
  const noteRequired = kind !== 'return'

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    if (!companyWide && !branchActive) {
      setValidationError(t('operations:assets.close.branchInactive'))
      return
    }
    const parsedQuantity = parsePositiveInteger(quantity)
    if (parsedQuantity === null) {
      setValidationError(t('operations:assets.close.invalidQuantity'))
      return
    }
    if (parsedQuantity > assignment.remaining) {
      setValidationError(
        t('operations:assets.close.exceedsRemaining', {
          remaining: assignment.remaining,
        })
      )
      return
    }
    if (noteRequired && note.trim() === '') {
      setValidationError(t('operations:assets.close.noteRequired'))
      return
    }
    const parsed = AssetModel.closeInput.safeParse({
      quantity: parsedQuantity,
      kind,
      note,
    })
    if (!parsed.success) {
      setValidationError(errorMessage(parsed.error))
      return
    }
    setValidationError(null)
    close.mutate({
      assignmentUuid: assignment.uuid,
      branchUuid: companyWide ? null : assignment.branch.uuid,
      sourceBranchUuid: assignment.branch.uuid,
      body: parsed.data,
      captured: captureBranchScope(branch?.branchUuid ?? null),
    })
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <SheetContent
        className='w-full gap-0 sm:max-w-xl'
        onEscapeKeyDown={(event) => {
          if (pending) event.preventDefault()
        }}
        onInteractOutside={(event) => {
          if (pending) event.preventDefault()
        }}
      >
        <SheetHeader>
          <SheetTitle>{t('operations:assets.close.title')}</SheetTitle>
          <SheetDescription>
            {t('operations:assets.close.description', {
              asset: assignment.asset.name,
              personnel: assignment.personnel.name,
            })}
          </SheetDescription>
        </SheetHeader>
        <form className='flex min-h-0 flex-1 flex-col' onSubmit={submit}>
          <div className='min-h-0 flex-1 overflow-y-auto p-4 sm:p-6'>
            <fieldset disabled={pending} className='space-y-5'>
              <dl className='space-y-1.5 border border-border-subtle bg-card p-3 text-sm'>
                <div className='flex flex-wrap gap-1.5'>
                  <dt className='text-muted-foreground'>
                    {t('operations:assets.close.summaryAsset')}:
                  </dt>
                  <dd>{assignment.asset.name}</dd>
                </div>
                <div className='flex flex-wrap items-center gap-1.5'>
                  <dt className='text-muted-foreground'>
                    {t('operations:assets.close.summaryPersonnel')}:
                  </dt>
                  <dd className='inline-flex items-center gap-2'>
                    {assignment.personnel.name}
                    {!assignment.personnel.active && (
                      <StatusBadge tone='neutral'>
                        {t('operations:assets.assignments.inactivePersonnel')}
                      </StatusBadge>
                    )}
                  </dd>
                </div>
                <div className='flex flex-wrap gap-1.5'>
                  <dt className='text-muted-foreground'>
                    {t('operations:assets.close.summaryStock')}:
                  </dt>
                  <dd>
                    <AssetValues
                      values={assignment.stock.values}
                      fields={fields}
                      emptyLabel={t('operations:assets.stock.noValues')}
                    />
                  </dd>
                </div>
                <div className='flex flex-wrap gap-1.5'>
                  <dt className='text-muted-foreground'>
                    {t('operations:assets.close.summaryBranch')}:
                  </dt>
                  <dd>{assignment.branch.name}</dd>
                </div>
              </dl>

              {!assignment.personnel.active && (
                <p className='border border-border-subtle bg-secondary/40 px-3 py-2 text-xs text-muted-foreground'>
                  {t('operations:assets.close.inactivePersonnelHint')}
                </p>
              )}

              {!companyWide && !branchActive && (
                <p role='status' className='text-xs text-destructive'>
                  {t('operations:assets.close.branchInactive')}
                </p>
              )}

              <div className='space-y-2'>
                <Label htmlFor={`${formId}-kind`}>
                  {t('operations:assets.close.kind')}
                </Label>
                <Select
                  value={kind}
                  disabled={pending}
                  onValueChange={(value) => {
                    if (
                      value === 'return' ||
                      value === 'lost' ||
                      value === 'damaged'
                    ) {
                      setKind(value)
                      setValidationError(null)
                      close.reset()
                    }
                  }}
                >
                  <SelectTrigger id={`${formId}-kind`} className='w-full'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value='return'>
                      {t('operations:assets.close.kinds.return')}
                    </SelectItem>
                    <SelectItem value='lost'>
                      {t('operations:assets.close.kinds.lost')}
                    </SelectItem>
                    <SelectItem value='damaged'>
                      {t('operations:assets.close.kinds.damaged')}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <p className='text-xs text-muted-foreground'>
                  {kind === 'return'
                    ? t('operations:assets.close.kindHintReturn')
                    : kind === 'lost'
                      ? t('operations:assets.close.kindHintLost')
                      : t('operations:assets.close.kindHintDamaged')}
                </p>
              </div>

              <div className='space-y-2'>
                <Label htmlFor={`${formId}-quantity`}>
                  {t('operations:assets.close.quantity')}
                </Label>
                <Input
                  id={`${formId}-quantity`}
                  name='quantity'
                  type='text'
                  inputMode='numeric'
                  value={quantity}
                  onChange={(event) => {
                    setQuantity(event.target.value)
                    setValidationError(null)
                  }}
                  maxLength={9}
                />
                <p className='text-xs text-muted-foreground'>
                  {t('operations:assets.close.quantityHint', {
                    remaining: assignment.remaining,
                  })}
                </p>
              </div>

              <div className='space-y-2'>
                <Label htmlFor={`${formId}-note`}>
                  {t('operations:assets.close.note')}
                  {noteRequired ? <span aria-hidden='true'> *</span> : null}
                </Label>
                <Textarea
                  id={`${formId}-note`}
                  name='note'
                  value={note}
                  onChange={(event) => {
                    setNote(event.target.value)
                    setValidationError(null)
                  }}
                  aria-required={noteRequired || undefined}
                  maxLength={500}
                  rows={3}
                  placeholder={t('operations:assets.close.notePlaceholder')}
                />
                {noteRequired && (
                  <p className='text-xs text-muted-foreground'>
                    {t('operations:assets.close.noteRequiredHint')}
                  </p>
                )}
              </div>
            </fieldset>

            {validationError !== null || close.error !== null ? (
              <p role='alert' className='mt-4 text-sm text-destructive'>
                {validationError ?? errorMessage(close.error)}
              </p>
            ) : null}
          </div>
          <SheetFooter>
            <Button
              type='button'
              variant='outline'
              disabled={pending}
              onClick={onClose}
            >
              {t('operations:common.cancel')}
            </Button>
            <Button
              type='submit'
              disabled={pending || (!companyWide && !branchActive)}
            >
              {pending
                ? t('operations:common.saving')
                : t('operations:assets.close.submit')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
