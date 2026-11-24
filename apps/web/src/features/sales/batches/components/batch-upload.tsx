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
import {
  BranchSelect,
  type BranchOption,
} from '@/features/branches/components/branch-select'
import { errorMessage } from '../api'

export function BatchUpload({
  fixedBranch,
  pending,
  error,
  onClose,
  onTargetChange,
  onSubmit,
}: {
  /**
   * Branch of a branch page, where the route already owns the target. `null`
   * is the company page: the batch must pick the branch it belongs to here.
   */
  fixedBranch: BranchOption | null
  pending: boolean
  error: unknown
  onClose: () => void
  /** A new target is a new intent; the old attempt must not settle here. */
  onTargetChange: () => void
  onSubmit: (input: { file: File; branchUuid: string }) => void
}) {
  const fileId = useId()
  const [pickedBranch, setPickedBranch] = useState<BranchOption | null>(null)
  const target = fixedBranch ?? pickedBranch
  const [file, setFile] = useState<File | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)

  function chooseTarget(next: BranchOption | null) {
    if (next?.uuid === pickedBranch?.uuid) return
    setPickedBranch(next)
    setValidationError(null)
    onTargetChange()
  }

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
          <DialogTitle>{t('operations:batches.upload.title')}</DialogTitle>
          <DialogDescription>
            {fixedBranch === null
              ? t('operations:batches.upload.descriptionCompany')
              : t('operations:batches.upload.description', {
                  branch: fixedBranch.name,
                })}
          </DialogDescription>
        </DialogHeader>
        <form
          className='flex min-h-0 flex-1 flex-col'
          onSubmit={(event) => {
            event.preventDefault()
            if (pending) return
            if (target === null || !target.active) {
              setValidationError(t('operations:batches.upload.chooseBranch'))
              return
            }
            if (file === null) {
              setValidationError(t('operations:batches.upload.chooseFile'))
              return
            }
            setValidationError(null)
            // The destination is captured at submit: retrying this upload can
            // never land in another branch.
            onSubmit({ file, branchUuid: target.uuid })
          }}
        >
          <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-4'>
            <fieldset disabled={pending} className='space-y-4'>
              {fixedBranch === null && (
                <BranchSelect
                  label={t('operations:batches.upload.branchLabel')}
                  value={pickedBranch}
                  disabled={pending}
                  onChange={chooseTarget}
                />
              )}
              <div className='space-y-2'>
                <Label htmlFor={fileId}>
                  {t('operations:batches.upload.workbook')}
                </Label>
                <Input
                  id={fileId}
                  type='file'
                  accept='.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
                  disabled={pending}
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
                <p className='text-xs text-muted-foreground'>
                  {t('operations:batches.upload.hint')}
                </p>
              </div>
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
            <Button
              type='submit'
              disabled={pending || target === null || !target.active}
            >
              {pending
                ? t('operations:batches.upload.pending')
                : t('operations:batches.upload.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
