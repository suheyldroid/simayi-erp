import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { t } from '@/lib/i18n'
import { organizationLocation } from '@/lib/organization-navigation'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  PageErrorState,
  SectionCard,
} from '@/components/layout/page-primitives'
import { errorMessage } from '../api'
import { formatCount } from '../format'
import { personalDashboardQueryOptions } from '../queries'

/**
 * Bounded low-stock alert list across current native memberships. Business
 * counts are intentionally absent: the customizable dashboard owns the KPI
 * cards, while this section keeps the detailed critical-stock capability.
 */
export function CriticalStockAlerts({
  userId,
  membershipKey,
  membershipsResolved,
}: {
  userId: string
  membershipKey: string
  membershipsResolved: boolean
}) {
  const dashboard = useQuery(
    personalDashboardQueryOptions(userId, membershipKey, membershipsResolved)
  )
  const alerts = dashboard.data?.alerts

  return (
    <SectionCard
      title={t('dashboard:criticalStock.heading')}
      description={t('dashboard:criticalStock.description')}
      actions={
        alerts ? (
          <StatusBadge tone={alerts.total > 0 ? 'destructive' : 'positive'}>
            {t('dashboard:criticalStock.count', {
              total: formatCount(alerts.total),
            })}
          </StatusBadge>
        ) : undefined
      }
    >
      {dashboard.isPending ? (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('dashboard:criticalStock.loading')}
        </p>
      ) : null}
      {dashboard.isError ? (
        <PageErrorState
          message={`${t('dashboard:criticalStock.error')} ${errorMessage(dashboard.error)}`}
          retryLabel={t('dashboard:common.retry')}
          onRetry={() => void dashboard.refetch()}
        />
      ) : null}
      {alerts ? (
        alerts.total === 0 ? (
          <p className='text-sm text-muted-foreground'>
            {t('dashboard:criticalStock.empty')}
          </p>
        ) : (
          <>
            {alerts.items.length > 0 ? (
              <ul className='divide-y divide-border-subtle'>
                {alerts.items.map((item) => (
                  <li
                    key={`${item.branchUuid}:${item.uuid}`}
                    className='flex flex-wrap items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0'
                  >
                    <div className='min-w-0 space-y-1'>
                      <p className='font-medium break-words text-foreground'>
                        {item.name}
                        {item.ipn ? (
                          <span className='ms-2 text-xs font-normal text-muted-foreground'>
                            {t('dashboard:criticalStock.ipn', {
                              ipn: item.ipn,
                            })}
                          </span>
                        ) : null}
                      </p>
                      <p className='text-sm break-words text-muted-foreground'>
                        {t('dashboard:criticalStock.location', {
                          organization: item.organizationName,
                          slug: item.organizationSlug,
                          branch: item.branchName,
                        })}
                      </p>
                      <p className='text-sm text-muted-foreground'>
                        {t('dashboard:criticalStock.stockLabel')}{' '}
                        <span className='font-medium text-destructive tabular-nums'>
                          {item.stock}
                        </span>{' '}
                        / {t('dashboard:criticalStock.minimumLabel')}{' '}
                        <span className='font-medium text-foreground tabular-nums'>
                          {item.minimumStock}
                        </span>
                        {item.units
                          ? ` ${item.units}`
                          : t('dashboard:criticalStock.unitUnresolved')}
                      </p>
                    </div>
                    <Button asChild size='icon' variant='ghost'>
                      <Link
                        {...organizationLocation(
                          item.organizationSlug,
                          item.branchUuid,
                          '/stock/$itemId',
                          { itemId: item.uuid }
                        )}
                        aria-label={t('dashboard:criticalStock.detailsAria', {
                          item: item.name,
                          organization: item.organizationName,
                          branch: item.branchName,
                        })}
                        title={t('dashboard:criticalStock.details')}
                      >
                        <ArrowRightIcon size={16} aria-hidden='true' />
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            {alerts.items.length < alerts.total ? (
              <p className='border-t border-border-subtle pt-3 text-xs text-muted-foreground'>
                {t('dashboard:criticalStock.showing', {
                  shown: formatCount(alerts.items.length),
                  total: formatCount(alerts.total),
                })}
              </p>
            ) : null}
          </>
        )
      ) : null}
    </SectionCard>
  )
}
