import { useState } from 'react'
import {
  keepPreviousData,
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { StatusBadge, type StatusTone } from '@/components/ui/status-badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { TablePagination } from '@/components/data-table'
import {
  PageErrorState,
  SectionCard,
} from '@/components/layout/page-primitives'
import { organizationApi, organizationErrorMessage } from './api'
import {
  organizationMemberRoles,
  organizationRoleLabel,
  splitMemberRoles,
  type OrgMember,
} from './model'

function roleTone(role: string): StatusTone {
  if (role === 'owner') return 'info'
  if (role === 'admin') return 'warning'
  return 'neutral'
}

function RoleChoices({
  idPrefix,
  selected,
  choices,
  disabled,
  onChange,
}: {
  idPrefix: string
  selected: string[]
  choices: string[]
  disabled: boolean
  onChange: (roles: string[]) => void
}) {
  return (
    <fieldset className='space-y-2.5' disabled={disabled}>
      <legend className='text-sm font-medium'>
        {t('global:organizationMembers.rolesLegend')}
      </legend>
      {choices.map((role) => {
        const id = `${idPrefix}-${role}`
        return (
          <div key={role} className='flex items-center gap-2'>
            <Checkbox
              id={id}
              checked={selected.includes(role)}
              onCheckedChange={(checked) => {
                onChange(
                  checked === true
                    ? [...selected, role]
                    : selected.filter((item) => item !== role)
                )
              }}
            />
            <Label htmlFor={id} className='font-normal'>
              {organizationRoleLabel(role)}
            </Label>
          </div>
        )
      })}
    </fieldset>
  )
}

function assignableRoles(actorRoles: string[]): string[] {
  if (actorRoles.includes('owner')) return [...organizationMemberRoles]
  if (actorRoles.includes('admin'))
    return organizationMemberRoles.filter((role) => role !== 'owner')
  return organizationMemberRoles.filter((role) => role === 'member')
}

export function MembersPanel({
  organizationId,
  actorRoles,
  canCreate,
  canUpdate,
  canDelete,
}: {
  organizationId: string
  actorRoles: string[]
  canCreate: boolean
  canUpdate: boolean
  canDelete: boolean
}) {
  const client = useQueryClient()
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [addOpen, setAddOpen] = useState(false)
  const [userId, setUserId] = useState('')
  const [roles, setRoles] = useState<string[]>(['member'])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const choices = assignableRoles(actorRoles)
  const members = useQuery({
    queryKey: ['organization', organizationId, 'members', page, pageSize],
    queryFn: () =>
      organizationApi.members(organizationId, page * pageSize, pageSize),
    placeholderData: keepPreviousData,
  })

  async function refresh() {
    await client.invalidateQueries({
      queryKey: ['organization', organizationId, 'members'],
    })
  }

  async function addMember(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError('')
    try {
      await organizationApi.addMember(organizationId, userId.trim(), roles)
      setUserId('')
      setRoles(['member'])
      setAddOpen(false)
      await refresh()
      toast.success(t('global:organizationMembers.added'))
    } catch (caught) {
      setError(organizationErrorMessage(caught))
    } finally {
      setPending(false)
    }
  }

  return (
    <SectionCard
      title={t('global:organizationMembers.heading')}
      description={t('global:organizationMembers.intro')}
      actions={
        canCreate ? (
          <Sheet
            open={addOpen}
            onOpenChange={(next) => {
              setAddOpen(next)
              if (next) setError('')
            }}
          >
            <SheetTrigger asChild>
              <Button>{t('global:organizationMembers.addTrigger')}</Button>
            </SheetTrigger>
            <SheetContent className='flex w-full flex-col gap-0 sm:max-w-md'>
              <form
                className='flex min-h-0 flex-1 flex-col'
                onSubmit={(event) => void addMember(event)}
              >
                <SheetHeader>
                  <SheetTitle>
                    {t('global:organizationMembers.addTitle')}
                  </SheetTitle>
                  <SheetDescription>
                    {t('global:organizationMembers.addDescription')}
                  </SheetDescription>
                </SheetHeader>
                <div className='min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-4'>
                  <div className='space-y-2'>
                    <Label htmlFor='member-user-id'>
                      {t('global:organizationMembers.userIdLabel')}
                    </Label>
                    <Input
                      id='member-user-id'
                      required
                      maxLength={128}
                      value={userId}
                      autoComplete='off'
                      onChange={(event) => setUserId(event.target.value)}
                    />
                  </div>
                  <RoleChoices
                    idPrefix='add-member'
                    selected={roles}
                    choices={choices}
                    disabled={pending}
                    onChange={setRoles}
                  />
                </div>
                <SheetFooter>
                  {error ? (
                    <p role='alert' className='text-sm text-destructive'>
                      {error}
                    </p>
                  ) : null}
                  <Button
                    disabled={
                      pending ||
                      roles.length === 0 ||
                      userId.trim().length === 0
                    }
                  >
                    {pending
                      ? t('global:shared.adding')
                      : t('global:organizationMembers.addTrigger')}
                  </Button>
                </SheetFooter>
              </form>
            </SheetContent>
          </Sheet>
        ) : undefined
      }
    >
      {members.isPending ? (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('global:organizationMembers.loading')}
        </p>
      ) : null}
      {members.isError ? (
        <PageErrorState
          message={t('global:organizationMembers.loadFailed')}
          retryLabel={t('global:shared.retry')}
          onRetry={() => void members.refetch()}
        />
      ) : null}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>
              {t('global:organizationMembers.columns.name')}
            </TableHead>
            <TableHead>
              {t('global:organizationMembers.columns.email')}
            </TableHead>
            <TableHead>
              {t('global:organizationMembers.columns.userId')}
            </TableHead>
            <TableHead>
              {t('global:organizationMembers.columns.roles')}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(members.data?.members ?? []).map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              organizationId={organizationId}
              choices={choices}
              actorIsOwner={actorRoles.includes('owner')}
              canUpdate={canUpdate}
              canDelete={canDelete}
              onChanged={refresh}
            />
          ))}
          {(members.data?.members ?? []).length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={4}
                className='py-8 text-center text-muted-foreground'
              >
                {t('global:organizationMembers.empty')}
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
      <TablePagination
        pageIndex={page}
        pageSize={pageSize}
        total={members.data?.total ?? 0}
        loading={members.isFetching}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />
    </SectionCard>
  )
}

