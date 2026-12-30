import { type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { organizationSessionQuery } from '@/lib/auth'
import { t } from '@/lib/i18n'
import { useOrganizationBoundary } from '@/lib/organization-boundary'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { organizationApi } from './api'
import { splitMemberRoles } from './model'
import {
  DeleteOrganizationButton,
  EditOrganizationSheet,
} from './organization-forms'
import {
  OrganizationSettingsAccessContext,
  type OrganizationSettingsAccess,
} from './settings-access'

/**
 * Shared organization settings gate and header. Details, Members and Teams are
 * sibling routes under the same verified slug boundary, so they must all prove
 * the identical organization before any action or content renders.
 */
export function OrganizationSettingsPage({
  children,
}: {
  children?: ReactNode
}) {
  const { organizationId, organization } = useOrganizationBoundary()
  const session = useQuery(organizationSessionQuery)
  const sessionData = session.isSuccess ? session.data : null
  // The live session must still prove this exact organization before any
  // editor can render: a retained cache entry never authorizes a mutation.
  const sessionVerified =
    sessionData !== null &&
    sessionData.session.activeOrganizationId === organizationId
  const membership = useQuery({
    queryKey: ['organization', organizationId, 'active-member'],
    queryFn: () => organizationApi.activeMember(),
  })
  // A failed refetch keeps the last `membership.data`, so gate editors on
  // success state, never on cached presence. The active-member response is
  // session-dependent: it must prove this exact organization and account
  // before any role, action or content derives from it.
  const sessionUserId = sessionData?.user.id ?? null
  const membershipVerified =
    sessionVerified &&
    membership.isSuccess &&
    membership.data.organizationId === organizationId &&
    membership.data.userId === sessionUserId
  const membershipMismatch =
    sessionVerified && membership.isSuccess && !membershipVerified
  const actorRoles = membershipVerified
    ? splitMemberRoles(membership.data.role)
    : []
  // Native owner/admin membership capabilities. The server keeps enforcing the
  // fine-grained native rules, including ownership transfer and last-owner.
  const canManage =
    membershipVerified &&
    actorRoles.some((role) => role === 'owner' || role === 'admin')
  const isOwner = membershipVerified && actorRoles.includes('owner')
  const access: OrganizationSettingsAccess | null =
    membershipVerified && sessionData
      ? {
          organizationId,
          organization,
          actorRoles,
          canManage,
          isOwner,
          activeTeamId: sessionData.session.activeTeamId ?? null,
          currentUserId: sessionData.user.id,
        }
      : null

  return (
    <section className='space-y-8'>
      <PageHeader
        as='h2'
        title={organization.name}
        description={
          <>
            {t('global:organizationGate.idPrefix')}{' '}
            <span className='font-mono text-xs break-all'>
              {organization.id}
            </span>
          </>
        }
        actions={
          access ? (
            <>
              <EditOrganizationSheet
                key={organization.id}
                organization={organization}
                canUpdate={canManage}
              />
              <DeleteOrganizationButton
                key={`${organization.id}:delete`}
                organization={organization}
                canDelete={isOwner}
              />
            </>
          ) : undefined
        }
      />
      {session.isPending ? (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('global:organizationGate.loadingMembership')}
        </p>
      ) : null}
      {session.isError ? (
        <PageErrorState
          message={t('global:organizationGate.sessionLoadFailed')}
          retryLabel={t('global:shared.retry')}
          onRetry={() => void session.refetch()}
        />
      ) : null}
      {membership.isPending ? (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('global:organizationGate.loadingMembership')}
        </p>
      ) : null}
      {membership.isError ? (
        <PageErrorState
          message={t('global:organizationGate.membershipLoadFailed')}
          retryLabel={t('global:shared.retry')}
          onRetry={() => void membership.refetch()}
        />
      ) : null}
      {membershipMismatch ? (
        <PageErrorState
          message={t('global:organizationGate.mismatch')}
          retryLabel={t('global:organizationGate.reload')}
          onRetry={() => window.location.reload()}
        />
      ) : null}
      {access ? (
        <OrganizationSettingsAccessContext.Provider value={access}>
          {children}
        </OrganizationSettingsAccessContext.Provider>
      ) : null}
    </section>
  )
}
