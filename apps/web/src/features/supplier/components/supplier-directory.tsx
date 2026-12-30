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
import { FlagInput } from '@/components/flag-input'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { errorMessage, supplierApi } from '../api'
import { formatSupplierAddress } from '../format'
import type { Supplier, SupplierInput } from '../model'
import { SupplierForm } from './supplier-form'

export function SupplierDirectory() {
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const client = useQueryClient()
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const [activeOnly, setActiveOnly] = useState(false)
  const [creating, setCreating] = useState(false)
  const suppliers = useQuery({
    queryKey: [
      'supplier',
      organizationCacheScope(),
      'list',
      page,
      pageSize,
      search,
      activeOnly,
    ],
    queryFn: () =>
      supplierApi.list(page, search, activeOnly ? true : undefined, pageSize),
    placeholderData: keepPreviousData,
  })
  const creation = useMutation({
    mutationFn: (input: { body: SupplierInput; scope: string }) =>
      supplierApi.save(input.body),
    onSuccess: async (_saved, input) => {
      await client.invalidateQueries({
        queryKey: ['supplier', input.scope],
      })
      setCreating(false)
      toast.success(t('operations:supplier.directory.created'))
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
  const columns = useMemo<SortableColumn<Supplier>[]>(
    () => [
      {
        id: 'name',
        header: t('operations:supplier.directory.columns.name'),
        accessorFn: (supplier) => supplier.name,
        cell: ({ getValue }) => (
          <span className='font-medium text-foreground'>
            {String(getValue() ?? '')}
          </span>
        ),
      },
      {
        id: 'contact',
        header: t('operations:supplier.directory.columns.contact'),
        accessorFn: (supplier) =>
          [supplier.contact, supplier.contactPhone, supplier.contactRole]
            .filter((value) => value.trim() !== '')
            .join(' · ') || '—',
        cell: ({ getValue }) => String(getValue() ?? ''),
      },
      {
        id: 'address',
        header: t('operations:supplier.directory.columns.address'),
        accessorFn: (supplier) => formatSupplierAddress(supplier) || '—',
        cell: ({ getValue }) => String(getValue() ?? ''),
      },
      {
        id: 'active',
        header: t('operations:supplier.directory.columns.active'),
        accessorFn: (supplier) =>
          supplier.active
            ? t('operations:common.yes')
            : t('operations:common.no'),
        cell: ({ row }) => (
          <StatusBadge tone={row.original.active ? 'positive' : 'neutral'}>
            {row.original.active
              ? t('operations:common.yes')
              : t('operations:common.no')}
          </StatusBadge>
        ),
      },
      {
        id: 'actions',
        header: t('operations:supplier.directory.columns.actions'),
        enableSorting: false,
        cell: ({ row }) => (
          <Button asChild size='icon' variant='ghost'>
            <Link
              {...organizationLocation(
                organizationSlug,
                branchUuid,
                '/supplier/$supplierId',
                { supplierId: row.original.uuid }
              )}
              aria-label={t('operations:supplier.directory.detailsLabel', {
                name: row.original.name,
              })}
              title={t('operations:supplier.directory.details')}
            >
              <ArrowRightIcon size={16} aria-hidden='true' />
            </Link>
          </Button>
        ),
      },
    ],
    [organizationSlug, branchUuid]
  )
  return (
    <div className='space-y-6'>
      <PageHeader
        title={t('operations:supplier.index.title')}
        actions={
          <Button type='button' onClick={() => setCreating(true)}>
            {t('operations:supplier.directory.create')}
          </Button>
        }
      />
      {suppliers.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('operations:supplier.directory.loading')}
        </p>
      )}
      {suppliers.isError && (
        <PageErrorState
          message={errorMessage(suppliers.error)}
          retryLabel={t('operations:common.retry')}
          onRetry={() => void suppliers.refetch()}
        />
      )}
      <SortableDataTable
        data={suppliers.data?.items ?? []}
        columns={columns}
        getRowId={(supplier) => supplier.uuid}
        caption={t('operations:supplier.directory.caption')}
        emptyMessage={t('operations:supplier.directory.empty')}
        search={{
          label: t('operations:supplier.directory.searchLabel'),
          placeholder: t('operations:supplier.directory.searchPlaceholder'),
          value: search,
          onChange: (value) => {
            setSearch(value)
            setPage(0)
          },
        }}
        filter={{
          active: activeOnly,
          onReset: () => {
            setActiveOnly(false)
            setPage(0)
          },
          children: (
            <FlagInput
              name='activeOnly'
              label={t('operations:supplier.directory.activeOnly')}
              checked={activeOnly}
              onChange={(value) => {
                setActiveOnly(value)
                setPage(0)
              }}
            />
          ),
        }}
        pagination={{
          pageIndex: page,
          pageSize,
          total: suppliers.data?.total ?? 0,
          loading: suppliers.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
      {creating && (
        <SupplierForm
          supplier='new'
          pending={creation.isPending}
          error={creation.error}
          onClose={() => setCreating(false)}
          onSubmit={async (body, scope) => {
            await creation.mutateAsync({ body, scope })
          }}
        />
      )}
    </div>
  )
}
