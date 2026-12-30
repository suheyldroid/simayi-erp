import { useMemo, useState } from 'react'
import axios from 'axios'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { branchCacheScope } from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
import {
  organizationLocation,
  useOrganizationResourceParams,
  useOrganizationScope,
} from '@/lib/organization-navigation'
import { parseResourceUuid } from '@/lib/resource-uuid'
import { organizationCacheScope } from '@/lib/tenant'
import { Button } from '@/components/ui/button'
import { StatusBadge, type StatusTone } from '@/components/ui/status-badge'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import {
  DetailLoadingSkeleton,
  MetricStrip,
  MetricTile,
  PageErrorState,
  PageHeader,
  SectionCard,
} from '@/components/layout/page-primitives'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { errorMessage, financeApi } from '../api'
import {
  currentBalanceLabel,
  ledgerKindLabel,
  transactionKindLabel,
  transactionStatusLabel,
  type FinanceTransaction,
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
      cell: ({ row }) => transactionKindLabel(row.original.kind),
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

export function FinanceLedgerDetail() {
  const { ledgerId } = useOrganizationResourceParams()
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const scope = organizationCacheScope()
  const branchScope = branchCacheScope(branchUuid)
  const uuid = ledgerId === undefined ? null : parseResourceUuid(ledgerId)
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const columns = useMemo(
    () => transactionColumns(organizationSlug, branchUuid),
    [organizationSlug, branchUuid]
  )
  const ledger = useQuery({
    queryKey: [
      'finance',
      scope,
      'ledgers',
      'detail',
      branchScope,
      branchUuid,
      uuid,
    ],
    queryFn: () => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      return financeApi.ledger(uuid, branchUuid)
    },
    enabled: uuid !== null,
  })
  const transactions = useQuery({
    queryKey: [
      'finance',
      scope,
      'ledgers',
      'transactions',
      branchScope,
      branchUuid,
      uuid,
      page,
      pageSize,
    ],
    queryFn: () => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      return financeApi.ledgerTransactions(uuid, {
        page,
        pageSize,
        branchUuid,
      })
    },
    enabled: uuid !== null,
    placeholderData: keepPreviousData,
  })
  const detailStatus =
    ledger.error && axios.isAxiosError(ledger.error)
      ? ledger.error.response?.status
      : undefined
  const record = ledger.data

  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <PageHeader
          back={
            <Link
              {...organizationLocation(
                organizationSlug,
                branchUuid,
                '/finance/ledgers'
              )}
              className='inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
            >
              <ArrowLeftIcon size={14} aria-hidden='true' />
              {t('operations:finance.ledgers.back')}
            </Link>
          }
          title={
            record && !ledger.isError
              ? record.name
              : t('operations:finance.ledgers.detailTitle')
          }
          badge={
            record && !ledger.isError ? (
              <StatusBadge tone={record.active ? 'positive' : 'neutral'}>
                {record.active
                  ? t('catalog:common.active')
                  : t('catalog:common.inactive')}
              </StatusBadge>
            ) : null
          }
        />

        {uuid === null && (
          <PageErrorState message={t('operations:finance.ledgers.notFound')} />
        )}
        {uuid !== null && ledger.isPending && (
          <DetailLoadingSkeleton
            label={t('operations:finance.ledgers.detailLoading')}
          />
        )}
        {uuid !== null && ledger.isError && detailStatus === 404 && (
          <PageErrorState message={t('operations:finance.ledgers.notFound')} />
        )}
        {uuid !== null && ledger.isError && detailStatus !== 404 && (
          <PageErrorState
            message={errorMessage(ledger.error)}
            retryLabel={t('operations:common.retry')}
            onRetry={() => void ledger.refetch()}
          />
        )}

        {record && !ledger.isError && (
          <MetricStrip columns={3}>
            <MetricTile
              emphasis
              label={t('operations:finance.ledgers.columns.balance')}
              value={`${
                record.kind === 'current'
                  ? currentBalanceLabel(record.balance)
                  : record.balance
              } TRY`}
            />
            <MetricTile
              label={t('operations:finance.ledgers.columns.kind')}
              value={ledgerKindLabel(record.kind)}
            />
            <MetricTile
              label={
                record.contactName
                  ? t('operations:finance.ledgers.columns.contact')
                  : t('operations:finance.ledgers.columns.branch')
              }
              value={
                record.contactName ??
                record.ownerBranchName ??
                t('operations:finance.companyWide')
              }
            />
          </MetricStrip>
        )}

        {uuid !== null && (
          <SectionCard
            title={t('operations:finance.ledgers.transactionsTitle')}
          >
            {transactions.isError && (
              <PageErrorState
                message={errorMessage(transactions.error)}
                retryLabel={t('operations:common.retry')}
                onRetry={() => void transactions.refetch()}
              />
            )}
            <SortableDataTable
              data={transactions.data?.items ?? []}
              columns={columns}
              getRowId={(row) => row.uuid}
              caption={t('operations:finance.ledgers.transactionsCaption')}
              emptyMessage={t('operations:finance.ledgers.transactionsEmpty')}
              pagination={{
                pageIndex: page,
                pageSize,
                total: transactions.data?.total ?? 0,
                loading: transactions.isFetching,
                onPageChange: setPage,
                onPageSizeChange: setPageSize,
              }}
            />
          </SectionCard>
        )}
      </Main>
    </>
  )
}
