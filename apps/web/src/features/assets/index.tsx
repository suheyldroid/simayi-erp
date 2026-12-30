import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { useOptionalBranch } from '@/lib/branch-boundary'
import { t } from '@/lib/i18n'
import { useOrganizationSlug } from '@/lib/organization-boundary'
import { organizationLocation } from '@/lib/organization-navigation'
import { organizationCacheScope } from '@/lib/tenant'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { assetApi, assetKeys, errorMessage } from './api'
import { AssetFormSheet } from './components/asset-form-sheet'
import type { Asset } from './model'

function AssetDetailsLink({ asset }: { asset: Asset }) {
  const branch = useOptionalBranch()
  const organizationSlug = useOrganizationSlug()
  return (
    <Button asChild size='icon' variant='ghost'>
      <Link
        {...organizationLocation(
          organizationSlug,
          branch?.branchUuid ?? null,
          '/assets/$assetId',
          { assetId: asset.uuid }
        )}
        aria-label={t('operations:assets.list.detailsLabel', {
          name: asset.name,
        })}
        title={t('operations:assets.list.details')}
      >
        <ArrowRightIcon size={16} aria-hidden='true' />
      </Link>
    </Button>
  )
}

function assetColumns(): SortableColumn<Asset>[] {
  return [
    {
      id: 'name',
      header: t('operations:assets.list.columns.name'),
      accessorFn: (row) => row.name,
      cell: ({ row }) => (
        <span className='font-medium'>{row.original.name}</span>
      ),
    },
    {
      id: 'description',
      header: t('operations:assets.list.columns.description'),
      accessorFn: (row) => row.description,
      cell: ({ row }) => (
        <span className='block max-w-xs truncate text-muted-foreground'>
          {row.original.description || '—'}
        </span>
      ),
    },
    {
      id: 'fields',
      header: t('operations:assets.list.columns.fields'),
      meta: { numeric: true },
      accessorFn: (row) => row.fields.length,
      cell: ({ row }) =>
        row.original.fields.length > 0
          ? t('operations:assets.list.fieldCount', {
              count: row.original.fields.length,
            })
          : t('operations:assets.list.noFields'),
    },
    {
      id: 'stock',
      header: t('operations:assets.list.columns.stock'),
      accessorFn: (row) => (row.hasStock ? 1 : 0),
      cell: ({ row }) => (
        <StatusBadge tone={row.original.hasStock ? 'positive' : 'neutral'}>
          {row.original.hasStock
            ? t('operations:assets.state.hasStock')
            : t('operations:assets.state.noStock')}
        </StatusBadge>
      ),
    },
    {
      id: 'actions',
      header: t('operations:assets.list.columns.actions'),
      enableSorting: false,
      cell: ({ row }) => <AssetDetailsLink asset={row.original} />,
    },
  ]
}

export function Assets() {
  const branch = useOptionalBranch()
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <AssetsDirectory key={branch?.branchUuid ?? 'company'} />
      </Main>
    </>
  )
}

function AssetsDirectory() {
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const columns = assetColumns()
  const scope = organizationCacheScope()
  const assets = useQuery({
    queryKey: assetKeys.catalogList(scope, page, pageSize, search),
    queryFn: () => assetApi.list({ page, pageSize, search }),
    placeholderData: keepPreviousData,
  })
  const data = assets.data

  return (
    <div className='space-y-6'>
      <PageHeader
        title={t('operations:assets.index.title')}
        description={t('operations:assets.index.description')}
        actions={
          <Button type='button' onClick={() => setCreating(true)}>
            {t('operations:assets.list.create')}
          </Button>
        }
      />
      {assets.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('operations:assets.list.loading')}
        </p>
      )}
      {assets.isError && (
        <PageErrorState
          message={errorMessage(assets.error)}
          retryLabel={t('operations:common.retry')}
          onRetry={() => void assets.refetch()}
        />
      )}
      <SortableDataTable
        data={data?.items ?? []}
        columns={columns}
        getRowId={(row) => row.uuid}
        caption={t('operations:assets.list.caption')}
        emptyMessage={
          search
            ? t('operations:assets.list.emptySearch')
            : data?.total
              ? t('operations:assets.list.emptyPage')
              : t('operations:assets.list.empty')
        }
        search={{
          label: t('operations:assets.list.searchLabel'),
          placeholder: t('operations:assets.list.searchPlaceholder'),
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
          loading: assets.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
      {creating && (
        <AssetFormSheet
          key='create'
          asset={null}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  )
}

export { PersonnelAssetsPanel } from './components/personnel-assets-panel'
