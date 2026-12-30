import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
import { isAdministrator, sessionQuery } from '@/lib/auth'
import { locale, t } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  DetailLoadingSkeleton,
  KeyValueGrid,
  KeyValueItem,
  PageErrorState,
  PageHeader,
  SectionCard,
} from '@/components/layout/page-primitives'
import { UserRequestError, usersApi } from './api'
import { AccountProfileForm } from './components/account-profile-form'
import { UserCredentialsForm } from './components/user-credentials-form'
import { UserStatusDialog } from './components/user-status-dialog'
import { userRoleLabel, type User } from './model'

export function UserDetail() {
  const { userId } = getRouteApi(
    '/_authenticated/_system/settings/system/users/$userId'
  ).useParams()
  const id = userId
  const invalidId = id.trim().length === 0
  const session = useQuery(sessionQuery)
  const platformAdmin = session.isSuccess && isAdministrator(session.data?.user)
  const sessionUserId = session.data?.user.id ?? ''
  const details = useQuery({
    queryKey: ['user', id],
    queryFn: () => usersApi.get(id),
    enabled: platformAdmin && !invalidId,
    refetchOnWindowFocus: false,
  })
  const detailStatus =
    details.error instanceof UserRequestError ? details.error.status : undefined
  const user = details.data
  const backLink = (
    <Link
      to='/settings/system/users'
      className='inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
    >
      <ArrowLeftIcon size={14} aria-hidden='true' />
      <span>{t('global:users.detail.backToUsers')}</span>
    </Link>
  )
  return (
    <section className='space-y-6'>
      <PageHeader
        as='h2'
        back={backLink}
        title={
          platformAdmin && user && !details.isError
            ? user.name || user.email
            : t('global:users.detail.title')
        }
        badge={
          platformAdmin && user && !details.isError ? (
            <StatusBadge
              tone={
                user.banned
                  ? 'destructive'
                  : user.isActive
                    ? 'positive'
                    : 'neutral'
              }
            >
              {user.banned
                ? t('global:users.status.banned')
                : user.isActive
                  ? t('global:users.status.active')
                  : t('global:users.status.inactive')}
            </StatusBadge>
          ) : undefined
        }
        description={
          platformAdmin && user && !details.isError ? user.email : undefined
        }
      />
      {session.isPending ? (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('global:shared.accountLoading')}
        </p>
      ) : null}
      {session.isError ? (
        <PageErrorState
          message={t('global:shared.accountLoadFailed')}
          retryLabel={t('global:shared.retry')}
          onRetry={() => void session.refetch()}
        />
      ) : null}
      {session.isSuccess && session.data && !platformAdmin ? (
        <PageErrorState message={t('global:users.directory.adminOnly')} />
      ) : null}
      {platformAdmin && invalidId ? (
        <PageErrorState message={t('global:users.detail.notFound')} />
      ) : null}
      {platformAdmin && !invalidId && details.isPending ? (
        <DetailLoadingSkeleton label={t('global:users.detail.loadingUser')} />
      ) : null}
      {platformAdmin && details.isError && detailStatus === 404 ? (
        <PageErrorState message={t('global:users.detail.notFound')} />
      ) : null}
      {platformAdmin && details.isError && detailStatus === 403 ? (
        <PageErrorState message={t('global:users.detail.forbidden')} />
      ) : null}
      {platformAdmin &&
      details.isError &&
      detailStatus !== 404 &&
      detailStatus !== 403 ? (
        <PageErrorState
          message={t('global:users.detail.loadFailed')}
          retryLabel={t('global:shared.retry')}
          onRetry={() => void details.refetch()}
        />
      ) : null}
      {platformAdmin && user && !details.isError ? (
        // Remount on an identity or record boundary so open sheets and
        // pending form state cannot carry over to another account.
        <AccountPanel key={`${sessionUserId}:${user.id}`} user={user} />
      ) : null}
    </section>
  )
}

