import axios from 'axios'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
import { useOptionalBranch } from '@/lib/branch-boundary'
import { t } from '@/lib/i18n'
import {
  organizationLocation,
  useOrganizationResourceParams,
} from '@/lib/organization-navigation'
import { parseResourceUuid } from '@/lib/resource-uuid'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { BranchRequired } from '@/components/layout/branch-gate'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import {
  DetailLoadingSkeleton,
  KeyValueGrid,
  KeyValueItem,
  PageErrorState,
  PageHeader,
  SectionCard,
} from '@/components/layout/page-primitives'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { errorMessage, stockApi } from './api'
import { branchStockBalanceKey } from './cache'
import { ItemStockPanel } from './components/stock-panel'

export function StockShow() {
  const { itemId, organizationSlug } = useOrganizationResourceParams()
  const context = useOptionalBranch()
  const uuid = parseResourceUuid(itemId ?? '')
  const backLink = (
    <Link
      {...organizationLocation(
        organizationSlug,
        context?.branchUuid ?? null,
        '/stock'
      )}
      className='inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
    >
      <ArrowLeftIcon size={14} aria-hidden='true' />
      <span>{t('catalog:stock.show.back')}</span>
    </Link>
  )
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        {uuid === null ? (
          <>
            <PageHeader
              back={backLink}
              title={
                context
                  ? t('catalog:stock.show.title', {
                      branch: context.branch.name,
                    })
                  : t('catalog:stock.show.titlePlain')
              }
            />
            <PageErrorState message={t('catalog:stock.show.notFound')} />
          </>
        ) : context == null ? (
          <>
            <PageHeader
              back={backLink}
              title={t('catalog:stock.show.titlePlain')}
            />
            <BranchRequired
              description={t('catalog:stock.panel.noBranchDescription')}
            />
          </>
        ) : (
          <StockDetail
            key={`${context.branch.uuid}:${uuid}`}
            itemUuid={uuid}
            branch={context.branch}
            organizationSlug={organizationSlug}
            backLink={backLink}
          />
        )}
      </Main>
    </>
  )
}

function StockDetail({
  itemUuid,
  branch,
  organizationSlug,
  backLink,
}: {
  itemUuid: string
  branch: { uuid: string; name: string; active: boolean }
  organizationSlug: string
  backLink: React.ReactNode
}) {
  const balance = useQuery({
    queryKey: branchStockBalanceKey(branch.uuid, itemUuid),
    queryFn: () => stockApi.balance(itemUuid, branch.uuid),
    refetchOnWindowFocus: false,
  })
  const detailStatus =
    balance.error && axios.isAxiosError(balance.error)
      ? balance.error.response?.status
      : undefined
  const record = balance.data
  const subtitle = record
    ? [
        t('catalog:stock.show.idLine', { uuid: record.itemUuid }),
        record.ipn ? t('catalog:stock.show.ipn', { ipn: record.ipn }) : null,
        record.category ? record.category.pathstring : null,
      ]
        .filter((part) => part !== null)
        .join(' · ')
    : undefined
  return (
    <>
      <PageHeader
        back={backLink}
        title={
          record
            ? record.name
            : t('catalog:stock.show.title', { branch: branch.name })
        }
        badge={
          record ? (
            <StatusBadge tone={record.active ? 'positive' : 'neutral'}>
              {record.active
                ? t('catalog:common.active')
                : t('catalog:common.inactive')}
            </StatusBadge>
          ) : undefined
        }
        description={subtitle}
        actions={
          record ? (
            <Button asChild variant='outline'>
              <Link
                {...organizationLocation(
                  organizationSlug,
                  branch.uuid,
                  '/settings/items/$itemId',
                  { itemId: record.itemUuid }
                )}
              >
                {t('catalog:stock.show.openItem')}
              </Link>
            </Button>
          ) : undefined
        }
      />
      {balance.isPending && (
        <DetailLoadingSkeleton label={t('catalog:stock.show.loading')} />
      )}
      {balance.isError && detailStatus === 404 && (
        <PageErrorState message={t('catalog:stock.show.notFound')} />
      )}
      {balance.isError && detailStatus !== 404 && (
        <PageErrorState
          message={errorMessage(balance.error)}
          retryLabel={t('catalog:common.retry')}
          onRetry={() => void balance.refetch()}
        />
      )}
      {record && (
        <>
          <SectionCard>
            <KeyValueGrid columns={3}>
              <KeyValueItem
                label={t('catalog:stock.columns.category')}
                value={
                  record.category ? (
                    <Link
                      {...organizationLocation(
                        organizationSlug,
                        branch.uuid,
                        '/settings/item-categories/$categoryId',
                        { categoryId: record.category.uuid }
                      )}
                      className='text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                    >
                      {record.category.pathstring}
                    </Link>
                  ) : (
                    '—'
                  )
                }
              />
              <KeyValueItem
                label={t('catalog:stock.columns.unit')}
                value={
                  <>
                    {record.unit
                      ? `${record.unit.name} · ${record.unit.code}`
                      : record.units ||
                        t('catalog:stock.show.unresolvedLegacy')}
                    {record.unit && !record.unit.active
                      ? t('catalog:stock.show.inactiveSuffix')
                      : null}
                  </>
                }
              />
              <KeyValueItem
                label={t('catalog:stock.show.catalogStatus')}
                value={
                  <StatusBadge tone={record.active ? 'positive' : 'neutral'}>
                    {record.active
                      ? t('catalog:common.active')
                      : t('catalog:common.inactive')}
                  </StatusBadge>
                }
              />
            </KeyValueGrid>
          </SectionCard>
          <ItemStockPanel itemUuid={record.itemUuid} branch={branch} />
        </>
      )}
    </>
  )
}
