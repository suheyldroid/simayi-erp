import { useMemo, useState } from 'react'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { toast } from 'sonner'
import {
  captureBranchScope,
  isBranchScopeCurrent,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
import {
  organizationLocation,
  useOrganizationScope,
} from '@/lib/organization-navigation'
import { organizationCacheScope } from '@/lib/tenant'
import { Button } from '@/components/ui/button'
import { StatusBadge, type StatusTone } from '@/components/ui/status-badge'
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
  invalidateFinanceEntryCaches,
  invalidateFinancialProjections,
} from '../cache'
import { ManualTransactionForm } from '../components/manual-transaction-form'
import {
  transactionKindLabel,
  transactionStatusLabel,
  type FinanceTransaction,
  type ManualTransactionInput,
} from '../model'

function transactionTone(row: FinanceTransaction): StatusTone {
  if (row.status === 'posted') return 'positive'
  if (row.status === 'draft') return 'warning'
  return 'neutral'
}

function transactionColumns(
  organizationSlug: string,
  branchUuid: string | null
): SortableColumn<FinanceTransaction>[] {
  return [
    {
      id: 'date',
      header: t('operations:finance.transactions.columns.date'),
      accessorFn: (row) => row.occurredAt,
      cell: ({ getValue }) => (
        <span className='tabular-nums'>{String(getValue() ?? '')}</span>
      ),
    },
    {
      id: 'type',
      header: t('operations:finance.transactions.columns.type'),
      accessorFn: (row) => transactionKindLabel(row.kind),
      cell: ({ row }) => (
        <span className='font-medium'>
          {transactionKindLabel(row.original.kind)}
        </span>
      ),
    },
    {
      id: 'amount',
      header: t('operations:finance.transactions.columns.amount'),
      meta: { numeric: true },
      accessorFn: (row) => row.amount,
      cell: ({ row }) => (
        <span className='font-medium tabular-nums'>
          {row.original.amount} TRY
        </span>
      ),
    },
    {
      id: 'debit',
      header: t('operations:finance.transactions.columns.debit'),
      accessorFn: (row) => row.debitLedgerName,
      cell: ({ getValue }) => String(getValue() ?? ''),
    },
    {
      id: 'credit',
      header: t('operations:finance.transactions.columns.credit'),
      accessorFn: (row) => row.creditLedgerName,
      cell: ({ getValue }) => String(getValue() ?? ''),
    },
    {
      id: 'status',
      header: t('operations:finance.transactions.columns.status'),
      accessorFn: (row) => transactionStatusLabel(row),
      cell: ({ row }) => (
        <StatusBadge tone={transactionTone(row.original)}>
          {transactionStatusLabel(row.original)}
        </StatusBadge>
      ),
    },
    {
      id: 'actions',
      header: t('operations:finance.transactions.columns.actions'),
      enableSorting: false,
      cell: ({ row }) => (
        <Button asChild size='icon' variant='ghost'>
          <Link
            {...organizationLocation(
              organizationSlug,
              branchUuid,
              '/finance/transactions/$transactionId',
              { transactionId: row.original.uuid }
            )}
            aria-label={t('operations:finance.transactions.detailsLabel', {
              uuid: row.original.uuid,
            })}
            title={t('operations:finance.transactions.details')}
          >
            <ArrowRightIcon size={16} aria-hidden='true' />
          </Link>
        </Button>
      ),
    },
  ]
}

export function FinanceTransactionsPage() {
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <TransactionDirectory />
      </Main>
    </>
  )
}

function TransactionDirectory() {
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const client = useQueryClient()
  const scope = organizationCacheScope()
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const columns = useMemo(
    () => transactionColumns(organizationSlug, branchUuid),
    [organizationSlug, branchUuid]
  )
  const transactions = useQuery({
    queryKey: [
      'finance',
      scope,
      'transactions',
      'list',
      page,
      pageSize,
      search,
    ],
    queryFn: () => financeApi.transactions({ page, search, pageSize }),
    placeholderData: keepPreviousData,
  })
  const create = useMutation({
    mutationFn: (input: {
      body: ManualTransactionInput
      captured: CapturedBranchScope
    }) => financeApi.createTransaction(input.body, input.captured.branchUuid),
    onSuccess: async (_created, { captured }) => {
      await Promise.all([
        invalidateFinanceEntryCaches(client, captured),
        client.invalidateQueries({
          queryKey: ['supplier-ledger', captured.organizationScope],
        }),
        invalidateFinancialProjections(client, captured, 'personnel'),
      ])
      if (!isBranchScopeCurrent(captured)) return
      setCreating(false)
      toast.success(t('operations:finance.transactions.created'))
    },
    onError: (caught, { captured }) => {
      if (isBranchScopeCurrent(captured)) toast.error(errorMessage(caught))
    },
  })
  const data = transactions.data

  return (
    <div className='space-y-6'>
      <PageHeader
        title={t('operations:finance.transactions.title')}
        description={t('operations:finance.transactions.description')}
        actions={
          <Button
            type='button'
            onClick={() => {
              create.reset()
              setCreating(true)
            }}
          >
            {t('operations:finance.transactions.create')}
          </Button>
        }
      />
      {transactions.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('operations:finance.transactions.loading')}
        </p>
      )}
      {transactions.isError && (
        <PageErrorState
          message={errorMessage(transactions.error)}
          retryLabel={t('operations:common.retry')}
          onRetry={() => void transactions.refetch()}
        />
      )}
      <SortableDataTable
        data={data?.items ?? []}
        columns={columns}
        getRowId={(row) => row.uuid}
        caption={t('operations:finance.transactions.caption')}
        emptyMessage={
          search
            ? t('operations:finance.transactions.emptySearch')
            : t('operations:finance.transactions.empty')
        }
        search={{
          label: t('operations:finance.transactions.searchLabel'),
          placeholder: t('operations:finance.transactions.searchPlaceholder'),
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
          loading: transactions.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
      {creating && (
        <ManualTransactionForm
          pending={create.isPending}
          error={create.error}
          onClose={() => {
            if (!create.isPending) setCreating(false)
          }}
          onSubmit={(body) =>
            create.mutate({ body, captured: captureBranchScope(branchUuid) })
          }
        />
      )}
    </div>
  )
}
