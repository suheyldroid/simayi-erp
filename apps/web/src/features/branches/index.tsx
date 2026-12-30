import { useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { useOptionalBranch } from '@/lib/branch-boundary'
import { t } from '@/lib/i18n'
import { useOrganizationSlug } from '@/lib/organization-boundary'
import { organizationLocation } from '@/lib/organization-navigation'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { branchesListQueryOptions, errorMessage } from './api'
import { BranchForm } from './components/branch-form'
import type { Branch } from './model'

const PAGE_SIZE = 20

export function Branches() {
  return <BranchDirectory />
}

function CreateBranchAction() {
  const navigate = useNavigate()
  const organizationSlug = useOrganizationSlug()
  const branchUuid = useOptionalBranch()?.branchUuid ?? null
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type='button' onClick={() => setOpen(true)}>
        {t('catalog:branches.new')}
      </Button>
      <BranchForm
        draft={open ? { mode: 'create' } : null}
        canSubmit={open}
        onOpenChange={setOpen}
        onSaved={(saved) => {
          void navigate(
            organizationLocation(
              organizationSlug,
              branchUuid,
              '/settings/branches/$branchId',
              { branchId: saved.uuid }
            )
          )
        }}
      />
    </>
  )
}

function BranchDirectory() {
  const organizationSlug = useOrganizationSlug()
  const branchUuid = useOptionalBranch()?.branchUuid ?? null
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [search, setSearch] = useState('')
  const branches = useQuery({
    ...branchesListQueryOptions({ page, search, limit: pageSize }),
    placeholderData: keepPreviousData,
  })
  const columns = useMemo<SortableColumn<Branch>[]>(
    () => [
      {
        id: 'name',
        header: t('catalog:common.name'),
        accessorFn: (branch) => branch.name,
        cell: ({ getValue }) => (
          <span className='font-medium text-foreground'>
            {String(getValue() ?? '')}
          </span>
        ),
      },
      {
        id: 'status',
        header: t('catalog:common.status'),
        accessorFn: (branch) =>
          branch.active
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
        id: 'version',
        header: t('catalog:common.version'),
        accessorFn: (branch) => branch.version,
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
                '/settings/branches/$branchId',
                { branchId: row.original.uuid }
              )}
              aria-label={t('catalog:branches.viewDetails', {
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
    [organizationSlug, branchUuid]
  )
  return (
    <section className='space-y-6'>
      <PageHeader
        as='h2'
        title={t('catalog:branches.title')}
        description={t('catalog:branches.description')}
        actions={<CreateBranchAction />}
      />
      {branches.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('catalog:branches.loading')}
        </p>
      )}
      {branches.isError && (
        <PageErrorState
          message={errorMessage(branches.error)}
          retryLabel={t('catalog:common.retry')}
          onRetry={() => void branches.refetch()}
        />
      )}
      <SortableDataTable
        data={branches.data?.items ?? []}
        columns={columns}
        getRowId={(branch) => branch.uuid}
        caption={t('catalog:branches.caption')}
        emptyMessage={t('catalog:branches.empty')}
        search={{
          label: t('catalog:branches.searchLabel'),
          placeholder: t('catalog:branches.searchPlaceholder'),
          value: search,
          onChange: (value) => {
            setSearch(value)
            setPage(0)
          },
        }}
        pagination={{
          pageIndex: page,
          pageSize,
          total: branches.data?.total ?? 0,
          loading: branches.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
    </section>
  )
}