function AccountPanel({ user }: { user: User }) {
  const [statusOpen, setStatusOpen] = useState(false)
  const [sheet, setSheet] = useState<'profile' | 'password' | null>(null)
  const [profilePending, setProfilePending] = useState(false)
  const deactivating = user.isActive && !user.banned
  return (
    <>
      <SectionCard
        title={t('global:users.detail.accountDetails')}
        actions={
          <Button variant='outline' onClick={() => setSheet('profile')}>
            {t('global:users.detail.editProfile')}
          </Button>
        }
      >
        <KeyValueGrid columns={2}>
          <KeyValueItem
            label={t('global:shared.email')}
            value={<span className='break-all'>{user.email}</span>}
          />
          <KeyValueItem
            label={t('global:users.detail.role')}
            value={
              <StatusBadge tone={isAdministrator(user) ? 'info' : 'neutral'}>
                {userRoleLabel(user.role)}
              </StatusBadge>
            }
          />
          <KeyValueItem
            label={t('global:users.detail.status')}
            value={
              <StatusBadge
                tone={
                  user.banned
                    ? 'destructive'
                    : user.isActive
                      ? 'positive'
                      : 'neutral'
                }
              >
                {user.banned
                  ? t('global:users.status.banned')
                  : user.isActive
                    ? t('global:users.status.active')
                    : t('global:users.status.inactive')}
              </StatusBadge>
            }
          />
          <KeyValueItem
            label={t('global:users.detail.emailVerified')}
            value={
              user.emailVerified
                ? t('global:shared.yes')
                : t('global:shared.no')
            }
          />
          <KeyValueItem
            label={t('global:users.detail.created')}
            value={new Date(user.createdAt).toLocaleString(locale)}
            numeric
          />
          <KeyValueItem
            label={t('global:users.detail.updated')}
            value={new Date(user.updatedAt).toLocaleString(locale)}
            numeric
          />
          {user.banReason ? (
            <KeyValueItem
              label={t('global:users.detail.banReason')}
              value={user.banReason}
              spanFull
            />
          ) : null}
        </KeyValueGrid>
      </SectionCard>
      <SectionCard title={t('global:users.detail.accountActions')}>
        <div className='flex flex-wrap gap-2'>
          <Button
            variant={deactivating ? 'destructive' : 'outline'}
            onClick={() => setStatusOpen(true)}
            disabled={deactivating && isAdministrator(user)}
            title={
              deactivating && isAdministrator(user)
                ? t('global:users.detail.adminDeactivateBlocked')
                : undefined
            }
          >
            {deactivating
              ? t('global:users.detail.deactivate')
              : t('global:users.detail.activate')}
          </Button>
          <Button variant='outline' onClick={() => setSheet('password')}>
            {t('global:users.detail.resetPassword')}
          </Button>
        </div>
      </SectionCard>
      <UserStatusDialog
        user={statusOpen ? user : null}
        onClose={() => setStatusOpen(false)}
      />
      <Sheet
        open={sheet === 'profile'}
        onOpenChange={(open) => {
          if (!open && profilePending) return
          if (!open) setSheet(null)
        }}
      >
        <SheetContent
          className='flex w-full flex-col sm:max-w-md'
          onEscapeKeyDown={(event) => {
            if (profilePending) event.preventDefault()
          }}
          onInteractOutside={(event) => {
            if (profilePending) event.preventDefault()
          }}
        >
          <SheetHeader>
            <SheetTitle>{t('global:users.detail.editProfileTitle')}</SheetTitle>
            <SheetDescription>
              {t('global:users.detail.editProfileDescription', {
                email: user.email,
              })}
            </SheetDescription>
          </SheetHeader>
          {sheet === 'profile' ? (
            <AccountProfileForm
              key={user.id}
              user={user}
              onSaved={() => setSheet(null)}
              onCancel={() => setSheet(null)}
              onPendingChange={setProfilePending}
            />
          ) : null}
        </SheetContent>
      </Sheet>
      <Sheet
        open={sheet === 'password'}
        onOpenChange={(open) => {
          if (!open) setSheet(null)
        }}
      >
        <SheetContent className='flex w-full flex-col sm:max-w-md'>
          <SheetHeader>
            <SheetTitle>
              {t('global:users.detail.resetPasswordTitle')}
            </SheetTitle>
            <SheetDescription>
              {t('global:users.detail.resetPasswordDescription', {
                email: user.email,
              })}
            </SheetDescription>
          </SheetHeader>
          {sheet === 'password' ? (
            <UserCredentialsForm
              key={user.id}
              target={user}
              onSaved={() => setSheet(null)}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  )
}
