import { useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { branchCacheScope } from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
import {
  organizationLocation,
  useOrganizationScope,
} from '@/lib/organization-navigation'
import { organizationCacheScope } from '@/lib/tenant'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { errorMessage, financeApi } from '../api'
import {
  currentBalanceLabel,
  ledgerKindLabel,
  type FinanceLedger,
} from '../model'

function ledgerColumns(
  organizationSlug: string,
  branchUuid: string | null
): SortableColumn<FinanceLedger>[] {
  return [
    {
      id: 'name',
      header: t('operations:finance.ledgers.columns.name'),
      accessorFn: (row) => row.name,
      cell: ({ getValue }) => (
        <span className='font-medium'>{String(getValue() ?? '')}</span>
      ),
    },
    {
      id: 'kind',
      header: t('operations:finance.ledgers.columns.kind'),
      accessorFn: (row) => ledgerKindLabel(row.kind),
      cell: ({ row }) => (
        <span className='text-muted-foreground'>
          {ledgerKindLabel(row.original.kind)}
        </span>
      ),
    },
    {
      id: 'balance',
      header: t('operations:finance.ledgers.columns.balance'),
      meta: { numeric: true },
      accessorFn: (row) => row.balance,
      cell: ({ row }) => (
        <span className='tabular-nums'>
          {row.original.kind === 'current'
            ? `${currentBalanceLabel(row.original.balance)} TRY`
            : `${row.original.balance} TRY`}
        </span>
      ),
    },
    {
      id: 'contact',
      header: t('operations:finance.ledgers.columns.contact'),
      accessorFn: (row) => row.contactName ?? '',
      cell: ({ getValue }) => String(getValue() ?? '') || '—',
    },
    {
      id: 'status',
      header: t('operations:finance.ledgers.columns.status'),
      accessorFn: (row) =>
        row.active ? t('catalog:common.active') : t('catalog:common.inactive'),
      cell: ({ row }) => (
        <StatusBadge tone={row.original.active ? 'positive' : 'neutral'}>
          {row.original.active
            ? t('catalog:common.active')
            : t('catalog:common.inactive')}
        </StatusBadge>
      ),
    },
    {
      id: 'actions',
      header: t('operations:finance.ledgers.columns.actions'),
      enableSorting: false,
      cell: ({ row }) => (
        <Button asChild size='icon' variant='ghost'>
          <Link
            {...organizationLocation(
              organizationSlug,
              branchUuid,
              '/finance/ledgers/$ledgerId',
              { ledgerId: row.original.uuid }
            )}
            aria-label={t('operations:finance.ledgers.detailsLabel', {
              name: row.original.name,
            })}
            title={t('operations:finance.ledgers.details')}
          >
            <ArrowRightIcon size={16} aria-hidden='true' />
          </Link>
        </Button>
      ),
    },
  ]
}

export function FinanceLedgersPage() {
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <PageHeader
          title={t('operations:finance.ledgers.title')}
          description={t('operations:finance.ledgers.description')}
        />
        <LedgerDirectory />
      </Main>
    </>
  )
}

function LedgerDirectory() {
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const scope = organizationCacheScope()
  const branchScope = branchCacheScope(branchUuid)
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const columns = useMemo(
    () => ledgerColumns(organizationSlug, branchUuid),
    [organizationSlug, branchUuid]
  )
  const ledgers = useQuery({
    queryKey: [
      'finance',
      scope,
      'ledgers',
      'list',
      branchScope,
      branchUuid,
      page,
      pageSize,
      search,
    ],
    queryFn: () => financeApi.ledgers({ page, search, pageSize, branchUuid }),
    placeholderData: keepPreviousData,
  })
  const data = ledgers.data

  return (
    <div className='space-y-5'>
      {ledgers.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('operations:finance.ledgers.loading')}
        </p>
      )}
      {ledgers.isError && (
        <PageErrorState
          message={errorMessage(ledgers.error)}
          retryLabel={t('operations:common.retry')}
          onRetry={() => void ledgers.refetch()}
        />
      )}
      <SortableDataTable
        data={data?.items ?? []}
        columns={columns}
        getRowId={(row) => row.uuid}
        caption={t('operations:finance.ledgers.caption')}
        emptyMessage={
          search
            ? t('operations:finance.ledgers.emptySearch')
            : t('operations:finance.ledgers.empty')
        }
        search={{
          label: t('operations:finance.ledgers.searchLabel'),
          placeholder: t('operations:finance.ledgers.searchPlaceholder'),
          value: search,
          onChange: (value) => {
            setSearch(value)
            setPage(0)
          },
        }}
        pagination={{
          pageIndex: page,
          pageSize,
          total: data?.total ?? 0,
          loading: ledgers.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
    </div>
  )
}
