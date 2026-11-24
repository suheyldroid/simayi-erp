import { useId, useState } from 'react'
import { t } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FieldInput } from '@/components/field-input'
import {
  BranchSelect,
  type BranchOption,
} from '@/features/branches/components/branch-select'
import {
  SupplierSelect,
  type SupplierOption,
} from '@/features/supplier/components/supplier-select'
import { errorMessage } from '../api'
import { PurchasingModel, type OrderInput } from '../model'

/** Supplier identity used when a fixed supplier context binds the form. */
export type PurchaseOrderSupplier = SupplierOption

const text = (form: FormData, key: string) => String(form.get(key) ?? '')

export function PurchaseOrderForm({
  pending,
  error,
  fixedSupplier,
  branch,
  onClose,
  onSubmit,
}: {
  pending: boolean
  error: unknown
  /** When set, the order is bound to this supplier and no picker is shown. */
  fixedSupplier?: PurchaseOrderSupplier
  /** Selected workspace branch; null means Company context. */
  branch?: BranchOption | null
  onClose: () => void
  onSubmit: (body: OrderInput) => void
}) {
  const targetDateId = useId()
  const [supplier, setSupplier] = useState<PurchaseOrderSupplier | null>(null)
  // The route branch is only the default origin. Picking here never navigates:
  // it decides the `branchUuid` written with this one order.
  const [origin, setOrigin] = useState<BranchOption | null>(branch ?? null)
  const [validationError, setValidationError] = useState<string | null>(null)
  const chosenSupplier = fixedSupplier ?? supplier
  const inactiveOrigin = origin !== null && !origin.active
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <DialogContent
        className='flex max-h-[90dvh] w-[calc(100%-2rem)] flex-col gap-0 p-0 sm:max-w-3xl'
        onEscapeKeyDown={(event) => {
          if (pending) event.preventDefault()
        }}
        onInteractOutside={(event) => {
          if (pending) event.preventDefault()
        }}
      >
        <DialogHeader className='border-b p-4'>
          <DialogTitle>{t('operations:purchasing.create.title')}</DialogTitle>
          <DialogDescription>
            {t('operations:purchasing.create.description')}
          </DialogDescription>
        </DialogHeader>
        <form
          className='flex min-h-0 flex-1 flex-col'
          onSubmit={(event) => {
            event.preventDefault()
            // A pending submission owns the form: no second write can start
            // while the first one is unanswered.
            if (pending) return
            if (!chosenSupplier) {
              setValidationError(
                t('operations:purchasing.create.chooseSupplier')
              )
              return
            }
            if (inactiveOrigin) {
              setValidationError(
                t('operations:purchasing.create.inactiveOrigin')
              )
              return
            }
            const form = new FormData(event.currentTarget)
            const reference = text(form, 'reference').trim()
            const description = text(form, 'description').trim()
            const supplierReference = text(form, 'supplierReference').trim()
            const targetDate = text(form, 'targetDate').trim()
            try {
              const body = PurchasingModel.orderInput.parse({
                supplierUuid: chosenSupplier.uuid,
                branchUuid: origin?.uuid ?? null,
                ...(reference === '' ? {} : { reference }),
                ...(description === '' ? {} : { description }),
                ...(supplierReference === '' ? {} : { supplierReference }),
                ...(targetDate === '' ? {} : { targetDate }),
              })
              setValidationError(null)
              onSubmit(body)
            } catch (caught) {
              setValidationError(errorMessage(caught))
            }
          }}
        >
          <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-4'>
            <fieldset disabled={pending} className='space-y-4'>
              {fixedSupplier ? (
                <div className='space-y-2'>
                  <p className='text-sm font-medium'>
                    {t('operations:purchasing.create.supplier')}
                  </p>
                  <p className='text-sm'>
                    {fixedSupplier.name}
                    {fixedSupplier.contact ? ` · ${fixedSupplier.contact}` : ''}
                  </p>
                  <p className='text-sm text-muted-foreground'>
                    {t('operations:purchasing.create.fixedSupplierHint')}
                  </p>
                </div>
              ) : (
                <SupplierSelect
                  label={t('operations:purchasing.create.supplier')}
                  value={supplier}
                  disabled={pending}
                  onChange={setSupplier}
                />
              )}
              <BranchSelect
                label={t('operations:purchasing.create.origin')}
                value={origin}
                disabled={pending}
                companyLabel={t('operations:purchasing.companyOrigin')}
                onChange={(next) => {
                  setOrigin(next)
                  setValidationError(null)
                }}
              />
              {inactiveOrigin && (
                <p role='alert' className='text-sm text-destructive'>
                  {t('operations:purchasing.create.inactiveOrigin')}
                </p>
              )}
              <p className='text-xs text-muted-foreground'>
                {t('operations:purchasing.create.originHint')}
              </p>
              <FieldInput
                field={{
                  name: 'reference',
                  label: t('operations:purchasing.create.reference'),
                  maxLength: 64,
                }}
              />
              <FieldInput
                field={{
                  name: 'description',
                  label: t('operations:purchasing.create.descriptionField'),
                  maxLength: 250,
                  type: 'textarea',
                }}
              />
              <FieldInput
                field={{
                  name: 'supplierReference',
                  label: t('operations:purchasing.create.supplierReference'),
                  maxLength: 64,
                }}
              />
              <div className='space-y-2'>
                <Label htmlFor={targetDateId}>
                  {t('operations:purchasing.create.targetDate')}
                </Label>
                <Input id={targetDateId} name='targetDate' type='date' />
              </div>
              <p className='text-sm text-muted-foreground'>
                {t('operations:purchasing.create.hint')}
              </p>
            </fieldset>
            {(validationError != null || error != null) && (
              <p role='alert' className='text-destructive'>
                {validationError ?? errorMessage(error)}
              </p>
            )}
          </div>
          <DialogFooter className='border-t p-4'>
            <Button
              type='button'
              variant='outline'
              onClick={onClose}
              disabled={pending}
            >
              {t('operations:common.cancel')}
            </Button>
            <Button type='submit' disabled={pending || inactiveOrigin}>
              {t('operations:purchasing.create.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
