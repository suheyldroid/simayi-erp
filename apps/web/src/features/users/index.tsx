import { useQuery } from '@tanstack/react-query'
import { isAdministrator, sessionQuery } from '@/lib/auth'
import { t } from '@/lib/i18n'
import {
  PageEmptyState,
  PageErrorState,
  PageHeader,
} from '@/components/layout/page-primitives'
import { UserDirectory } from './components/user-directory'

/**
 * Platform account list. Rendered inside the shared settings frame, which owns
 * the page header, the categorized navigation and the nested administrator
 * gate.
 */
export function Users() {
  const session = useQuery(sessionQuery)
  const platformAdmin = session.isSuccess && isAdministrator(session.data?.user)
  const adminId = session.data?.user.id
  if (platformAdmin && adminId) {
    // Remount on an identity boundary so pending directory and sheet
    // state can never carry over to another administrator.
    return <UserDirectory key={adminId} />
  }
  return (
    <section className='space-y-6'>
      <PageHeader
        as='h2'
        title={t('global:users.directory.title')}
        description={t('global:users.directory.description')}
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
        <PageEmptyState title={t('global:users.directory.adminOnly')} />
      ) : null}
    </section>
  )
}
