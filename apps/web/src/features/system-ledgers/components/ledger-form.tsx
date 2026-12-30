import { useId, useState } from 'react'
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { toast } from 'sonner'
import { t } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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
import { errorMessage, financeAdminApi } from '@/features/finance/api'
import {
  FinanceAdminModel,
  type AdminLedger,
  type AdminLedgerCreate,
  type AdminLedgerPatch,
  type AdminOrganization,
} from '@/features/finance/admin-model'
import { contactsApi } from '@/features/contacts/api'

export type AdminLedgerDraft =
  | { mode: 'create' }
  | { mode: 'edit'; ledger: AdminLedger }

const NONE_BRANCH = '__none__'

export function AdminLedgerForm({
  draft,
  onOpenChange,
  onSaved,
}: {
  draft: AdminLedgerDraft | null
  onOpenChange: (open: boolean) => void
  onSaved?: (ledger: AdminLedger) => void
}) {
  const client = useQueryClient()
  const editing = draft?.mode === 'edit'
  const save = useMutation({
    mutationFn: async (
      input:
        | { mode: 'create'; body: AdminLedgerCreate }
        | { mode: 'edit'; uuid: string; body: AdminLedgerPatch }
    ) =>
      input.mode === 'create'
        ? financeAdminApi.createLedger(input.body)
        : financeAdminApi.patchLedger(input.uuid, input.body),
    onSuccess: async (saved) => {
      await client.invalidateQueries({ queryKey: ['finance-admin', 'ledgers'] })
      toast.success(
        editing
          ? t('global:ledgers.form.updatedToast')
          : t('global:ledgers.form.createdToast')
      )
      onSaved?.(saved)
      onOpenChange(false)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <Sheet open={draft != null} onOpenChange={onOpenChange}>
      <SheetContent className='flex w-full flex-col gap-0 sm:max-w-lg'>
        <SheetHeader>
          <SheetTitle>
            {editing
              ? t('global:ledgers.form.editTitle')
              : t('global:ledgers.form.createTitle')}
          </SheetTitle>
          <SheetDescription>
            {t('global:ledgers.form.description')}
          </SheetDescription>
        </SheetHeader>
        {draft && (
          <AdminLedgerFormBody
            key={draft.mode === 'edit' ? draft.ledger.uuid : 'create'}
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

function OrganizationMultiSelect({
  organizations,
  selected,
  onChange,
  disabled,
  labelId,
}: {
  organizations: readonly AdminOrganization[]
  selected: readonly string[]
  onChange: (ids: string[]) => void
  disabled?: boolean
  labelId: string
}) {
  return (
    <ul
      role='group'
      aria-labelledby={labelId}
      className='max-h-48 space-y-2 overflow-y-auto rounded-md border border-border p-3'
    >
      {organizations.length === 0 ? (
        <li className='text-sm text-muted-foreground'>
          {t('global:ledgers.form.organizationsEmpty')}
        </li>
      ) : (
        organizations.map((org) => {
          const checked = selected.includes(org.id)
          const id = `${labelId}-${org.id}`
          return (
            <li key={org.id} className='flex items-center gap-2'>
              <Checkbox
                id={id}
                checked={checked}
                disabled={disabled}
                onCheckedChange={(value) => {
                  const next = value === true
                  onChange(
                    next
                      ? [...selected, org.id]
                      : selected.filter((item) => item !== org.id)
                  )
                }}
              />
              <Label htmlFor={id} className='font-normal'>
                {org.name} ({org.slug})
              </Label>
            </li>
          )
        })
      )}
    </ul>
  )
}

function AdminLedgerFormBody({
  draft,
  pending,
  error,
  onCancel,
  onSave,
}: {
  draft: AdminLedgerDraft
  pending: boolean
  error: unknown
  onCancel: () => void
  onSave: (
    input:
      | { mode: 'create'; body: AdminLedgerCreate }
      | { mode: 'edit'; uuid: string; body: AdminLedgerPatch }
  ) => void
}) {
  const editing = draft.mode === 'edit'
  const current = editing ? draft.ledger : null
  const nameId = useId()
  const kindId = useId()
  const orgId = useId()
  const branchId = useId()
  const contactId = useId()
  const allowedOrgsId = useId()
  const [name, setName] = useState(current?.name ?? '')
  const [kind, setKind] = useState<'current' | 'cash' | 'bank'>(
    current?.kind === 'cash' ||
      current?.kind === 'bank' ||
      current?.kind === 'current'
      ? current.kind
      : 'cash'
  )
  const [ownerOrganizationId, setOwnerOrganizationId] = useState(
    current?.ownerOrganizationId ?? ''
  )
  const [ownerBranchUuid, setOwnerBranchUuid] = useState(
    current?.ownerBranchUuid ?? ''
  )
  const [contactUuid, setContactUuid] = useState(current?.contactUuid ?? '')
  const [organizationIds, setOrganizationIds] = useState<string[]>(
    current?.organizationIds ?? []
  )
  const [active, setActive] = useState(current?.active ?? true)
  const [validationError, setValidationError] = useState<string | null>(null)

  const creatingCurrent = !editing && kind === 'current'
  const creatingCashBank = !editing && (kind === 'cash' || kind === 'bank')
  const editingCurrent = editing && current?.kind === 'current'
  const editingCashBank =
    editing && (current?.kind === 'cash' || current?.kind === 'bank')

  const organizations = useQuery({
    queryKey: ['finance-admin', 'organizations', 'selector'],
    queryFn: () => financeAdminApi.organizations({ page: 0, pageSize: 100 }),
  })
  const contacts = useQuery({
    queryKey: ['contacts', 'selector'],
    queryFn: () => contactsApi.list({ page: 0, search: '', pageSize: 100 }),
    enabled: creatingCurrent || editingCurrent,
  })
  const branches = useQuery({
    queryKey: [
      'finance-admin',
      'branches',
      'selector',
      ownerOrganizationId || null,
    ],
    queryFn: () =>
      financeAdminApi.branches({
        page: 0,
        pageSize: 100,
        organizationId: ownerOrganizationId,
      }),
    enabled: creatingCashBank && ownerOrganizationId !== '',
  })

  const organizationName = (id: string | null) => {
    if (id === null || id === '') return null
    return (
      organizations.data?.items.find((org) => org.id === id)?.name ?? id
    )
  }

  return (
    <form
      className='flex min-h-0 flex-1 flex-col'
      onSubmit={(event) => {
        event.preventDefault()
        if (pending) return

        if (editing && current) {
          if (current.kind === 'current' && organizationIds.length === 0) {
            setValidationError(t('global:ledgers.form.organizationsRequired'))
            return
          }
          const parsed = FinanceAdminModel.patchLedger.safeParse({
            version: current.version,
            name,
            active,
            ...(current.kind === 'current' ? { organizationIds } : {}),
          })
          if (!parsed.success) {
            setValidationError(
              parsed.error.issues[0]?.message ??
                t('global:ledgers.form.checkEntry')
            )
            return
          }
          setValidationError(null)
          onSave({ mode: 'edit', uuid: current.uuid, body: parsed.data })
          return
        }

        if (kind === 'current') {
          if (!contactUuid) {
            setValidationError(t('global:ledgers.form.contactRequired'))
            return
          }
          if (organizationIds.length === 0) {
            setValidationError(t('global:ledgers.form.organizationsRequired'))
            return
          }
          const parsed = FinanceAdminModel.createLedger.safeParse({
            name,
            kind,
            contactUuid,
            organizationIds,
          })
          if (!parsed.success) {
            setValidationError(
              parsed.error.issues[0]?.message ??
                t('global:ledgers.form.checkEntry')
            )
            return
          }
          setValidationError(null)
          onSave({ mode: 'create', body: parsed.data })
          return
        }

        if (!ownerOrganizationId) {
          setValidationError(t('global:ledgers.form.ownerOrganizationRequired'))
          return
        }
        const parsed = FinanceAdminModel.createLedger.safeParse({
          name,
          kind,
          ownerOrganizationId,
          ownerBranchUuid: ownerBranchUuid || undefined,
          organizationIds: [ownerOrganizationId],
        })
        if (!parsed.success) {
          setValidationError(
            parsed.error.issues[0]?.message ??
              t('global:ledgers.form.checkEntry')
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
            <Label htmlFor={nameId}>{t('global:ledgers.fields.name')}</Label>
            <Input
              id={nameId}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={100}
            />
          </div>

          {!editing && (
            <div className='space-y-2'>
              <Label htmlFor={kindId}>{t('global:ledgers.fields.kind')}</Label>
              <Select
                value={kind}
                onValueChange={(value) => {
                  if (
                    value === 'cash' ||
                    value === 'bank' ||
                    value === 'current'
                  ) {
                    setKind(value)
                    setContactUuid('')
                    setOwnerOrganizationId('')
                    setOwnerBranchUuid('')
                    setOrganizationIds([])
                  }
                }}
              >
                <SelectTrigger id={kindId} className='w-full'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value='cash'>
                    {t('operations:finance.ledgerKind.cash')}
                  </SelectItem>
                  <SelectItem value='bank'>
                    {t('operations:finance.ledgerKind.bank')}
                  </SelectItem>
                  <SelectItem value='current'>
                    {t('operations:finance.ledgerKind.current')}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {creatingCurrent && (
            <>
              <div className='space-y-2'>
                <Label htmlFor={contactId}>
                  {t('global:ledgers.fields.contact')}
                </Label>
                <Select
                  value={contactUuid || undefined}
                  onValueChange={setContactUuid}
                >
                  <SelectTrigger id={contactId} className='w-full'>
                    <SelectValue
                      placeholder={t('global:ledgers.form.contactPlaceholder')}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {(contacts.data?.items ?? []).map((contact) => (
                      <SelectItem key={contact.uuid} value={contact.uuid}>
                        {contact.displayName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className='space-y-2'>
                <Label id={allowedOrgsId}>
                  {t('global:ledgers.fields.organizations')}
                </Label>
                <OrganizationMultiSelect
                  labelId={allowedOrgsId}
                  organizations={organizations.data?.items ?? []}
                  selected={organizationIds}
                  onChange={setOrganizationIds}
                  disabled={pending || organizations.isPending}
                />
              </div>
            </>
          )}

          {creatingCashBank && (
            <>
              <div className='space-y-2'>
                <Label htmlFor={orgId}>
                  {t('global:ledgers.fields.ownerOrganization')}
                </Label>
                <Select
                  value={ownerOrganizationId || undefined}
                  onValueChange={(value) => {
                    setOwnerOrganizationId(value)
                    setOwnerBranchUuid('')
                  }}
                >
                  <SelectTrigger id={orgId} className='w-full'>
                    <SelectValue
                      placeholder={t('global:ledgers.form.orgPlaceholder')}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {(organizations.data?.items ?? []).map((org) => (
                      <SelectItem key={org.id} value={org.id}>
                        {org.name} ({org.slug})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className='space-y-2'>
                <Label htmlFor={branchId}>
                  {t('global:ledgers.fields.ownerBranch')}
                </Label>
                <Select
                  value={ownerBranchUuid || NONE_BRANCH}
                  onValueChange={(value) =>
                    setOwnerBranchUuid(value === NONE_BRANCH ? '' : value)
                  }
                  disabled={ownerOrganizationId === ''}
                >
                  <SelectTrigger id={branchId} className='w-full'>
                    <SelectValue
                      placeholder={t('global:ledgers.form.branchPlaceholder')}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE_BRANCH}>
                      {t('global:ledgers.form.branchNone')}
                    </SelectItem>
                    {(branches.data?.items ?? []).map((branch) => (
                      <SelectItem key={branch.uuid} value={branch.uuid}>
                        {branch.name}
                        {branch.active
                          ? ''
                          : t('operations:common.inactiveSuffix')}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className='text-xs text-muted-foreground'>
                  {t('global:ledgers.form.branchOptionalHint')}
                </p>
              </div>
            </>
          )}

          {editingCurrent && (
            <div className='space-y-2'>
              <Label id={allowedOrgsId}>
                {t('global:ledgers.fields.organizations')}
              </Label>
              <OrganizationMultiSelect
                labelId={allowedOrgsId}
                organizations={organizations.data?.items ?? []}
                selected={organizationIds}
                onChange={setOrganizationIds}
                disabled={pending || organizations.isPending}
              />
              {current?.contactUuid && (
                <p className='text-sm text-muted-foreground'>
                  {t('global:ledgers.fields.contact')}:{' '}
                  {current.contactName ?? current.contactUuid}
                </p>
              )}
            </div>
          )}

          {editingCashBank && current && (
            <dl className='grid gap-2 rounded-md border border-border p-3 text-sm sm:grid-cols-[auto_1fr]'>
              <dt>{t('global:ledgers.fields.ownerOrganization')}</dt>
              <dd>
                {organizationName(current.ownerOrganizationId) ?? '—'}
              </dd>
              <dt>{t('global:ledgers.fields.ownerBranch')}</dt>
              <dd>{current.ownerBranchName ?? '—'}</dd>
            </dl>
          )}

          {editing && (
            <FlagInput
              name='active'
              label={t('global:ledgers.fields.active')}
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
