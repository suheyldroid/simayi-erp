import { useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { useOptionalBranch } from '@/lib/branch-boundary'
import { t } from '@/lib/i18n'
import {
  organizationLocation,
  useOrganizationScope,
} from '@/lib/organization-navigation'
import { Button } from '@/components/ui/button'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { FlagInput } from '@/components/flag-input'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { errorMessage, stockApi } from './api'
import { branchStockListKey } from './cache'
import { StockAddDialog } from './components/stock-add-dialog'
import type { BranchStockContext } from './components/stock-panel'
import type { StockBalance } from './model'

const PAGE_SIZE = 20

export function StockPage() {
  const { organizationSlug } = useOrganizationScope()
  const context = useOptionalBranch()
  const branch = context?.branch ?? null
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-6'>
        <h1 className='text-2xl font-bold'>{t('catalog:stock.title')}</h1>
        <StockDirectory
          key={`${organizationSlug}:${branch?.uuid ?? 'company'}`}
          branch={branch}
        />
      </Main>
    </>
  )
}

function StockDirectory({ branch }: { branch: BranchStockContext | null }) {
  const { organizationSlug } = useOrganizationScope()
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [search, setSearch] = useState('')
  const [lowOnly, setLowOnly] = useState(false)
  const [adding, setAdding] = useState(false)
  const branchUuid = branch?.uuid ?? null
  const balances = useQuery({
    queryKey: [
      ...branchStockListKey(branchUuid),
      page,
      pageSize,
      search,
      lowOnly,
    ],
    queryFn: () =>
      stockApi.balances({
        branchUuid,
        page,
        search,
        low: lowOnly,
        limit: pageSize,
      }),
    placeholderData: keepPreviousData,
  })
  // A company list shows one position per item and same-company branch, so an
  // item can appear more than once: the branch column and the row identity
  // keep each physical location distinguishable and stable.
  const columns = useMemo<SortableColumn<StockBalance>[]>(() => {
    const columns: SortableColumn<StockBalance>[] = [
      {
        id: 'name',
        header: t('catalog:stock.columns.name'),
        accessorFn: (balance) => balance.name,
        cell: ({ getValue }) => String(getValue() ?? ''),
      },
      {
        id: 'ipn',
        header: t('catalog:stock.columns.ipn'),
        accessorFn: (balance) => balance.ipn ?? '',
        cell: ({ getValue }) => String(getValue() ?? ''),
      },
      {
        id: 'unit',
        header: t('catalog:stock.columns.unit'),
        accessorFn: (balance) => balance.unit?.code ?? balance.units,
        cell: ({ row }) =>
          row.original.unit?.code ||
          row.original.units ||
          t('catalog:stock.noUnit'),
      },
      {
        id: 'category',
        header: t('catalog:stock.columns.category'),
        accessorFn: (balance) => balance.category?.pathstring ?? '',
        cell: ({ getValue }) => String(getValue() ?? '') || '—',
      },
    ]
    if (branch === null) {
      columns.push({
        id: 'branch',
        header: t('catalog:stock.columns.branch'),
        accessorFn: (balance) => balance.branch.name,
        cell: ({ row }) =>
          `${row.original.branch.name}${
            row.original.branch.active
              ? ''
              : t('catalog:stock.panel.inactiveBranchSuffix')
          }`,
      })
    }
    columns.push(
      {
        id: 'stock',
        header: t('catalog:stock.columns.stock'),
        accessorFn: (balance) => balance.stock,
        enableSorting: false,
        cell: ({ row }) => (
          <span className={row.original.belowMinimum ? 'text-destructive' : ''}>
            {row.original.stock}
          </span>
        ),
      },
      {
        id: 'minimum',
        header: t('catalog:stock.columns.minimum'),
        accessorFn: (balance) => balance.minimumStock,
        enableSorting: false,
        cell: ({ getValue }) => String(getValue() ?? ''),
      },
      {
        id: 'status',
        header: t('catalog:stock.columns.status'),
        accessorFn: (balance) =>
          balance.active
            ? t('catalog:common.active')
            : t('catalog:common.inactive'),
        cell: ({ getValue }) => String(getValue() ?? ''),
      },
      {
        id: 'actions',
        header: t('catalog:common.actions'),
        enableSorting: false,
        cell: ({ row }) => (
          <Button asChild size='icon' variant='ghost'>
            <Link
              {...organizationLocation(
                organizationSlug,
                row.original.branchUuid,
                '/stock/$itemId',
                { itemId: row.original.itemUuid }
              )}
              aria-label={
                branch === null
                  ? t('catalog:stock.viewStockAtBranch', {
                      name: row.original.name,
                      branch: row.original.branch.name,
                    })
                  : t('catalog:stock.viewStock', {
                      name: row.original.name,
                    })
              }
              title={t('catalog:common.details')}
            >
              <ArrowRightIcon size={16} aria-hidden='true' />
            </Link>
          </Button>
        ),
      }
    )
    return columns
  }, [branch, organizationSlug])
  return (
    <div className='space-y-4'>
      <div className='flex justify-end'>
        <Button
          type='button'
          disabled={branch != null && !branch.active}
          onClick={() => setAdding(true)}
        >
          {t('catalog:stock.addStock')}
        </Button>
      </div>
      {branch && !branch.active && (
        <p role='alert' className='text-sm text-destructive'>
          {t('catalog:stock.inactiveNotice', { name: branch.name })}
        </p>
      )}
      {balances.isPending && <p role='status'>{t('catalog:stock.loading')}</p>}
      {balances.isError && (
        <p role='alert'>
          {errorMessage(balances.error)}{' '}
          <Button variant='outline' onClick={() => void balances.refetch()}>
            {t('catalog:common.retry')}
          </Button>
        </p>
      )}
      <SortableDataTable
        data={balances.data?.items ?? []}
        columns={columns}
        getRowId={(balance) => `${balance.itemUuid}:${balance.branchUuid}`}
        caption={
          branch
            ? t('catalog:stock.caption', { name: branch.name })
            : t('catalog:stock.captionCompany')
        }
        emptyMessage={
          branch ? t('catalog:stock.empty') : t('catalog:stock.emptyCompany')
        }
        search={{
          label: t('catalog:stock.searchLabel'),
          placeholder: t('catalog:stock.searchPlaceholder'),
          value: search,
          onChange: (value) => {
            setSearch(value)
            setPage(0)
          },
        }}
        filter={{
          active: lowOnly,
          onReset: () => {
            setLowOnly(false)
            setPage(0)
          },
          children: (
            <FlagInput
              name='lowOnly'
              label={t('catalog:stock.lowOnly')}
              checked={lowOnly}
              onChange={(value) => {
                setLowOnly(value)
                setPage(0)
              }}
            />
          ),
        }}
        pagination={{
          pageIndex: page,
          pageSize,
          total: balances.data?.total ?? 0,
          loading: balances.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
      {adding && (branch === null || branch.active) && (
        <StockAddDialog branch={branch} onClose={() => setAdding(false)} />
      )}
    </div>
  )
}