function MemberRow({
  member,
  organizationId,
  choices,
  actorIsOwner,
  canUpdate,
  canDelete,
  onChanged,
}: {
  member: OrgMember
  organizationId: string
  choices: string[]
  actorIsOwner: boolean
  canUpdate: boolean
  canDelete: boolean
  onChanged: () => Promise<void>
}) {
  const current = splitMemberRoles(member.role)
  // Native rules keep the owner role owner-only. A legacy custom role label is
  // still displayed and can be replaced by an owner or admin.
  const locked = current.includes('owner') && !actorIsOwner
  const visible = [...new Set([...choices, ...current])]
  const [selected, setSelected] = useState(current)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [editOpen, setEditOpen] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const unchanged =
    selected.length === current.length &&
    selected.every((role) => current.includes(role))

  async function save() {
    if (!canUpdate || locked) return
    if (selected.length === 0) {
      setError(t('global:organizationMembers.rolesRequired'))
      return
    }
    setPending(true)
    setError('')
    try {
      await organizationApi.updateMemberRole(
        organizationId,
        member.id,
        selected
      )
      setEditOpen(false)
      await onChanged()
      toast.success(t('global:organizationMembers.rolesUpdated'))
    } catch (caught) {
      setError(organizationErrorMessage(caught))
    } finally {
      setPending(false)
    }
  }

  async function remove() {
    if (!canDelete) return
    setPending(true)
    setError('')
    try {
      await organizationApi.removeMember(organizationId, member.id)
      setConfirmRemove(false)
      await onChanged()
      toast.success(t('global:organizationMembers.removed'))
    } catch (caught) {
      setError(organizationErrorMessage(caught))
    } finally {
      setPending(false)
    }
  }

  return (
    <TableRow>
      <TableCell className='font-medium'>{member.user.name}</TableCell>
      <TableCell>{member.user.email}</TableCell>
      <TableCell className='font-mono text-xs break-all text-muted-foreground'>
        {member.userId}
      </TableCell>
      <TableCell className='space-y-2.5'>
        <div className='flex flex-wrap items-center gap-1.5'>
          {current.map((role) => (
            <StatusBadge key={role} tone={roleTone(role)}>
              {organizationRoleLabel(role)}
            </StatusBadge>
          ))}
        </div>
        {(canUpdate && !locked) || (canDelete && !locked) ? (
          <div className='flex flex-wrap items-center gap-2'>
            {canUpdate && !locked ? (
              <Sheet
                open={editOpen}
                onOpenChange={(next) => {
                  setEditOpen(next)
                  if (next) setError('')
                }}
              >
                <SheetTrigger asChild>
                  <Button type='button' variant='outline' size='sm'>
                    {t('global:organizationMembers.editTrigger')}
                  </Button>
                </SheetTrigger>
                <SheetContent className='flex w-full flex-col gap-0 sm:max-w-md'>
                  <SheetHeader>
                    <SheetTitle>
                      {t('global:organizationMembers.editTitle')}
                    </SheetTitle>
                    <SheetDescription>
                      {t('global:organizationMembers.editDescription', {
                        name: member.user.name,
                        email: member.user.email,
                      })}
                    </SheetDescription>
                  </SheetHeader>
                  <div className='min-h-0 flex-1 overflow-y-auto px-6 py-4'>
                    <RoleChoices
                      idPrefix={member.id}
                      selected={selected}
                      choices={visible}
                      disabled={pending}
                      onChange={setSelected}
                    />
                  </div>
                  <SheetFooter>
                    {editOpen && error ? (
                      <p role='alert' className='text-sm text-destructive'>
                        {error}
                      </p>
                    ) : null}
                    <Button
                      type='button'
                      disabled={
                        !canUpdate ||
                        pending ||
                        unchanged ||
                        selected.length === 0
                      }
                      onClick={() => void save()}
                    >
                      {pending
                        ? t('global:shared.saving')
                        : t('global:organizationMembers.saveRoles')}
                    </Button>
                  </SheetFooter>
                </SheetContent>
              </Sheet>
            ) : null}
            {canDelete && !locked ? (
              <Button
                type='button'
                variant='outline'
                size='sm'
                disabled={pending}
                onClick={() => setConfirmRemove(true)}
              >
                {t('global:organizationMembers.removeTrigger')}
              </Button>
            ) : null}
          </div>
        ) : null}
        {locked ? (
          <p className='text-xs text-muted-foreground'>
            {t('global:organizationMembers.ownerOnly')}
          </p>
        ) : null}
        {!editOpen && !confirmRemove && error ? (
          <p role='alert' className='text-sm text-destructive'>
            {error}
          </p>
        ) : null}
        <ConfirmDialog
          open={confirmRemove && canDelete && !locked}
          onOpenChange={setConfirmRemove}
          title={t('global:organizationMembers.removeTitle', {
            name: member.user.name,
          })}
          desc={t('global:organizationMembers.removeDescription')}
          destructive
          confirmText={t('global:organizationMembers.removeConfirm')}
          isLoading={pending}
          handleConfirm={() => void remove()}
        >
          {confirmRemove && error ? (
            <p role='alert' className='text-sm text-destructive'>
              {error}
            </p>
          ) : null}
        </ConfirmDialog>
      </TableCell>
    </TableRow>
  )
}
