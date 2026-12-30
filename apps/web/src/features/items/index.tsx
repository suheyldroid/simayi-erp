import { useMemo, useRef, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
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
import { StatusBadge } from '@/components/ui/status-badge'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { ImportButton } from '@/features/imports/entry-button'
import { errorMessage, itemApi } from './api'
import { ItemForm } from './components/item-form'
import type { Item } from './model'

const PAGE_SIZE = 20

const itemLabel = (item: Item) =>
  item.name || item.ipn || t('catalog:items.fallbackName')

export function ItemsCatalog() {
  return <ItemDirectory />
}

function CreateItemAction() {
  const navigate = useNavigate()
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const [open, setOpen] = useState(false)
  // The catalog write is a company request and survives a scope switch, so the
  // destination scope is captured when the form opens: a stale settlement never
  // navigates the newly selected scope.
  const captured = useRef<CapturedBranchScope | null>(null)
  return (
    <>
      <Button
        type='button'
        onClick={() => {
          captured.current = captureBranchScope(branchUuid)
          setOpen(true)
        }}
      >
        {t('catalog:items.new')}
      </Button>
      <ItemForm
        draft={open ? { mode: 'create' } : null}
        canSubmit={open}
        onOpenChange={setOpen}
        onSaved={(saved) => {
          const scope = captured.current
          if (scope === null || !isBranchScopeCurrent(scope)) return
          void navigate(
            organizationLocation(
              organizationSlug,
              scope.branchUuid,
              '/settings/items/$itemId',
              { itemId: saved.uuid }
            )
          )
        }}
      />
    </>
  )
}

function ItemDirectory() {
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [search, setSearch] = useState('')
  const items = useQuery({
    queryKey: [
      'item',
      'items',
      organizationCacheScope(),
      'list',
      page,
      pageSize,
      search,
    ],
    queryFn: () => itemApi.items({ page, search, limit: pageSize }),
    placeholderData: keepPreviousData,
  })
  const columns = useMemo<SortableColumn<Item>[]>(
    () => [
      {
        id: 'name',
        header: t('catalog:common.name'),
        accessorFn: (item) => itemLabel(item),
        cell: ({ getValue }) => (
          <span className='font-medium text-foreground'>
            {String(getValue() ?? '')}
          </span>
        ),
      },
      {
        id: 'ipn',
        header: 'IPN',
        accessorFn: (item) => item.ipn ?? '',
        cell: ({ getValue }) => String(getValue() ?? '') || '—',
      },
      {
        id: 'category',
        header: t('catalog:common.category'),
        accessorFn: (item) => item.category?.pathstring ?? '',
        cell: ({ getValue }) => String(getValue() ?? '') || '—',
      },
      {
        id: 'status',
        header: t('catalog:common.status'),
        accessorFn: (item) =>
          item.active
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
              {...organizationLocation(
                organizationSlug,
                branchUuid,
                '/settings/items/$itemId',
                { itemId: row.original.uuid }
              )}
              aria-label={t('catalog:items.viewDetails', {
                name: itemLabel(row.original),
              })}
              title={t('catalog:common.details')}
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
    <section className='space-y-6'>
      <PageHeader
        as='h2'
        title={t('catalog:items.title')}
        description={t('catalog:items.description')}
        actions={
          <>
            {/* The item catalog is company-owned; a branch-mirrored page must not
                open the branch-scoped import sheet under the Company category. */}
            {branchUuid === null ? <ImportButton /> : null}
            <CreateItemAction />
          </>
        }
      />
      {items.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('catalog:items.loading')}
        </p>
      )}
      {items.isError && (
        <PageErrorState
          message={errorMessage(items.error)}
          retryLabel={t('catalog:common.retry')}
          onRetry={() => void items.refetch()}
        />
      )}
      <SortableDataTable
        data={items.data?.items ?? []}
        columns={columns}
        getRowId={(item) => item.uuid}
        caption={t('catalog:items.caption')}
        emptyMessage={t('catalog:items.empty')}
        search={{
          label: t('catalog:items.searchLabel'),
          placeholder: t('catalog:items.searchPlaceholder'),
          value: search,
          onChange: (value) => {
            setSearch(value)
            setPage(0)
          },
        }}
        pagination={{
          pageIndex: page,
          pageSize,
          total: items.data?.total ?? 0,
          loading: items.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
    </section>
  )
}
