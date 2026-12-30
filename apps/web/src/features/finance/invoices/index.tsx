import { useId, useMemo, useState } from 'react'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { toast } from 'sonner'
import { t } from '@/lib/i18n'
import {
  organizationLocation,
  useOrganizationScope,
} from '@/lib/organization-navigation'
import { organizationCacheScope } from '@/lib/tenant'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { StatusBadge, type StatusTone } from '@/components/ui/status-badge'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { errorMessage, invalidateInvoiceCaches, invoicesApi } from './api'
import { InvoiceForm } from './components/invoice-form'
import {
  invoiceDocumentTypeLabel,
  invoiceKindLabel,
  invoiceStatusLabel,
  type InvoiceCreateInput,
  type InvoiceKind,
  type InvoiceStatus,
  type InvoiceSummary,
} from './model'

function invoiceStatusTone(status: InvoiceStatus): StatusTone {
  if (status === 'posted') return 'positive'
  if (status === 'draft') return 'warning'
  return 'neutral'
}

function invoiceColumns(
  organizationSlug: string,
  branchUuid: string | null
): SortableColumn<InvoiceSummary>[] {
  return [
    {
      id: 'number',
      header: t('operations:finance.invoices.columns.number'),
      accessorFn: (row) => row.number,
      cell: ({ getValue }) => (
        <span className='font-medium tabular-nums'>
          {String(getValue() ?? '')}
        </span>
      ),
    },
    {
      id: 'supplier',
      header: t('operations:finance.invoices.columns.supplier'),
      accessorFn: (row) => row.supplierName,
      cell: ({ getValue }) => String(getValue() ?? ''),
    },
    {
      id: 'kind',
      header: t('operations:finance.invoices.columns.kind'),
      accessorFn: (row) => invoiceKindLabel(row.kind),
      cell: ({ row }) => invoiceKindLabel(row.original.kind),
    },
    {
      id: 'documentType',
      header: t('operations:finance.invoices.columns.documentType'),
      accessorFn: (row) => invoiceDocumentTypeLabel(row.documentType),
      cell: ({ row }) => (
        <span className='text-muted-foreground'>
          {invoiceDocumentTypeLabel(row.original.documentType)}
        </span>
      ),
    },
    {
      id: 'status',
      header: t('operations:finance.invoices.columns.status'),
      accessorFn: (row) => invoiceStatusLabel(row.status),
      cell: ({ row }) => (
        <StatusBadge tone={invoiceStatusTone(row.original.status)}>
          {invoiceStatusLabel(row.original.status)}
        </StatusBadge>
      ),
    },
    {
      id: 'date',
      header: t('operations:finance.invoices.columns.date'),
      accessorFn: (row) => row.date,
      cell: ({ getValue }) => (
        <span className='tabular-nums'>{String(getValue() ?? '')}</span>
      ),
    },
    {
      id: 'total',
      header: t('operations:finance.invoices.columns.total'),
      meta: { numeric: true },
      accessorFn: (row) => row.total,
      cell: ({ row }) => (
        <span className='tabular-nums'>{row.original.total} TRY</span>
      ),
    },
    {
      id: 'payable',
      header: t('operations:finance.invoices.columns.payable'),
      meta: { numeric: true },
      accessorFn: (row) => row.payableTotal,
      cell: ({ row }) => (
        <span className='font-medium tabular-nums'>
          {row.original.payableTotal} TRY
        </span>
      ),
    },
    {
      id: 'actions',
      header: t('operations:finance.invoices.columns.actions'),
      enableSorting: false,
      cell: ({ row }) => (
        <Button asChild size='icon' variant='ghost'>
          <Link
            {...organizationLocation(
              organizationSlug,
              branchUuid,
              '/finance/invoices/$invoiceId',
              { invoiceId: row.original.uuid }
            )}
            aria-label={t('operations:finance.invoices.detailsLabel', {
              number: row.original.number,
            })}
            title={t('operations:finance.invoices.details')}
          >
            <ArrowRightIcon size={16} aria-hidden='true' />
          </Link>
        </Button>
      ),
    },
  ]
}

export function FinanceInvoicesPage() {
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <InvoiceDirectory />
      </Main>
    </>
  )
}

