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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { errorMessage, itemCategoryApi } from './api'
import { CategoryForm } from './components/category-form'
import type { Category } from './model'

const PAGE_SIZE = 20

type Scope = 'all' | 'roots'

export function ItemCategories() {
  return <CategoryDirectory />
}

function CreateCategoryAction() {
  const navigate = useNavigate()
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const [open, setOpen] = useState(false)
  // The catalog write is a company request that survives a scope switch; the
  // destination scope is captured when the form opens.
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
        {t('catalog:itemCategories.new')}
      </Button>
      <CategoryForm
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
              '/settings/item-categories/$categoryId',
              { categoryId: saved.uuid }
            )
          )
        }}
      />
    </>
  )
}

function CategoryDirectory() {
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [search, setSearch] = useState('')
  const [scope, setScope] = useState<Scope>('all')
  const categories = useQuery({
    queryKey: [
      'item-category',
      'categories',
      organizationCacheScope(),
      'list',
      page,
      pageSize,
      search,
      scope,
    ],
    queryFn: () =>
      itemCategoryApi.categories({
        page,
        search,
        roots: scope === 'roots' ? true : undefined,
        limit: pageSize,
      }),
    placeholderData: keepPreviousData,
  })
  const columns = useMemo<SortableColumn<Category>[]>(
    () => [
      {
        id: 'name',
        header: t('catalog:itemCategories.columns.name'),
        accessorFn: (category) => category.name,
        cell: ({ getValue }) => (
          <span className='font-medium text-foreground'>
            {String(getValue() ?? '')}
          </span>
        ),
      },
      {
        id: 'pathstring',
        header: t('catalog:itemCategories.columns.path'),
        accessorFn: (category) => category.pathstring,
        cell: ({ getValue }) => String(getValue() ?? ''),
      },
      {
        id: 'items',
        header: t('catalog:itemCategories.columns.items'),
        accessorFn: (category) => category.itemCount,
        meta: { numeric: true },
        cell: ({ getValue }) => String(getValue() ?? ''),
      },
      {
        id: 'children',
        header: t('catalog:itemCategories.columns.children'),
        accessorFn: (category) => category.childCount,
        meta: { numeric: true },
        cell: ({ getValue }) => String(getValue() ?? ''),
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
                '/settings/item-categories/$categoryId',
                { categoryId: row.original.uuid }
              )}
              aria-label={t('catalog:itemCategories.viewDetails', {
                name: row.original.pathstring || row.original.name,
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
        title={t('catalog:itemCategories.title')}
        description={t('catalog:itemCategories.description')}
        actions={<CreateCategoryAction />}
      />
      {categories.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('catalog:itemCategories.loading')}
        </p>
      )}
      {categories.isError && (
        <PageErrorState
          message={errorMessage(categories.error)}
          retryLabel={t('catalog:common.retry')}
          onRetry={() => void categories.refetch()}
        />
      )}
      <SortableDataTable
        data={categories.data?.items ?? []}
        columns={columns}
        getRowId={(category) => category.uuid}
        caption={t('catalog:itemCategories.caption')}
        emptyMessage={t('catalog:itemCategories.empty')}
        search={{
          label: t('catalog:itemCategories.searchLabel'),
          placeholder: t('catalog:itemCategories.searchPlaceholder'),
          value: search,
          onChange: (value) => {
            setSearch(value)
            setPage(0)
          },
        }}
        filter={{
          active: scope !== 'all',
          onReset: () => {
            setScope('all')
            setPage(0)
          },
          children: (
            <>
              <Select
                value={scope}
                onValueChange={(value) => {
                  if (value === 'all' || value === 'roots') {
                    setScope(value)
                    setPage(0)
                  }
                }}
              >
                <SelectTrigger
                  className='w-full'
                  aria-label={t('catalog:itemCategories.filters.scopeLabel')}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value='all'>
                    {t('catalog:itemCategories.filters.scopeAll')}
                  </SelectItem>
                  <SelectItem value='roots'>
                    {t('catalog:itemCategories.filters.scopeRoots')}
                  </SelectItem>
                </SelectContent>
              </Select>
            </>
          ),
        }}
        pagination={{
          pageIndex: page,
          pageSize,
          total: categories.data?.total ?? 0,
          loading: categories.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
    </section>
  )
}
