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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import {
  assetApi,
  errorMessage,
  invalidateAssetOperationalCaches,
} from '../api'
import {
  AssetModel,
  parsePositiveInteger,
  type Asset,
  type AssetIssueInput,
  type AssetStock,
} from '../model'
import {
  AssetPersonnelSelect,
  type AssetPersonnelOption,
} from './asset-personnel-select'
import { AssetStockSelect } from './asset-stock-select'

export function AssetIssueSheet({
  asset,
  branch,
  initialStock = null,
  onClose,
}: {
  asset: Asset
  branch: BranchContext
  initialStock?: AssetStock | null
  onClose: () => void
}) {
  const formId = useId()
  const client = useQueryClient()
  const [selectedStock, setSelectedStock] = useState<AssetStock | null>(() =>
    initialStock !== null && initialStock.branch.uuid === branch.branchUuid
      ? initialStock
      : null
  )
  const [selectedPersonnel, setSelectedPersonnel] =
    useState<AssetPersonnelOption | null>(null)
  const [quantity, setQuantity] = useState('1')
  const [note, setNote] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)

  const issue = useMutation({
    mutationFn: (input: {
      assetUuid: string
      branchUuid: string
      body: AssetIssueInput
      captured: CapturedBranchScope
    }) => assetApi.issue(input.assetUuid, input.branchUuid, input.body),
    onSuccess: async (_result, input) => {
      await invalidateAssetOperationalCaches(client, {
        organizationScope: input.captured.organizationScope,
        branchUuid: input.branchUuid,
      })
      if (!isBranchScopeCurrent(input.captured)) return
      toast.success(t('operations:assets.issue.created'))
      onClose()
    },
  })
  const pending = issue.isPending

  function chooseStock(next: AssetStock | null) {
    setSelectedStock(next)
    setValidationError(null)
    issue.reset()
    setQuantity((current) => {
      const parsed = parsePositiveInteger(current)
      if (next !== null && parsed !== null && parsed > next.available)
        return '1'
      return current
    })
  }

  function choosePersonnel(next: AssetPersonnelOption | null) {
    setSelectedPersonnel(next)
    setValidationError(null)
    issue.reset()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    if (!branch.branch.active) {
      setValidationError(t('operations:assets.issue.branchInactive'))
      return
    }
    if (selectedStock === null) {
      setValidationError(t('operations:assets.issue.chooseStock'))
      return
    }
    if (selectedPersonnel === null || !selectedPersonnel.active) {
      setValidationError(t('operations:assets.issue.choosePersonnel'))
      return
    }
    const parsedQuantity = parsePositiveInteger(quantity)
    if (parsedQuantity === null) {
      setValidationError(t('operations:assets.issue.invalidQuantity'))
      return
    }
    if (parsedQuantity > selectedStock.available) {
      setValidationError(
        t('operations:assets.issue.exceedsAvailable', {
          available: selectedStock.available,
        })
      )
      return
    }
    const parsed = AssetModel.issueInput.safeParse({
      stockUuid: selectedStock.uuid,
      personnelUuid: selectedPersonnel.uuid,
      quantity: parsedQuantity,
      note,
    })
    if (!parsed.success) {
      setValidationError(errorMessage(parsed.error))
      return
    }
    setValidationError(null)
    issue.mutate({
      assetUuid: asset.uuid,
      branchUuid: branch.branchUuid,
      body: parsed.data,
      captured: captureBranchScope(branch.branchUuid),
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
          <SheetTitle>{t('operations:assets.issue.title')}</SheetTitle>
          <SheetDescription>
            {t('operations:assets.issue.description', { asset: asset.name })}
          </SheetDescription>
        </SheetHeader>
        <form className='flex min-h-0 flex-1 flex-col' onSubmit={submit}>
          <div className='min-h-0 flex-1 overflow-y-auto p-4 sm:p-6'>
            <fieldset disabled={pending} className='space-y-5'>
              <div className='space-y-2'>
                <p className='text-sm font-medium'>
                  {t('operations:assets.issue.branch')}
                </p>
                <p className='text-sm'>{branch.branch.name}</p>
                {!branch.branch.active && (
                  <p role='status' className='text-xs text-destructive'>
                    {t('operations:assets.issue.branchInactive')}
                  </p>
                )}
                <p className='text-xs text-muted-foreground'>
                  {t('operations:assets.issue.branchHint')}
                </p>
              </div>

              <AssetStockSelect
                key={branch.branchUuid}
                assetUuid={asset.uuid}
                fields={asset.fields}
                branchUuid={branch.branchUuid}
                value={selectedStock}
                onChange={chooseStock}
                disabled={pending || !branch.branch.active}
              />

              <AssetPersonnelSelect
                key={branch.branchUuid}
                branchUuid={branch.branchUuid}
                value={selectedPersonnel}
                onChange={choosePersonnel}
                disabled={pending || !branch.branch.active}
              />

              <div className='space-y-2'>
                <Label htmlFor={`${formId}-quantity`}>
                  {t('operations:assets.issue.quantity')}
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
                  {t('operations:assets.issue.quantityHint')}
                </p>
              </div>

              <div className='space-y-2'>
                <Label htmlFor={`${formId}-note`}>
                  {t('operations:assets.issue.note')}
                </Label>
                <Textarea
                  id={`${formId}-note`}
                  name='note'
                  value={note}
                  onChange={(event) => {
                    setNote(event.target.value)
                    setValidationError(null)
                  }}
                  maxLength={500}
                  rows={3}
                  placeholder={t('operations:assets.issue.notePlaceholder')}
                />
              </div>
            </fieldset>

            {validationError !== null || issue.error !== null ? (
              <p role='alert' className='mt-4 text-sm text-destructive'>
                {validationError ?? errorMessage(issue.error)}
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
            <Button type='submit' disabled={pending}>
              {pending
                ? t('operations:common.saving')
                : t('operations:assets.issue.submit')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
