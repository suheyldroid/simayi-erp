import { useMemo, useState } from 'react'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { toast } from 'sonner'
import { useOptionalBranch, type BranchContext } from '@/lib/branch-boundary'
import {
  branchCacheScope,
  captureBranchScope,
  isBranchScopeCurrent,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { locale, t } from '@/lib/i18n'
import { invalidateBranchStockCaches } from '@/lib/item-stock-cache'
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
import { ProfileDropdown } from '@/components/profile-dropdown'
import { errorMessage, salesApi } from './api'
import { SaleForm } from './components/sale-create'
import type { SaleInput, SaleSummary } from './model'

/**
 * Company context lists every branch's sales; a branch path filters exactly
 * its own branch. Every row keeps its recorded branch attribution, so a
 * company row always opens the branch that owns the sale.
 */
export function SalesPage() {
  const branch = useOptionalBranch()
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-6'>
        <div>
          <h1 className='text-2xl font-bold'>
            {t('operations:sales.index.title')}
          </h1>
        </div>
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
      cell: ({ getValue }) => String(getValue() ?? ''),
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
      cell: ({ getValue }) => String(getValue() ?? ''),
    },
    {
      id: 'quantity',
      header: t('operations:sales.list.columns.quantity'),
      accessorFn: (sale) => sale.quantity,
      cell: ({ getValue }) => String(getValue() ?? ''),
    },
    {
      id: 'total',
      header: t('operations:sales.list.columns.total'),
      accessorFn: (sale) => sale.totalPrice ?? '',
      cell: ({ row }) =>
        row.original.totalPrice === null
          ? '—'
          : `${row.original.totalPrice} ${row.original.currencyCode ?? ''}`.trim(),
    },
    {
      id: 'ingredients',
      header: t('operations:sales.list.columns.ingredients'),
      accessorFn: (sale) => sale.ingredientCount,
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
      cell: ({ getValue }) => String(getValue() ?? '') || '—',
    },
    {
      id: 'recorded',
      header: t('operations:sales.list.columns.recorded'),
      accessorFn: (sale) => new Date(sale.createdAt).getTime(),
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
  const client = useQueryClient()
  const navigate = useNavigate()
  const branchUuid = branch?.branchUuid ?? null
  const companyMode = branchUuid === null
  const scopeKey = branchCacheScope(branchUuid)
  // A company page records into a branch chosen in the form; a branch page
  // records into its own route branch and stays disabled while it is inactive.
  const writable = branch === null || branch.branch.active
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const [createCapture, setCreateCapture] =
    useState<CapturedBranchScope | null>(null)
  const columns = useMemo(
    () => saleColumns(organizationSlug, companyMode),
    [organizationSlug, companyMode]
  )
  const sales = useQuery({
    queryKey: ['sales', scopeKey, 'list', page, pageSize, search, branchUuid],
    queryFn: () => salesApi.list(branchUuid, { page, search, pageSize }),
    placeholderData: keepPreviousData,
  })
  const creation = useMutation({
    mutationFn: (input: {
      body: SaleInput
      branchUuid: string
      captured: CapturedBranchScope
    }) => salesApi.record(input.branchUuid, input.body),
    onSuccess: async (sale, input) => {
      // A sale writes one destination branch, even when the opening page is the
      // company aggregate. Both that branch list and the company aggregate of
      // the captured organization go stale together; settlement never re-reads
      // the current selection.
      const destination: CapturedBranchScope = {
        organizationScope: input.captured.organizationScope,
        branchUuid: input.branchUuid,
        scope: `${input.captured.organizationScope}::${input.branchUuid}`,
      }
      const companyScope = `${input.captured.organizationScope}::company`
      await Promise.all([
        client.invalidateQueries({ queryKey: ['sales', destination.scope] }),
        client.invalidateQueries({ queryKey: ['sales', companyScope] }),
        invalidateBranchStockCaches(client, destination),
      ])
      if (!isBranchScopeCurrent(input.captured)) return
      setCreateCapture(null)
      toast.success(t('operations:sales.list.recorded'))
      // A company sale opens its company detail; a branch sale keeps the
      // branch that recorded it.
      await navigate(
        organizationLocation(
          organizationSlug,
          input.captured.branchUuid,
          '/sales/$saleId',
          { saleId: sale.uuid }
        )
      )
    },
    onError: (caught, input) => {
      if (!isBranchScopeCurrent(input.captured)) return
      toast.error(errorMessage(caught))
    },
  })
  const data = sales.data
  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-center justify-end gap-2'>
        <Button variant='outline' asChild>
          <Link
            {...organizationLocation(
              organizationSlug,
              branchUuid,
              '/sales/batches'
            )}
          >
            {t('operations:sales.list.batches')}
          </Link>
        </Button>
        <Button
          type='button'
          disabled={!writable}
          onClick={() => {
            creation.reset()
            setCreateCapture(captureBranchScope(branchUuid))
          }}
        >
          {t('operations:sales.list.record')}
        </Button>
      </div>
      {sales.isPending && (
        <p role='status'>{t('operations:sales.list.loading')}</p>
      )}
      {sales.isError && (
        <p role='alert'>
          {errorMessage(sales.error)}{' '}
          <Button variant='outline' onClick={() => void sales.refetch()}>
            {t('operations:common.retry')}
          </Button>
        </p>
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
      {createCapture !== null && (
        <SaleForm
          fixedBranch={
            branch === null
              ? null
              : {
                  uuid: branch.branchUuid,
                  name: branch.branch.name,
                  active: branch.branch.active,
                }
          }
          pending={creation.isPending}
          error={creation.error}
          onClose={() => {
            setCreateCapture(null)
            creation.reset()
          }}
          onTargetChange={() => creation.reset()}
          onSubmit={({ body, branchUuid: destination }) =>
            creation.mutate({
              body,
              branchUuid: destination,
              captured: createCapture,
            })
          }
        />
      )}
    </div>
  )
}
