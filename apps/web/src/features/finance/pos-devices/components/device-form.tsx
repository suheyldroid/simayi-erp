import { useId, useState, type FormEvent } from 'react'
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
import { FlagInput } from '@/components/flag-input'
import {
  BranchSelect,
  type BranchOption,
} from '@/features/branches/components/branch-select'
import { errorMessage } from '../api'
import {
  PosDevicesPageModel,
  type PosDevice,
  type PosDeviceInput,
} from '../model'

/**
 * Bank POS device form. Update always submits the version the form was opened
 * with, so a concurrent edit fails instead of overwriting. There is no delete:
 * clearing `active` retires a device. A device belongs to the branch that
 * created it and can never be reassigned here.
 */
export function DeviceForm({
  device,
  fixedBranch,
  pending,
  error,
  onClose,
  onTargetChange,
  onSubmit,
}: {
  device: PosDevice | 'new'
  /**
   * Branch of a branch page, where the route already owns the target. `null`
   * is the company page: the device must pick its destination branch here.
   */
  fixedBranch: BranchOption | null
  pending: boolean
  error: unknown
  onClose: () => void
  /** A new target is a new intent; the old attempt must not settle here. */
  onTargetChange: () => void
  onSubmit: (input: { body: PosDeviceInput; branchUuid: string }) => void
}) {
  const creating = device === 'new'
  const current = creating ? undefined : device
  const nameId = useId()
  const bankId = useId()
  const terminalId = useId()
  const [pickedBranch, setPickedBranch] = useState<BranchOption | null>(null)
  const target = fixedBranch ?? pickedBranch
  const [name, setName] = useState(current?.name ?? '')
  const [bankName, setBankName] = useState(current?.bankName ?? '')
  const [terminal, setTerminal] = useState(current?.terminalId ?? '')
  const [active, setActive] = useState(current?.active ?? true)
  const [validationError, setValidationError] = useState<string | null>(null)

  function chooseTarget(next: BranchOption | null) {
    if (next?.uuid === pickedBranch?.uuid) return
    setPickedBranch(next)
    setValidationError(null)
    onTargetChange()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    if (target === null || !target.active) {
      setValidationError(t('operations:posDevices.form.chooseBranch'))
      return
    }
    const parsed = PosDevicesPageModel.deviceInput.safeParse({
      name,
      bankName,
      terminalId: terminal,
      active,
    })
    if (!parsed.success) {
      setValidationError(
        parsed.error.issues[0]?.message ??
          t('operations:posDevices.form.checkDetails')
      )
      return
    }
    setValidationError(null)
    onSubmit({ body: parsed.data, branchUuid: target.uuid })
  }

  const fields = (
    <>
      <div className='space-y-2'>
        {fixedBranch === null ? (
          <BranchSelect
            label={t('operations:posDevices.form.branch')}
            value={pickedBranch}
            disabled={pending}
            onChange={chooseTarget}
          />
        ) : (
          <>
            <p className='text-sm font-medium'>
              {t('operations:posDevices.form.branch')}
            </p>
            <p className='text-sm'>{fixedBranch.name}</p>
          </>
        )}
        <p className='text-xs text-muted-foreground'>
          {t('operations:posDevices.form.branchHint')}
        </p>
      </div>
      <div className='space-y-2'>
        <Label htmlFor={nameId}>{t('operations:posDevices.form.name')}</Label>
        <Input
          id={nameId}
          name='name'
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={100}
          required
          placeholder={t('operations:posDevices.form.namePlaceholder')}
        />
      </div>
      <div className='space-y-2'>
        <Label htmlFor={bankId}>{t('operations:posDevices.form.bank')}</Label>
        <Input
          id={bankId}
          name='bankName'
          value={bankName}
          onChange={(event) => setBankName(event.target.value)}
          maxLength={100}
          required
          placeholder={t('operations:posDevices.form.bankPlaceholder')}
        />
      </div>
      <div className='space-y-2'>
        <Label htmlFor={terminalId}>
          {t('operations:posDevices.form.terminalId')}
        </Label>
        <Input
          id={terminalId}
          name='terminalId'
          value={terminal}
          onChange={(event) => setTerminal(event.target.value)}
          maxLength={100}
          required
          placeholder={t('operations:posDevices.form.terminalPlaceholder')}
        />
      </div>
      <FlagInput
        name='active'
        label={t('operations:posDevices.form.active')}
        checked={active}
        disabled={pending}
        onChange={setActive}
      />
    </>
  )
  const actions = (
    <>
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
        disabled={pending || target === null || !target.active}
      >
        {pending
          ? t('operations:common.saving')
          : creating
            ? t('operations:posDevices.form.submitCreate')
            : t('operations:posDevices.form.submitSave')}
      </Button>
    </>
  )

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
          <DialogTitle>
            {creating
              ? t('operations:posDevices.form.createTitle')
              : t('operations:posDevices.form.editTitle')}
          </DialogTitle>
          <DialogDescription>
            {t('operations:posDevices.form.description')}
          </DialogDescription>
        </DialogHeader>
        <form className='flex min-h-0 flex-1 flex-col' onSubmit={submit}>
          <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-4'>
            <fieldset disabled={pending} className='space-y-4'>
              {fields}
            </fieldset>
            {validationError != null || error != null ? (
              <p role='alert' className='text-sm text-destructive'>
                {validationError ?? errorMessage(error)}
              </p>
            ) : null}
          </div>
          <DialogFooter className='border-t p-4'>{actions}</DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
