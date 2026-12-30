import { useId, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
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
import { FlagInput } from '@/components/flag-input'
import { errorMessage, contactsApi } from '../api'
import {
  ContactsModel,
  type Contact,
  type ContactCreate,
  type ContactKind,
  type ContactPatch,
} from '../model'

export type ContactDraft =
  | { mode: 'create' }
  | { mode: 'edit'; contact: Contact }

export function ContactForm({
  draft,
  onOpenChange,
  onSaved,
}: {
  draft: ContactDraft | null
  onOpenChange: (open: boolean) => void
  onSaved?: (contact: Contact) => void
}) {
  const client = useQueryClient()
  const editing = draft?.mode === 'edit'
  const save = useMutation({
    mutationFn: async (
      input: { mode: 'create'; body: ContactCreate } | { mode: 'edit'; uuid: string; body: ContactPatch }
    ) =>
      input.mode === 'create'
        ? contactsApi.create(input.body)
        : contactsApi.patch(input.uuid, input.body),
    onSuccess: async (saved) => {
      await client.invalidateQueries({ queryKey: ['contacts'] })
      toast.success(
        editing
          ? t('global:contacts.form.updatedToast')
          : t('global:contacts.form.createdToast')
      )
      onSaved?.(saved)
      onOpenChange(false)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <Sheet open={draft != null} onOpenChange={onOpenChange}>
      <SheetContent className='flex w-full flex-col gap-0 sm:max-w-md'>
        <SheetHeader>
          <SheetTitle>
            {editing
              ? t('global:contacts.form.editTitle')
              : t('global:contacts.form.createTitle')}
          </SheetTitle>
          <SheetDescription>
            {t('global:contacts.form.description')}
          </SheetDescription>
        </SheetHeader>
        {draft && (
          <ContactFormBody
            key={draft.mode === 'edit' ? draft.contact.uuid : 'create'}
            draft={draft}
            pending={save.isPending}
            error={save.error}
            onCancel={() => onOpenChange(false)}
            onSave={(input) => save.mutate(input)}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

function ContactFormBody({
  draft,
  pending,
  error,
  onCancel,
  onSave,
}: {
  draft: ContactDraft
  pending: boolean
  error: unknown
  onCancel: () => void
  onSave: (
    input:
      | { mode: 'create'; body: ContactCreate }
      | { mode: 'edit'; uuid: string; body: ContactPatch }
  ) => void
}) {
  const editing = draft.mode === 'edit'
  const current = editing ? draft.contact : null
  const displayId = useId()
  const legalId = useId()
  const taxId = useId()
  const phoneId = useId()
  const emailId = useId()
  const kindId = useId()
  const [kind, setKind] = useState<ContactKind>(
    current?.kind === 'business' ? 'business' : 'individual'
  )
  const [displayName, setDisplayName] = useState(current?.displayName ?? '')
  const [legalName, setLegalName] = useState(current?.legalName ?? '')
  const [tax, setTax] = useState(current?.taxId ?? '')
  const [phone, setPhone] = useState(current?.phone ?? '')
  const [email, setEmail] = useState(current?.email ?? '')
  const [active, setActive] = useState(current?.active ?? true)
  const [validationError, setValidationError] = useState<string | null>(null)

  return (
    <form
      className='flex min-h-0 flex-1 flex-col'
      onSubmit={(event) => {
        event.preventDefault()
        if (pending) return
        if (editing && current) {
          const parsed = ContactsModel.patch.safeParse({
            version: current.version,
            kind,
            displayName,
            legalName,
            taxId: tax,
            phone,
            email,
            active,
          })
          if (!parsed.success) {
            setValidationError(
              parsed.error.issues[0]?.message ??
                t('global:contacts.form.checkEntry')
            )
            return
          }
          setValidationError(null)
          onSave({ mode: 'edit', uuid: current.uuid, body: parsed.data })
          return
        }
        const parsed = ContactsModel.create.safeParse({
          kind,
          displayName,
          legalName,
          taxId: tax,
          phone,
          email,
        })
        if (!parsed.success) {
          setValidationError(
            parsed.error.issues[0]?.message ??
              t('global:contacts.form.checkEntry')
          )
          return
        }
        setValidationError(null)
        onSave({ mode: 'create', body: parsed.data })
      }}
    >
      <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-4'>
        <fieldset disabled={pending} className='space-y-4'>
          <div className='space-y-2'>
            <Label htmlFor={kindId}>{t('global:contacts.fields.kind')}</Label>
            <Select
              value={kind}
              onValueChange={(value) =>
                setKind(value === 'business' ? 'business' : 'individual')
              }
            >
              <SelectTrigger id={kindId} className='w-full'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='individual'>
                  {t('global:contacts.kind.individual')}
                </SelectItem>
                <SelectItem value='business'>
                  {t('global:contacts.kind.business')}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className='space-y-2'>
            <Label htmlFor={displayId}>
              {t('global:contacts.fields.displayName')}
            </Label>
            <Input
              id={displayId}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              required
              maxLength={200}
            />
          </div>
          <div className='space-y-2'>
            <Label htmlFor={legalId}>
              {t('global:contacts.fields.legalName')}
            </Label>
            <Input
              id={legalId}
              value={legalName}
              onChange={(event) => setLegalName(event.target.value)}
              maxLength={200}
            />
          </div>
          <div className='space-y-2'>
            <Label htmlFor={taxId}>{t('global:contacts.fields.taxId')}</Label>
            <Input
              id={taxId}
              value={tax}
              onChange={(event) => setTax(event.target.value)}
              maxLength={100}
            />
          </div>
          <div className='space-y-2'>
            <Label htmlFor={phoneId}>{t('global:contacts.fields.phone')}</Label>
            <Input
              id={phoneId}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              maxLength={100}
            />
          </div>
          <div className='space-y-2'>
            <Label htmlFor={emailId}>{t('global:contacts.fields.email')}</Label>
            <Input
              id={emailId}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              maxLength={200}
            />
          </div>
          {editing && (
            <FlagInput
              name='active'
              label={t('global:contacts.fields.active')}
              checked={active}
              onChange={setActive}
            />
          )}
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
          onClick={onCancel}
          disabled={pending}
        >
          {t('catalog:common.cancel')}
        </Button>
        <Button type='submit' disabled={pending}>
          {pending ? t('catalog:common.saving') : t('catalog:common.save')}
        </Button>
      </SheetFooter>
    </form>
  )
}
