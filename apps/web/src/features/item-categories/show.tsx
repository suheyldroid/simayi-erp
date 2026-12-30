import { useMemo, useRef, useState } from 'react'
import axios from 'axios'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { toast } from 'sonner'
import {
  captureBranchScope,
  isBranchScopeCurrent,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { locale, t } from '@/lib/i18n'
import {
  organizationLocation,
  useOrganizationResourceParams,
  useOrganizationScope,
} from '@/lib/organization-navigation'
import { parseResourceUuid } from '@/lib/resource-uuid'
import { organizationCacheScope } from '@/lib/tenant'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { ConfirmDialog } from '@/components/confirm-dialog'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import {
  DetailLoadingSkeleton,
  KeyValueGrid,
  KeyValueItem,
  PageErrorState,
  PageHeader,
  SectionCard,
} from '@/components/layout/page-primitives'
import { itemApi } from '@/features/items/api'
import type { Item } from '@/features/items/model'
import { errorMessage, itemCategoryApi } from './api'
import { CategoryForm } from './components/category-form'
import type { Category } from './model'

const categoryLabel = (pathstring: string, name: string) =>
  pathstring || name || t('catalog:itemCategories.fallbackName')

const PAGE_SIZE = 20

const itemLabel = (item: Item) =>
  item.name || item.ipn || t('catalog:items.fallbackName')

function CategoryItems({ uuid }: { uuid: string }) {
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const categoryItems = useQuery({
    queryKey: [
      'item',
      'items',
      organizationCacheScope(),
      'list',
      'category',
      uuid,
      page,
      pageSize,
    ],
    queryFn: () => itemApi.items({ categoryUuid: uuid, page, limit: pageSize }),
    placeholderData: keepPreviousData,
  })
  const columns = useMemo<SortableColumn<Item>[]>(
    () => [
      {
        id: 'name',
        header: t('catalog:itemCategories.columns.name'),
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
    <SectionCard title={t('catalog:itemCategories.itemsHeading')}>
      {categoryItems.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('catalog:items.loading')}
        </p>
      )}
      {categoryItems.isError && (
        <PageErrorState
          message={errorMessage(categoryItems.error)}
          retryLabel={t('catalog:common.retry')}
          onRetry={() => void categoryItems.refetch()}
        />
      )}
      <SortableDataTable
        data={categoryItems.data?.items ?? []}
        columns={columns}
        getRowId={(item) => item.uuid}
        caption={t('catalog:itemCategories.itemsCaption')}
        emptyMessage={t('catalog:itemCategories.itemsEmpty')}
        pagination={{
          pageIndex: page,
          pageSize,
          total: categoryItems.data?.total ?? 0,
          loading: categoryItems.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
    </SectionCard>
  )
}

function EditCategoryAction({ category }: { category: Category }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type='button' variant='outline' onClick={() => setOpen(true)}>
        {t('catalog:common.edit')}
      </Button>
      <CategoryForm
        draft={open ? { mode: 'edit', category } : null}
        canSubmit={open}
        onOpenChange={setOpen}
      />
    </>
  )
}

function AddChildCategoryAction({ category }: { category: Category }) {
  const navigate = useNavigate()
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const [open, setOpen] = useState(false)
  // The catalog write is a company request that survives a scope switch; the
  // destination scope is captured when the child form opens.
  const captured = useRef<CapturedBranchScope | null>(null)
  return (
    <>
      <Button
        type='button'
        variant='outline'
        onClick={() => {
          captured.current = captureBranchScope(branchUuid)
          setOpen(true)
        }}
      >
        {t('catalog:itemCategories.addChild')}
      </Button>
      <CategoryForm
        draft={
          open ? { mode: 'create-child', parentUuid: category.uuid } : null
        }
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

function DeleteCategoryAction({ category }: { category: Category }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const [open, setOpen] = useState(false)
  const deletion = useMutation({
    mutationFn: itemCategoryApi.removeCategory,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['item-category'] })
      await client.invalidateQueries({ queryKey: ['item'] })
      setOpen(false)
      toast.success(t('catalog:itemCategories.deletedToast'))
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
  return (
    <>
      <Button
        type='button'
        variant='destructive'
        disabled={deletion.isPending}
        onClick={() => setOpen(true)}
      >
        {t('catalog:common.delete')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('catalog:itemCategories.deleteTitle')}
        desc={t('catalog:itemCategories.deleteDescription')}
        confirmText={t('catalog:common.delete')}
        destructive
        isLoading={deletion.isPending}
        handleConfirm={() => {
          const ui = captureBranchScope(branchUuid)
          deletion.mutate(category.uuid, {
            onSuccess: () => {
              // Only the scope that confirmed the deletion is redirected back
              // to its own category list.
              if (!isBranchScopeCurrent(ui)) return
              void navigate(
                organizationLocation(
                  organizationSlug,
                  ui.branchUuid,
                  '/settings/item-categories'
                )
              )
            },
          })
        }}
      />
    </>
  )
}

export function CategoryDetail() {
  const { categoryId, organizationSlug, branchUuid } =
    useOrganizationResourceParams()
  const uuid = parseResourceUuid(categoryId ?? '')
  const details = useQuery({
    queryKey: [
      'item-category',
      'categories',
      organizationCacheScope(),
      'detail',
      uuid,
    ],
    queryFn: () => itemCategoryApi.category(uuid as string),
    enabled: uuid != null,
  })
  const children = useQuery({
    queryKey: [
      'item-category',
      'categories',
      organizationCacheScope(),
      'children',
      uuid,
    ],
    queryFn: () => itemCategoryApi.categories({ parentUuid: uuid as string }),
    enabled: uuid != null,
  })
  const detailStatus =
    details.error && axios.isAxiosError(details.error)
      ? details.error.response?.status
      : undefined
  const category = details.data
  const liveCategory =
    uuid !== null &&
    details.isSuccess &&
    !details.isError &&
    category != null &&
    category.uuid === uuid
      ? category
      : null
  const backLink = (
    <Link
      {...organizationLocation(
        organizationSlug,
        branchUuid,
        '/settings/item-categories'
      )}
      className='inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
    >
      <ArrowLeftIcon size={14} aria-hidden='true' />
      <span>{t('catalog:itemCategories.back')}</span>
    </Link>
  )
  const metaLine = liveCategory
    ? [
        t('catalog:items.meta.id', { uuid: liveCategory.uuid }),
        t('catalog:itemCategories.metaCounts', {
          items: liveCategory.itemCount.toLocaleString(locale),
          children: liveCategory.childCount.toLocaleString(locale),
        }),
      ].join(' · ')
    : undefined
  return (
    <section className='space-y-8'>
      <PageHeader
        as='h2'
        back={backLink}
        title={
          liveCategory
            ? categoryLabel(liveCategory.pathstring, liveCategory.name)
            : t('catalog:itemCategories.detailTitle')
        }
        description={metaLine}
        actions={
          liveCategory ? (
            <>
              <EditCategoryAction
                key={`edit-${liveCategory.uuid}`}
                category={liveCategory}
              />
              <AddChildCategoryAction
                key={`child-${liveCategory.uuid}`}
                category={liveCategory}
              />
              <DeleteCategoryAction
                key={`delete-${liveCategory.uuid}`}
                category={liveCategory}
              />
            </>
          ) : undefined
        }
      />
      {uuid === null && (
        <PageErrorState message={t('catalog:itemCategories.notFound')} />
      )}
      {uuid !== null && details.isPending && (
        <DetailLoadingSkeleton label={t('catalog:itemCategories.loadingOne')} />
      )}
      {details.isError && detailStatus === 404 && (
        <PageErrorState message={t('catalog:itemCategories.notFound')} />
      )}
      {details.isError && detailStatus !== 404 && (
        <PageErrorState
          message={t('catalog:itemCategories.loadError')}
          retryLabel={t('catalog:common.retry')}
          onRetry={() => void details.refetch()}
        />
      )}
      {liveCategory && category && !details.isError && (
        <>
          {(category.description || category.parentUuid != null) && (
            <SectionCard title={t('catalog:itemCategories.detailTitle')}>
              {category.description && (
                <p className='text-sm leading-relaxed text-foreground'>
                  {category.description}
                </p>
              )}
              {category.parentUuid != null && (
                <KeyValueGrid columns={2}>
                  <KeyValueItem
                    label={t('catalog:itemCategories.parent')}
                    value={
                      <Link
                        {...organizationLocation(
                          organizationSlug,
                          branchUuid,
                          '/settings/item-categories/$categoryId',
                          { categoryId: category.parentUuid }
                        )}
                        className='text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                      >
                        {category.parentUuid}
                      </Link>
                    }
                  />
                </KeyValueGrid>
              )}
            </SectionCard>
          )}
          <SectionCard title={t('catalog:itemCategories.childrenHeading')}>
            {children.isPending && (
              <p role='status' className='text-sm text-muted-foreground'>
                {t('catalog:itemCategories.childrenLoading')}
              </p>
            )}
            {children.isError && (
              <PageErrorState
                message={errorMessage(children.error)}
                retryLabel={t('catalog:common.retry')}
                onRetry={() => void children.refetch()}
              />
            )}
            {children.data && (
              <>
                {children.data.items.length === 0 ? (
                  <p className='text-sm text-muted-foreground'>
                    {t('catalog:itemCategories.childrenEmpty')}
                  </p>
                ) : (
                  <ul className='divide-y divide-border-subtle text-sm'>
                    {children.data.items.map((child) => (
                      <li
                        key={child.uuid}
                        className='flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0'
                      >
                        <div className='min-w-0'>
                          <span className='font-medium text-foreground'>
                            {categoryLabel(child.pathstring, child.name)}
                          </span>
                          <span className='ms-2 text-xs text-muted-foreground tabular-nums'>
                            {t('catalog:itemCategories.metaCounts', {
                              items: child.itemCount.toLocaleString(locale),
                              children: child.childCount.toLocaleString(locale),
                            })}
                          </span>
                        </div>
                        <Button asChild size='icon' variant='ghost'>
                          <Link
                            {...organizationLocation(
                              organizationSlug,
                              branchUuid,
                              '/settings/item-categories/$categoryId',
                              { categoryId: child.uuid }
                            )}
                            aria-label={t(
                              'catalog:itemCategories.viewDetails',
                              {
                                name: categoryLabel(
                                  child.pathstring,
                                  child.name
                                ),
                              }
                            )}
                            title={t('catalog:common.details')}
                          >
                            <ArrowRightIcon size={16} aria-hidden='true' />
                          </Link>
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                {children.data.total > children.data.items.length && (
                  <p className='border-t border-border-subtle pt-3 text-xs text-muted-foreground tabular-nums'>
                    {t('catalog:itemCategories.childrenTruncated', {
                      shown: children.data.items.length.toLocaleString(locale),
                      total: children.data.total.toLocaleString(locale),
                    })}
                  </p>
                )}
              </>
            )}
          </SectionCard>
          <CategoryItems key={`items-${category.uuid}`} uuid={category.uuid} />
        </>
      )}
    </section>
  )
}
