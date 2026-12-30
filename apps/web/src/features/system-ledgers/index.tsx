import { useCallback, useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { t } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import type { AdminLedger } from '@/features/finance/admin-model'
import { errorMessage, financeAdminApi } from '@/features/finance/api'
import { ledgerKindLabel } from '@/features/finance/model'
import { AdminLedgerForm } from './components/ledger-form'

const PAGE_SIZE = 20

export function SystemLedgersPage() {
  return <LedgerDirectory />
}

function CreateLedgerAction() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type='button' onClick={() => setOpen(true)}>
        {t('global:ledgers.new')}
      </Button>
      <AdminLedgerForm
        draft={open ? { mode: 'create' } : null}
        onOpenChange={setOpen}
        onSaved={(saved) => {
          void navigate({
            to: '/settings/system/ledgers/$ledgerId',
            params: { ledgerId: saved.uuid },
          })
        }}
      />
    </>
  )
}

function ownershipLabel(
  row: AdminLedger,
  organizationName: (id: string) => string | null
): string {
  if (row.kind === 'current') {
    const contact = row.contactName ?? row.contactUuid ?? '—'
    return t('global:ledgers.ownership.current', {
      contact,
      count: row.organizationIds.length,
    })
  }
  const org =
    row.ownerOrganizationId === null
      ? '—'
      : (organizationName(row.ownerOrganizationId) ?? row.ownerOrganizationId)
  const branch = row.ownerBranchName ?? t('global:ledgers.ownership.noBranch')
  return t('global:ledgers.ownership.cashBank', { org, branch })
}

function LedgerDirectory() {
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [search, setSearch] = useState('')
  const ledgers = useQuery({
    queryKey: ['finance-admin', 'ledgers', 'list', page, pageSize, search],
    queryFn: () => financeAdminApi.ledgers({ page, search, pageSize }),
    placeholderData: keepPreviousData,
  })
  const organizations = useQuery({
    queryKey: ['finance-admin', 'organizations', 'names'],
    queryFn: () => financeAdminApi.organizations({ page: 0, pageSize: 100 }),
  })
  const organizationName = useCallback(
    (id: string) =>
      organizations.data?.items.find((org) => org.id === id)?.name ?? null,
    [organizations.data]
  )
  const columns = useMemo<SortableColumn<AdminLedger>[]>(
    () => [
      {
        id: 'name',
        header: t('global:ledgers.fields.name'),
        accessorFn: (row) => row.name,
        cell: ({ getValue }) => (
          <span className='font-medium text-foreground'>
            {String(getValue() ?? '')}
          </span>
        ),
      },
      {
        id: 'kind',
        header: t('global:ledgers.fields.kind'),
        accessorFn: (row) => ledgerKindLabel(row.kind),
        cell: ({ row }) => ledgerKindLabel(row.original.kind),
      },
      {
        id: 'ownership',
        header: t('global:ledgers.fields.ownership'),
        accessorFn: (row) => ownershipLabel(row, organizationName),
        cell: ({ row }) => ownershipLabel(row.original, organizationName),
      },
      {
        id: 'status',
        header: t('global:ledgers.fields.status'),
        accessorFn: (row) =>
          row.active
            ? t('catalog:common.active')
            : t('catalog:common.inactive'),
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
        header: t('catalog:common.actions'),
        enableSorting: false,
        meta: { label: t('catalog:common.actions'), width: 72 },
        cell: ({ row }) => (
          <Button asChild size='icon' variant='ghost'>
            <Link
              to='/settings/system/ledgers/$ledgerId'
              params={{ ledgerId: row.original.uuid }}
              aria-label={t('global:ledgers.viewDetails', {
                name: row.original.name,
              })}
              title={t('catalog:common.details')}
            >
              <ArrowRightIcon size={16} aria-hidden='true' />
            </Link>
          </Button>
        ),
      },
    ],
    [organizationName]
  )

  return (
    <section className='space-y-6'>
      <PageHeader
        as='h2'
        title={t('global:ledgers.title')}
        description={t('global:ledgers.description')}
        actions={<CreateLedgerAction />}
      />
      {ledgers.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('global:ledgers.loading')}
        </p>
      )}
      {ledgers.isError && (
        <PageErrorState
          message={errorMessage(ledgers.error)}
          retryLabel={t('catalog:common.retry')}
          onRetry={() => void ledgers.refetch()}
        />
      )}
      <SortableDataTable
        data={ledgers.data?.items ?? []}
        columns={columns}
        getRowId={(row) => row.uuid}
        caption={t('global:ledgers.caption')}
        emptyMessage={
          search ? t('global:ledgers.emptySearch') : t('global:ledgers.empty')
        }
        search={{
          label: t('global:ledgers.searchLabel'),
          placeholder: t('global:ledgers.searchPlaceholder'),
          value: search,
          onChange: (value) => {
            setSearch(value)
            setPage(0)
          },
        }}
        pagination={{
          pageIndex: page,
          pageSize,
          total: ledgers.data?.total ?? 0,
          loading: ledgers.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
    </section>
  )
}
