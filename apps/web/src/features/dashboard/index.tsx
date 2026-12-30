import { useQuery } from '@tanstack/react-query'
import { isAdministrator, sessionQuery } from '@/lib/auth'
import { t } from '@/lib/i18n'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { Search } from '@/components/search'
import { useOrganizationMemberships } from '@/features/organization/membership-query'
import { DashboardBuilder } from './builder'
import { CriticalStockAlerts } from './components/critical-stock-alerts'
import { OrganizationCards } from './components/organization-cards'
import { SystemOverview } from './components/system-overview'
import { membershipSignature } from './queries'

export function Dashboard() {
  const session = useQuery(sessionQuery)
  const organizations = useOrganizationMemberships()
  const membershipKey = organizations.isSuccess
    ? membershipSignature(organizations.data)
    : organizations.isError
      ? 'unavailable'
      : 'pending'
  const membershipsResolved = !organizations.isPending

  return (
    <>
      <Header fixed>
        <Search />
        <div className='ms-auto flex items-center gap-4'>
          <ProfileDropdown />
        </div>
      </Header>
      <Main className='space-y-8'>
        <PageHeader
          title={t('dashboard:page.title')}
          description={t('dashboard:page.subtitle')}
        />
        {session.isPending ? (
          <p role='status' className='text-sm text-muted-foreground'>
            {t('dashboard:common.loadingAccount')}
          </p>
        ) : null}
        {session.isError ? (
          <PageErrorState
            message={t('dashboard:common.accountError')}
            retryLabel={t('dashboard:common.retry')}
            onRetry={() => void session.refetch()}
          />
        ) : null}
        {session.data ? (
          <>
            <DashboardBuilder
              key={session.data.user.id}
              scope={{
                kind: 'global',
                accountId: session.data.user.id,
                membershipSignature: membershipKey,
              }}
            />
            {isAdministrator(session.data.user) ? (
              <SystemOverview userId={session.data.user.id} />
            ) : (
              <>
                <CriticalStockAlerts
                  userId={session.data.user.id}
                  membershipKey={membershipKey}
                  membershipsResolved={membershipsResolved}
                />
                <OrganizationCards />
              </>
            )}
          </>
        ) : null}
      </Main>
    </>
  )
}
