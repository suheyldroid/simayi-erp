import { useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { useOptionalBranch, type BranchContext } from '@/lib/branch-boundary'
import { branchCacheScope } from '@/lib/branch-scope'
import { locale, t } from '@/lib/i18n'
import { useOrganizationSlug } from '@/lib/organization-boundary'
import { organizationLocation } from '@/lib/organization-navigation'
import { Button } from '@/components/ui/button'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { BranchInactiveNotice } from '@/components/layout/branch-gate'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { errorMessage, salesApi } from './api'
import type { SaleSummary } from './model'

/**
 * Company context lists every branch's sales; a branch path filters exactly
 * its own branch. Every row keeps its recorded branch attribution, so a
 * company row always opens the branch that owns the sale.
 */
export function SalesPage() {
  const branch = useOptionalBranch()
  const organizationSlug = useOrganizationSlug()
  const branchUuid = branch?.branchUuid ?? null
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <PageHeader
          title={t('operations:sales.index.title')}
          description={t('operations:sales.index.importNote')}
          actions={
            <Button asChild>
              <Link
                {...organizationLocation(
                  organizationSlug,
                  branchUuid,
                  '/sales/batches'
                )}
              >
                {t('operations:sales.list.import')}
              </Link>
            </Button>
          }
        />
        {branch !== null && !branch.branch.active && (
          <BranchInactiveNotice branchName={branch.branch.name} />
        )}
        <SalesDirectory branch={branch} />
      </Main>
    </>
  )
}

function saleColumns(
  organizationSlug: string,
  companyMode: boolean
): SortableColumn<SaleSummary>[] {
  return [
    {
      id: 'reference',
      header: t('operations:sales.list.columns.reference'),
      accessorFn: (sale) => sale.reference || sale.referenceInt,
      cell: ({ getValue }) => (
        <span className='font-medium text-foreground'>
          {String(getValue() ?? '')}
        </span>
      ),
    },
    ...(companyMode
      ? [
          {
            id: 'branch',
            header: t('operations:sales.list.columns.branch'),
            accessorFn: (sale: SaleSummary) => sale.branch.name,
            cell: ({ row }: { row: { original: SaleSummary } }) =>
              row.original.branch.name,
          } satisfies SortableColumn<SaleSummary>,
        ]
      : []),
    {
      id: 'recipe',
      header: t('operations:sales.list.columns.recipe'),
      accessorFn: (sale) => sale.recipeName,
      cell: ({ getValue }) => String(getValue() ?? '') || '—',
    },
    {
      id: 'version',
      header: t('operations:sales.list.columns.version'),
      accessorFn: (sale) => sale.recipeVersion,
      meta: { numeric: true },
      cell: ({ getValue }) => String(getValue() ?? ''),
    },
    {
      id: 'quantity',
      header: t('operations:sales.list.columns.quantity'),
      accessorFn: (sale) => sale.quantity,
      meta: { numeric: true },
      cell: ({ getValue }) => String(getValue() ?? ''),
    },
    {
      id: 'total',
      header: t('operations:sales.list.columns.total'),
      accessorFn: (sale) => sale.totalPrice ?? '',
      meta: { numeric: true },
      cell: ({ row }) => (
        <span className='font-medium text-foreground'>
          {row.original.totalPrice === null
            ? '—'
            : `${row.original.totalPrice} TRY`}
        </span>
      ),
    },
    {
      id: 'ingredients',
      header: t('operations:sales.list.columns.ingredients'),
      accessorFn: (sale) => sale.ingredientCount,
      meta: { numeric: true },
      cell: ({ getValue }) => String(getValue() ?? ''),
    },
    {
      id: 'channel',
      header: t('operations:sales.list.columns.channel'),
      accessorFn: (sale) => sale.channelName ?? '',
      cell: ({ getValue }) => String(getValue() ?? '') || '—',
    },
    {
      id: 'businessDate',
      header: t('operations:sales.list.columns.businessDate'),
      accessorFn: (sale) => sale.businessDate ?? '',
      meta: { numeric: true },
      cell: ({ getValue }) => String(getValue() ?? '') || '—',
    },
    {
      id: 'recorded',
      header: t('operations:sales.list.columns.recorded'),
      accessorFn: (sale) => new Date(sale.createdAt).getTime(),
      meta: { numeric: true },
      cell: ({ row }) =>
        new Date(row.original.createdAt).toLocaleString(locale),
    },
    {
      id: 'staff',
      header: t('operations:sales.list.columns.staff'),
      accessorFn: (sale) => sale.createdByName,
      cell: ({ getValue }) => String(getValue() ?? ''),
    },
    {
      id: 'actions',
      header: t('operations:sales.list.columns.actions'),
      enableSorting: false,
      cell: ({ row }) => {
        const sale = row.original
        const label = sale.reference || sale.referenceInt || sale.uuid
        return (
          <Button asChild size='icon' variant='ghost'>
            <Link
              {...organizationLocation(
                organizationSlug,
                sale.branch.uuid,
                '/sales/$saleId',
                { saleId: sale.uuid }
              )}
              aria-label={t('operations:sales.list.detailsLabel', { label })}
              title={t('operations:sales.list.details')}
            >
              <ArrowRightIcon size={16} aria-hidden='true' />
            </Link>
          </Button>
        )
      },
    },
  ]
}

function SalesDirectory({ branch }: { branch: BranchContext | null }) {
  const organizationSlug = useOrganizationSlug()
  const branchUuid = branch?.branchUuid ?? null
  const companyMode = branchUuid === null
  const scopeKey = branchCacheScope(branchUuid)
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const columns = useMemo(
    () => saleColumns(organizationSlug, companyMode),
    [organizationSlug, companyMode]
  )
  const sales = useQuery({
    queryKey: ['sales', scopeKey, 'list', page, pageSize, search, branchUuid],
    queryFn: () => salesApi.list(branchUuid, { page, search, pageSize }),
    placeholderData: keepPreviousData,
  })
  const data = sales.data
  return (
    <div className='space-y-4'>
      {sales.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('operations:sales.list.loading')}
        </p>
      )}
      {sales.isError && (
        <PageErrorState
          message={errorMessage(sales.error)}
          retryLabel={t('operations:common.retry')}
          onRetry={() => void sales.refetch()}
        />
      )}
      <SortableDataTable
        data={data?.items ?? []}
        columns={columns}
        getRowId={(sale) => sale.uuid}
        caption={
          companyMode
            ? t('operations:sales.list.captionCompany')
            : t('operations:sales.list.caption', {
                branch: branch?.branch.name ?? '',
              })
        }
        emptyMessage={
          search
            ? t('operations:sales.list.empty')
            : companyMode
              ? t('operations:sales.list.emptyCompany')
              : t('operations:sales.list.empty')
        }
        search={{
          label: t('operations:sales.list.searchLabel'),
          placeholder: t('operations:sales.list.searchPlaceholder'),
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
          loading: sales.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
    </div>
  )
}