function InvoiceDirectory() {
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const client = useQueryClient()
  const scope = organizationCacheScope()
  const kindFilterId = useId()
  const statusFilterId = useId()
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<InvoiceKind | 'all'>('all')
  const [status, setStatus] = useState<InvoiceStatus | 'all'>('all')
  const [creating, setCreating] = useState(false)
  const columns = useMemo(
    () => invoiceColumns(organizationSlug, branchUuid),
    [organizationSlug, branchUuid]
  )
  const invoices = useQuery({
    queryKey: ['invoices', scope, 'list', page, pageSize, search, kind, status],
    queryFn: () =>
      invoicesApi.list({
        page,
        pageSize,
        search,
        kind: kind === 'all' ? undefined : kind,
        status: status === 'all' ? undefined : status,
      }),
    placeholderData: keepPreviousData,
  })
  const create = useMutation({
    mutationFn: (input: {
      body: InvoiceCreateInput
      organizationScope: string
    }) => invoicesApi.create(input.body),
    onSuccess: async (_record, input) => {
      setCreating(false)
      await invalidateInvoiceCaches(client, input.organizationScope)
      toast.success(t('operations:finance.invoices.created'))
    },
    onError: (caught) => toast.error(errorMessage(caught)),
  })
  const data = invoices.data

  return (
    <div className='space-y-6'>
      <PageHeader
        title={t('operations:finance.invoices.title')}
        description={t('operations:finance.invoices.description')}
        actions={
          <Button
            type='button'
            onClick={() => {
              create.reset()
              setCreating(true)
            }}
          >
            {t('operations:finance.invoices.create')}
          </Button>
        }
      />
      {invoices.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('operations:finance.invoices.loading')}
        </p>
      )}
      {invoices.isError && (
        <PageErrorState
          message={errorMessage(invoices.error)}
          retryLabel={t('operations:common.retry')}
          onRetry={() => void invoices.refetch()}
        />
      )}
      <SortableDataTable
        data={data?.items ?? []}
        columns={columns}
        getRowId={(row) => row.uuid}
        caption={t('operations:finance.invoices.caption')}
        emptyMessage={
          search || kind !== 'all' || status !== 'all'
            ? t('operations:finance.invoices.emptySearch')
            : t('operations:finance.invoices.empty')
        }
        search={{
          label: t('operations:finance.invoices.searchLabel'),
          placeholder: t('operations:finance.invoices.searchPlaceholder'),
          value: search,
          onChange: (value) => {
            setSearch(value)
            setPage(0)
          },
        }}
        filter={{
          active: kind !== 'all' || status !== 'all',
          onReset: () => {
            setKind('all')
            setStatus('all')
            setPage(0)
          },
          children: (
            <div className='space-y-4'>
              <div className='space-y-2'>
                <Label htmlFor={kindFilterId} className='font-normal'>
                  {t('operations:finance.invoices.filters.kindLabel')}
                </Label>
                <Select
                  value={kind}
                  onValueChange={(value) => {
                    setKind(value as InvoiceKind | 'all')
                    setPage(0)
                  }}
                >
                  <SelectTrigger id={kindFilterId} className='w-full'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value='all'>
                      {t('operations:finance.invoices.filters.kindAll')}
                    </SelectItem>
                    {(
                      [
                        'purchase',
                        'sale',
                        'purchase_return',
                        'sale_return',
                      ] as const
                    ).map((value) => (
                      <SelectItem key={value} value={value}>
                        {invoiceKindLabel(value)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className='space-y-2'>
                <Label htmlFor={statusFilterId} className='font-normal'>
                  {t('operations:finance.invoices.filters.statusLabel')}
                </Label>
                <Select
                  value={status}
                  onValueChange={(value) => {
                    setStatus(value as InvoiceStatus | 'all')
                    setPage(0)
                  }}
                >
                  <SelectTrigger id={statusFilterId} className='w-full'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value='all'>
                      {t('operations:finance.invoices.filters.statusAll')}
                    </SelectItem>
                    {(['draft', 'posted', 'cancelled'] as const).map(
                      (value) => (
                        <SelectItem key={value} value={value}>
                          {invoiceStatusLabel(value)}
                        </SelectItem>
                      )
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>
          ),
        }}
        pagination={{
          pageIndex: page,
          pageSize,
          total: data?.total ?? 0,
          loading: invoices.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
      {creating && (
        <InvoiceForm
          pending={create.isPending}
          error={create.error}
          onClose={() => {
            if (!create.isPending) setCreating(false)
          }}
          onCreate={(body) =>
            create.mutate({
              body,
              organizationScope: scope,
            })
          }
        />
      )}
    </div>
  )
}
