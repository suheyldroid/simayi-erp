import { useQuery } from '@tanstack/react-query'
import { organizationSessionQuery } from '@/lib/auth'
import { useOptionalBranch } from '@/lib/branch-boundary'
import { t } from '@/lib/i18n'
import { useOrganizationBoundary } from '@/lib/organization-boundary'
import { StatusBadge } from '@/components/ui/status-badge'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { DashboardBuilder } from '@/features/dashboard/builder'
import { errorMessage } from '@/features/dashboard/builder/api'
import { ImportButton } from '@/features/imports/entry-button'

/**
 * Organization workspace overview. The page hosts the account's personal
 * dashboard for this company: the boundary has already verified the slug
 * membership, the active organization and any selected branch. The saved
 * layout belongs to the account and company, while the business data follows
 * the selected branch, or the company-wide rollup when no branch is selected.
 */
export function OrganizationDashboard() {
  const { organization, organizationId, organizationSlug } =
    useOrganizationBoundary()
  const branch = useOptionalBranch()
  const session = useQuery(organizationSessionQuery)
  const scopeLabel = branch
    ? t('dashboard:overview.branchOnly', {
        branch: branch.branch.name,
      })
    : t('dashboard:overview.companyWide')

  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main id='content' className='space-y-8'>
        <PageHeader
          title={t('dashboard:overview.title')}
          badge={
            <StatusBadge tone={branch ? 'info' : 'neutral'}>
              {scopeLabel}
            </StatusBadge>
          }
          description={
            <>
              {t('dashboard:overview.subtitle', {
                organization: organization.name || organizationSlug,
              })}{' '}
              {t('dashboard:overview.hint')}
            </>
          }
          actions={<ImportButton />}
        />
        {session.isPending ? (
          <p role='status' className='text-sm text-muted-foreground'>
            {t('dashboard:common.loadingAccount')}
          </p>
        ) : null}
        {session.isError ? (
          <PageErrorState
            message={`${t('dashboard:common.accountError')} ${errorMessage(session.error)}`}
            retryLabel={t('dashboard:common.retry')}
            onRetry={() => void session.refetch()}
          />
        ) : null}
        {session.data ? (
          <DashboardBuilder
            key={`${organizationId}:${session.data.user.id}`}
            scope={{
              kind: 'organization',
              accountId: session.data.user.id,
              organizationId,
              organizationSlug,
              branchUuid: branch?.branchUuid ?? null,
              branchName: branch?.branch.name ?? null,
            }}
          />
        ) : null}
      </Main>
    </>
  )
}
