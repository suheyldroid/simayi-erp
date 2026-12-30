import { useId, useState, type FormEvent } from 'react'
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  BranchSelect,
  type BranchOption,
} from '@/features/branches/components/branch-select'
import { errorMessage } from '../api'
import {
  PersonnelModel,
  type PersonnelContact,
  type PersonnelCreate,
} from '../model'
import { PersonnelContactSelect } from './contact-select'

type Mode = 'new' | 'existing'

/**
 * Create sheet for one personnel assignment. A company page must pick the
 * destination active branch explicitly; a branch page writes into its own
 * verified route branch and never switches the URL. The contact is either a
 * new individual record or one company-accessible existing contact; the
 * backend still enforces the same scope and atomic account provisioning.
 */
export function PersonnelCreateSheet({
  fixedBranch,
  pending,
  error,
  onClose,
  onTargetChange,
  onSubmit,
}: {
  fixedBranch: BranchOption | null
  pending: boolean
  error: unknown
  onClose: () => void
  /** A new branch target is a new attempt; the old failure must not settle. */
  onTargetChange: () => void
  onSubmit: (input: { body: PersonnelCreate; branchUuid: string }) => void
}) {
  const nameId = useId()
  const phoneId = useId()
  const emailId = useId()
  const [mode, setMode] = useState<Mode>('new')
  const [pickedBranch, setPickedBranch] = useState<BranchOption | null>(null)
  const [displayName, setDisplayName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [contact, setContact] = useState<PersonnelContact | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)
  const target = fixedBranch ?? pickedBranch

  function chooseBranch(next: BranchOption | null) {
    if (next?.uuid === pickedBranch?.uuid) return
    setPickedBranch(next)
    setValidationError(null)
    onTargetChange()
  }

  function changeMode(next: string) {
    if (next !== 'new' && next !== 'existing') return
    setMode(next)
    setValidationError(null)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    if (target === null || !target.active) {
      setValidationError(t('operations:personnel.form.chooseBranch'))
      return
    }
    if (mode === 'existing') {
      if (contact === null) {
        setValidationError(t('operations:personnel.form.chooseContact'))
        return
      }
      setValidationError(null)
      onSubmit({
        body: { contactUuid: contact.uuid },
        branchUuid: target.uuid,
      })
      return
    }
    const parsed = PersonnelModel.newContact.safeParse({
      displayName,
      ...(phone.trim() ? { phone } : {}),
      ...(email.trim() ? { email } : {}),
    })
    if (!parsed.success) {
      setValidationError(
        parsed.error.issues[0]?.message ??
          t('operations:personnel.form.checkDetails')
      )
      return
    }
    setValidationError(null)
    onSubmit({ body: { contact: parsed.data }, branchUuid: target.uuid })
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <SheetContent
        className='w-full gap-0 p-0 sm:max-w-xl'
        onEscapeKeyDown={(event) => {
          if (pending) event.preventDefault()
        }}
        onInteractOutside={(event) => {
          if (pending) event.preventDefault()
        }}
      >
        <SheetHeader className='border-b p-4'>
          <SheetTitle>{t('operations:personnel.form.title')}</SheetTitle>
          <SheetDescription>
            {t('operations:personnel.form.description')}
          </SheetDescription>
        </SheetHeader>
        <form className='flex min-h-0 flex-1 flex-col' onSubmit={submit}>
          <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-4'>
            <fieldset disabled={pending} className='space-y-4'>
              <div className='space-y-2'>
                {fixedBranch === null ? (
                  <BranchSelect
                    label={t('operations:personnel.form.branch')}
                    value={pickedBranch}
                    disabled={pending}
                    onChange={chooseBranch}
                  />
                ) : (
                  <>
                    <p className='text-sm font-medium'>
                      {t('operations:personnel.form.branch')}
                    </p>
                    <p className='text-sm'>{fixedBranch.name}</p>
                  </>
                )}
                <p className='text-xs text-muted-foreground'>
                  {t('operations:personnel.form.branchHint')}
                </p>
              </div>
              <Tabs value={mode} onValueChange={changeMode}>
                <TabsList
                  className='w-full'
                  aria-label={t('operations:personnel.form.mode')}
                >
                  <TabsTrigger value='new'>
                    {t('operations:personnel.form.modeNew')}
                  </TabsTrigger>
                  <TabsTrigger value='existing'>
                    {t('operations:personnel.form.modeExisting')}
                  </TabsTrigger>
                </TabsList>
                <TabsContent value='new' className='space-y-4'>
                  <div className='space-y-2'>
                    <Label htmlFor={nameId}>
                      {t('operations:personnel.form.displayName')}
                    </Label>
                    <Input
                      id={nameId}
                      name='displayName'
                      value={displayName}
                      onChange={(event) => setDisplayName(event.target.value)}
                      maxLength={200}
                      required
                      placeholder={t(
                        'operations:personnel.form.displayNamePlaceholder'
                      )}
                    />
                  </div>
                  <div className='space-y-2'>
                    <Label htmlFor={phoneId}>
                      {t('operations:personnel.form.phone')}
                    </Label>
                    <Input
                      id={phoneId}
                      name='phone'
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      maxLength={50}
                      placeholder={t(
                        'operations:personnel.form.phonePlaceholder'
                      )}
                    />
                  </div>
                  <div className='space-y-2'>
                    <Label htmlFor={emailId}>
                      {t('operations:personnel.form.email')}
                    </Label>
                    <Input
                      id={emailId}
                      name='email'
                      type='email'
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      maxLength={254}
                      placeholder={t(
                        'operations:personnel.form.emailPlaceholder'
                      )}
                    />
                  </div>
                  <p className='text-xs text-muted-foreground'>
                    {t('operations:personnel.form.newContactHint')}
                  </p>
                </TabsContent>
                <TabsContent value='existing'>
                  <PersonnelContactSelect
                    value={contact}
                    disabled={pending}
                    onChange={setContact}
                  />
                </TabsContent>
              </Tabs>
            </fieldset>
            {validationError != null || error != null ? (
              <p role='alert' className='text-sm text-destructive'>
                {validationError ?? errorMessage(error)}
              </p>
            ) : null}
          </div>
          <SheetFooter className='border-t p-4 sm:flex-row sm:justify-end'>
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
                : t('operations:personnel.form.submit')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
