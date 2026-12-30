import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { organizationSessionQueryKey } from '@/lib/auth'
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
  SheetTrigger,
} from '@/components/ui/sheet'
import { StatusBadge } from '@/components/ui/status-badge'
import { ConfirmDialog } from '@/components/confirm-dialog'
import {
  PageEmptyState,
  PageErrorState,
  SectionCard,
} from '@/components/layout/page-primitives'
import { organizationApi, organizationErrorMessage } from './api'
import type { OrgMember, OrgTeam } from './model'

export function TeamsPanel({
  organizationId,
  activeTeamId,
  currentUserId,
  canCreate,
  canUpdate,
  canDelete,
  canAddMember,
  canRemoveMember,
}: {
  organizationId: string
  activeTeamId: string | null
  currentUserId: string
  canCreate: boolean
  canUpdate: boolean
  canDelete: boolean
  canAddMember: boolean
  canRemoveMember: boolean
}) {
  const client = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const teams = useQuery({
    queryKey: ['organization', organizationId, 'teams'],
    queryFn: () => organizationApi.teams(organizationId),
  })
  const members = useQuery({
    queryKey: ['organization', organizationId, 'members', 'teams'],
    queryFn: async () => {
      const first = await organizationApi.members(organizationId, 0, 100)
      const rows = [...first.members]
      let offset = rows.length
      while (offset < first.total) {
        const page = await organizationApi.members(organizationId, offset, 100)
        if (page.members.length === 0) break
        rows.push(...page.members)
        offset += page.members.length
      }
      return { members: rows, total: first.total }
    },
  })
  const selected =
    teams.data?.find((team) => team.id === selectedId) ??
    teams.data?.[0] ??
    null

  async function refresh() {
    await Promise.all([
      client.invalidateQueries({
        queryKey: ['organization', organizationId, 'teams'],
      }),
      client.invalidateQueries({
        queryKey: ['organization', organizationId, 'team-members'],
      }),
      client.invalidateQueries({ queryKey: organizationSessionQueryKey }),
    ])
  }

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError('')
    try {
      const team = await organizationApi.createTeam(organizationId, name.trim())
      setName('')
      setSelectedId(team.id)
      setCreateOpen(false)
      await refresh()
      toast.success(t('global:organizationTeams.created'))
    } catch (caught) {
      setError(organizationErrorMessage(caught))
    } finally {
      setPending(false)
    }
  }

  return (
    <SectionCard
      title={t('global:organizationTeams.heading')}
      description={t('global:organizationTeams.intro')}
      actions={
        canCreate ? (
          <Sheet
            open={createOpen}
            onOpenChange={(next) => {
              setCreateOpen(next)
              if (next) setError('')
            }}
          >
            <SheetTrigger asChild>
              <Button>{t('global:organizationTeams.createTrigger')}</Button>
            </SheetTrigger>
            <SheetContent className='flex w-full flex-col gap-0 sm:max-w-md'>
              <form
                className='flex min-h-0 flex-1 flex-col'
                onSubmit={(event) => void create(event)}
              >
                <SheetHeader>
                  <SheetTitle>
                    {t('global:organizationTeams.createTitle')}
                  </SheetTitle>
                  <SheetDescription>
                    {t('global:organizationTeams.createDescription')}
                  </SheetDescription>
                </SheetHeader>
                <div className='min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4'>
                  <div className='space-y-2'>
                    <Label htmlFor='team-name'>
                      {t('global:organizationTeams.nameLabel')}
                    </Label>
                    <Input
                      id='team-name'
                      required
                      maxLength={100}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </div>
                </div>
                <SheetFooter>
                  {error ? (
                    <p role='alert' className='text-sm text-destructive'>
                      {error}
                    </p>
                  ) : null}
                  <Button disabled={pending || name.trim().length === 0}>
                    {pending
                      ? t('global:shared.creating')
                      : t('global:organizationTeams.create')}
                  </Button>
                </SheetFooter>
              </form>
            </SheetContent>
          </Sheet>
        ) : undefined
      }
    >
      {teams.isPending ? (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('global:organizationTeams.loading')}
        </p>
      ) : null}
      {teams.isError ? (
        <PageErrorState
          message={t('global:organizationTeams.loadFailed')}
          retryLabel={t('global:shared.retry')}
          onRetry={() => void teams.refetch()}
        />
      ) : null}
      {teams.data && teams.data.length === 0 ? (
        <PageEmptyState title={t('global:organizationTeams.empty')} />
      ) : null}
      {teams.data && teams.data.length > 0 && selected ? (
        <div className='space-y-5'>
          <div className='space-y-2'>
            <Label htmlFor='team-select'>
              {t('global:organizationTeams.selectLabel')}
            </Label>
            <Select value={selected.id} onValueChange={setSelectedId}>
              <SelectTrigger id='team-select' className='max-w-md'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {teams.data.map((team) => (
                  <SelectItem key={team.id} value={team.id}>
                    {team.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <TeamDetail
            key={selected.id}
            organizationId={organizationId}
            team={selected}
            active={activeTeamId === selected.id}
            currentUserId={currentUserId}
            members={members.data?.members ?? []}
            membersError={members.isError}
            canUpdate={canUpdate}
            canDelete={canDelete}
            canAddMember={canAddMember}
            canRemoveMember={canRemoveMember}
            onChanged={refresh}
          />
        </div>
      ) : null}
    </SectionCard>
  )
}

function TeamDetail({
  organizationId,
  team,
  active,
  currentUserId,
  members,
  membersError,
  canUpdate,
  canDelete,
  canAddMember,
  canRemoveMember,
  onChanged,
}: {
  organizationId: string
  team: OrgTeam
  active: boolean
  currentUserId: string
  members: OrgMember[]
  membersError: boolean
  canUpdate: boolean
  canDelete: boolean
  canAddMember: boolean
  canRemoveMember: boolean
  onChanged: () => Promise<void>
}) {
  const [name, setName] = useState(team.name)
  const [userId, setUserId] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [editOpen, setEditOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [pendingRemoval, setPendingRemoval] = useState<{
    userId: string
    label: string
  } | null>(null)
  const roster = useQuery({
    queryKey: ['organization', organizationId, 'team-members', team.id],
    queryFn: () => organizationApi.teamMembers(team.id),
  })
  const names = new Map(members.map((member) => [member.userId, member]))

  async function rename(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError('')
    try {
      await organizationApi.updateTeam(organizationId, team.id, name.trim())
      setEditOpen(false)
      await onChanged()
      toast.success(t('global:organizationTeams.renamed'))
    } catch (caught) {
      setError(organizationErrorMessage(caught))
    } finally {
      setPending(false)
    }
  }

  async function removeTeam() {
    if (!canDelete) return
    setPending(true)
    setError('')
    try {
      await organizationApi.removeTeam(organizationId, team.id)
      setConfirmDelete(false)
      await onChanged()
      toast.success(t('global:organizationTeams.deleted'))
    } catch (caught) {
      setError(organizationErrorMessage(caught))
    } finally {
      setPending(false)
    }
  }

  async function changeMembership(targetUserId: string, add: boolean) {
    if (add ? !canAddMember : !canRemoveMember) return false
    setPending(true)
    setError('')
    let succeeded = false
    try {
      if (add)
        await organizationApi.addTeamMember(
          organizationId,
          team.id,
          targetUserId
        )
      else
        await organizationApi.removeTeamMember(
          organizationId,
          team.id,
          targetUserId
        )
      await onChanged()
      toast.success(
        add
          ? t('global:organizationTeams.memberAdded')
          : t('global:organizationTeams.memberRemoved')
      )
      succeeded = true
    } catch (caught) {
      setError(organizationErrorMessage(caught))
    } finally {
      setPending(false)
    }
    return succeeded
  }

  async function addMember() {
    if (await changeMembership(userId, true)) {
      setUserId('')
      setAddOpen(false)
    }
  }

  async function confirmRemoveMember() {
    if (!pendingRemoval) return
    if (await changeMembership(pendingRemoval.userId, false))
      setPendingRemoval(null)
  }

  async function toggleActiveTeam() {
    setPending(true)
    setError('')
    try {
      await organizationApi.activateTeam(
        organizationId,
        active ? null : team.id
      )
    } catch (caught) {
      setPending(false)
      setError(organizationErrorMessage(caught))
    }
  }

  return (
    <div className='space-y-5 border border-border-subtle bg-background/40 p-5'>
      <div className='flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-4'>
        <div className='flex flex-wrap items-center gap-2.5'>
          <h3 className='text-base font-semibold text-foreground'>
            {team.name}
          </h3>
          {active ? (
            <StatusBadge tone='info'>
              {t('global:organizations.statusActive')}
            </StatusBadge>
          ) : null}
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <Button
            type='button'
            variant='outline'
            size='sm'
            disabled={pending}
            onClick={() => void toggleActiveTeam()}
          >
            {active
              ? t('global:organizationTeams.clearActive')
              : t('global:organizationTeams.useActive')}
          </Button>
          {canUpdate ? (
            <Sheet
              open={editOpen}
              onOpenChange={(next) => {
                setEditOpen(next)
                if (next) setError('')
              }}
            >
              <SheetTrigger asChild>
                <Button variant='outline' size='sm'>
                  {t('global:organizationTeams.editTrigger')}
                </Button>
              </SheetTrigger>
              <SheetContent className='flex w-full flex-col gap-0 sm:max-w-md'>
                <form
                  className='flex min-h-0 flex-1 flex-col'
                  onSubmit={(event) => void rename(event)}
                >
                  <SheetHeader>
                    <SheetTitle>
                      {t('global:organizationTeams.editTitle')}
                    </SheetTitle>
                    <SheetDescription>
                      {t('global:organizationTeams.editDescription')}
                    </SheetDescription>
                  </SheetHeader>
                  <div className='min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4'>
                    <div className='space-y-2'>
                      <Label htmlFor={`team-rename-${team.id}`}>
                        {t('global:organizationTeams.displayNameLabel')}
                      </Label>
                      <Input
                        id={`team-rename-${team.id}`}
                        required
                        maxLength={100}
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                      />
                    </div>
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
                        name.trim().length === 0 ||
                        name.trim() === team.name
                      }
                    >
                      {pending
                        ? t('global:shared.saving')
                        : t('global:organizationTeams.save')}
                    </Button>
                  </SheetFooter>
                </form>
              </SheetContent>
            </Sheet>
          ) : null}
          {canDelete ? (
            <Button
              type='button'
              variant='destructive'
              size='sm'
              disabled={pending}
              onClick={() => setConfirmDelete(true)}
            >
              {t('global:organizationTeams.deleteTrigger')}
            </Button>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete && canDelete}
        onOpenChange={setConfirmDelete}
        title={t('global:organizationTeams.deleteTitle')}
        desc={t('global:organizationTeams.deleteDescription')}
        destructive
        confirmText={t('global:organizationTeams.deleteConfirm')}
        isLoading={pending}
        handleConfirm={() => void removeTeam()}
      />

      <div className='space-y-3'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <h4 className='text-sm font-medium text-foreground'>
            {t('global:organizationTeams.membersHeading')}
          </h4>
          {canAddMember && roster.data && !membersError ? (
            <Sheet
              open={addOpen}
              onOpenChange={(next) => {
                setAddOpen(next)
                if (next) setError('')
              }}
            >
              <SheetTrigger asChild>
                <Button type='button' size='sm' variant='outline'>
                  {t('global:organizationTeams.addMemberTrigger')}
                </Button>
              </SheetTrigger>
              <SheetContent className='flex w-full flex-col gap-0 sm:max-w-md'>
                <div className='flex min-h-0 flex-1 flex-col'>
                  <SheetHeader>
                    <SheetTitle>
                      {t('global:organizationTeams.addMemberTitle')}
                    </SheetTitle>
                    <SheetDescription>
                      {t('global:organizationTeams.addMemberDescription')}
                    </SheetDescription>
                  </SheetHeader>
                  <div className='min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4'>
                    <div className='space-y-2'>
                      <Label htmlFor={`team-add-${team.id}`}>
                        {t('global:organizationTeams.memberLabel')}
                      </Label>
                      <Select
                        value={userId || undefined}
                        onValueChange={setUserId}
                        disabled={pending}
                      >
                        <SelectTrigger id={`team-add-${team.id}`}>
                          <SelectValue
                            placeholder={t(
                              'global:organizationTeams.memberPlaceholder'
                            )}
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {members
                            .filter(
                              (member) =>
                                !roster.data.some(
                                  (entry) => entry.userId === member.userId
                                )
                            )
                            .map((member) => (
                              <SelectItem
                                key={member.userId}
                                value={member.userId}
                              >
                                {member.user.name} ({member.user.email})
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <SheetFooter>
                    {addOpen && error ? (
                      <p role='alert' className='text-sm text-destructive'>
                        {error}
                      </p>
                    ) : null}
                    <Button
                      type='button'
                      disabled={pending || userId.length === 0}
                      onClick={() => void addMember()}
                    >
                      {pending
                        ? t('global:shared.adding')
                        : t('global:organizationTeams.addToTeam')}
                    </Button>
                  </SheetFooter>
                </div>
              </SheetContent>
            </Sheet>
          ) : null}
        </div>
        {roster.isPending ? (
          <p role='status' className='text-sm text-muted-foreground'>
            {t('global:organizationTeams.membersLoading')}
          </p>
        ) : null}
        {roster.isError ? (
          <div className='space-y-3'>
            <PageErrorState message={organizationErrorMessage(roster.error)} />
            <p className='text-sm text-muted-foreground'>
              {t('global:organizationTeams.membersLoadHint')}
            </p>
            {canAddMember ? (
              <Button
                type='button'
                size='sm'
                disabled={pending}
                onClick={() => void changeMembership(currentUserId, true)}
              >
                {t('global:organizationTeams.addMe')}
              </Button>
            ) : null}
          </div>
        ) : null}
        {roster.data ? (
          roster.data.length === 0 ? (
            <p className='text-sm text-muted-foreground'>
              {t('global:organizationTeams.noMembers')}
            </p>
          ) : (
            <ul className='divide-y divide-border-subtle text-sm'>
              {roster.data.map((entry) => {
                const member = names.get(entry.userId)
                return (
                  <li
                    key={entry.id}
                    className='flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0'
                  >
                    <span>
                      {member
                        ? `${member.user.name} (${member.user.email})`
                        : entry.userId}
                    </span>
                    {canRemoveMember ? (
                      <Button
                        type='button'
                        variant='outline'
                        size='sm'
                        disabled={pending}
                        onClick={() =>
                          setPendingRemoval({
                            userId: entry.userId,
                            label: member ? member.user.name : entry.userId,
                          })
                        }
                      >
                        {t('global:organizationTeams.remove')}
                      </Button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )
        ) : null}
        {canAddMember && roster.data && membersError ? (
          <PageErrorState
            message={t('global:organizationTeams.memberPickerFailed')}
          />
        ) : null}
      </div>
      {!editOpen && !addOpen && !pendingRemoval && error ? (
        <PageErrorState message={error} />
      ) : null}
      <ConfirmDialog
        open={pendingRemoval !== null && canRemoveMember}
        onOpenChange={(next) => {
          if (!next) setPendingRemoval(null)
        }}
        title={t('global:organizationTeams.removeTitle', {
          name:
            pendingRemoval?.label ?? t('global:organizationTeams.thisMember'),
        })}
        desc={t('global:organizationTeams.removeDescription')}
        destructive
        confirmText={t('global:organizationTeams.removeConfirm')}
        isLoading={pending}
        handleConfirm={() => void confirmRemoveMember()}
      >
        {pendingRemoval && error ? (
          <p role='alert' className='text-sm text-destructive'>
            {error}
          </p>
        ) : null}
      </ConfirmDialog>
    </div>
  )
}
