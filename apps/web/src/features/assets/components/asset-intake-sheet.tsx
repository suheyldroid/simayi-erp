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
import { Textarea } from '@/components/ui/textarea'
import {
  assetApi,
  errorMessage,
  invalidateAssetOperationalCaches,
} from '../api'
import {
  AssetModel,
  isDecimalInput,
  parsePositiveInteger,
  type Asset,
  type AssetIntakeInput,
} from '../model'

export function AssetIntakeSheet({
  asset,
  branch,
  onClose,
}: {
  asset: Asset
  branch: BranchContext
  onClose: () => void
}) {
  const formId = useId()
  const client = useQueryClient()
  const [values, setValues] = useState<Record<string, string>>({})
  const [quantity, setQuantity] = useState('1')
  const [note, setNote] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)

  const activeFields = asset.fields.filter((field) => field.active)
  const hasIdentity = activeFields.some((field) => field.mode === 'identity')
  const intake = useMutation({
    mutationFn: (input: {
      assetUuid: string
      branchUuid: string
      body: AssetIntakeInput
      captured: CapturedBranchScope
    }) => assetApi.intake(input.assetUuid, input.branchUuid, input.body),
    onSuccess: async (_result, input) => {
      await invalidateAssetOperationalCaches(client, {
        organizationScope: input.captured.organizationScope,
        branchUuid: input.branchUuid,
      })
      if (!isBranchScopeCurrent(input.captured)) return
      toast.success(t('operations:assets.intake.created'))
      onClose()
    },
  })
  const pending = intake.isPending

  function setFieldValue(key: string, value: string) {
    setValues((current) => ({ ...current, [key]: value }))
    setValidationError(null)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    if (!branch.branch.active) {
      setValidationError(t('operations:assets.intake.branchInactive'))
      return
    }
    const submittedValues: Record<string, string> = {}
    for (const field of activeFields) {
      const raw = (values[field.key] ?? '').trim()
      if (raw === '') {
        if (field.required) {
          setValidationError(
            t('operations:assets.intake.requiredField', {
              label: field.label,
            })
          )
          return
        }
        continue
      }
      if (raw.length > 100) {
        setValidationError(
          t('operations:assets.intake.valueTooLong', {
            label: field.label,
          })
        )
        return
      }
      if (field.type === 'number' && !isDecimalInput(raw)) {
        setValidationError(
          t('operations:assets.intake.invalidNumber', {
            label: field.label,
          })
        )
        return
      }
      submittedValues[field.key] = raw
    }
    const parsedQuantity = parsePositiveInteger(hasIdentity ? '1' : quantity)
    if (parsedQuantity === null) {
      setValidationError(t('operations:assets.intake.invalidQuantity'))
      return
    }
    if (hasIdentity && parsedQuantity !== 1) {
      setValidationError(t('operations:assets.intake.invalidIdentityQuantity'))
      return
    }
    const parsed = AssetModel.intakeInput.safeParse({
      values: submittedValues,
      quantity: parsedQuantity,
      note,
    })
    if (!parsed.success) {
      setValidationError(errorMessage(parsed.error))
      return
    }
    setValidationError(null)
    intake.mutate({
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
          <SheetTitle>{t('operations:assets.intake.title')}</SheetTitle>
          <SheetDescription>
            {t('operations:assets.intake.description', { asset: asset.name })}
          </SheetDescription>
        </SheetHeader>
        <form className='flex min-h-0 flex-1 flex-col' onSubmit={submit}>
          <div className='min-h-0 flex-1 overflow-y-auto p-4 sm:p-6'>
            <fieldset disabled={pending} className='space-y-5'>
              <div className='space-y-2'>
                <p className='text-sm font-medium'>
                  {t('operations:assets.intake.branch')}
                </p>
                <p className='text-sm'>{branch.branch.name}</p>
                {!branch.branch.active && (
                  <p role='status' className='text-xs text-destructive'>
                    {t('operations:assets.intake.branchInactive')}
                  </p>
                )}
                <p className='text-xs text-muted-foreground'>
                  {t('operations:assets.intake.branchHint')}
                </p>
              </div>

              <div className='space-y-3'>
                <div className='space-y-1'>
                  <p className='text-sm font-medium'>
                    {t('operations:assets.intake.valuesTitle')}
                  </p>
                  <p className='text-xs text-muted-foreground'>
                    {t('operations:assets.intake.valuesHint')}
                  </p>
                </div>
                {activeFields.length === 0 ? (
                  <p className='border border-dashed border-border p-3 text-sm text-muted-foreground'>
                    {t('operations:assets.intake.noActiveFields')}
                  </p>
                ) : (
                  <div className='space-y-4'>
                    {activeFields.map((field) => {
                      const id = `${formId}-${field.key}`
                      const value = values[field.key] ?? ''
                      const options = field.options.filter(
                        (option) => option.trim() !== ''
                      )
                      return (
                        <div key={field.key} className='space-y-2'>
                          <Label htmlFor={id}>
                            {field.label}
                            {field.required ? (
                              <span aria-hidden='true'> *</span>
                            ) : null}
                          </Label>
                          {field.type === 'select' ? (
                            <Select
                              value={value || undefined}
                              disabled={pending}
                              onValueChange={(next) =>
                                setFieldValue(field.key, next)
                              }
                            >
                              <SelectTrigger
                                id={id}
                                className='w-full'
                                aria-required={field.required || undefined}
                              >
                                <SelectValue
                                  placeholder={t(
                                    'common:actions.selectPlaceholder'
                                  )}
                                />
                              </SelectTrigger>
                              <SelectContent>
                                {options.map((option, optionIndex) => (
                                  <SelectItem
                                    key={`${option}-${optionIndex}`}
                                    value={option}
                                  >
                                    {option}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <Input
                              id={id}
                              name={`field-${field.key}`}
                              type={field.type === 'date' ? 'date' : 'text'}
                              inputMode={
                                field.type === 'number' ? 'decimal' : undefined
                              }
                              value={value}
                              onChange={(event) =>
                                setFieldValue(field.key, event.target.value)
                              }
                              maxLength={
                                field.type === 'date' ? undefined : 100
                              }
                              disabled={pending}
                              aria-required={field.required || undefined}
                            />
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              <div className='space-y-2'>
                <Label htmlFor={`${formId}-quantity`}>
                  {t('operations:assets.intake.quantity')}
                </Label>
                <Input
                  id={`${formId}-quantity`}
                  name='quantity'
                  type='text'
                  inputMode='numeric'
                  value={hasIdentity ? '1' : quantity}
                  disabled={pending || hasIdentity}
                  onChange={(event) => {
                    setQuantity(event.target.value)
                    setValidationError(null)
                  }}
                  maxLength={9}
                />
                <p className='text-xs text-muted-foreground'>
                  {hasIdentity
                    ? t('operations:assets.intake.identityQuantityHint')
                    : t('operations:assets.intake.quantityHint')}
                </p>
              </div>

              <div className='space-y-2'>
                <Label htmlFor={`${formId}-note`}>
                  {t('operations:assets.intake.note')}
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
                  placeholder={t('operations:assets.intake.notePlaceholder')}
                />
              </div>
            </fieldset>

            {validationError !== null || intake.error !== null ? (
              <p role='alert' className='mt-4 text-sm text-destructive'>
                {validationError ?? errorMessage(intake.error)}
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
                : t('operations:assets.intake.submit')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
