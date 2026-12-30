import { useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { t } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { errorMessage, unitApi } from './api'
import { UnitForm } from './components/unit-form'
import type { Unit } from './model'

const PAGE_SIZE = 20

type Status = 'all' | 'active' | 'inactive'

export function Units() {
  return <UnitDirectory />
}

function CreateUnitAction() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type='button' onClick={() => setOpen(true)}>
        {t('catalog:units.new')}
      </Button>
      <UnitForm
        draft={open ? { mode: 'create' } : null}
        canSubmit={open}
        onOpenChange={setOpen}
        onSaved={(saved) => {
          void navigate({
            to: '/settings/system/units/$unitId',
            params: { unitId: saved.uuid },
          })
        }}
      />
    </>
  )
}

function UnitDirectory() {
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<Status>('all')
  const units = useQuery({
    queryKey: ['unit', 'list', page, pageSize, search, status],
    queryFn: () =>
      unitApi.units({
        page,
        search,
        limit: pageSize,
        ...(status === 'all' ? {} : { active: status === 'active' }),
      }),
    placeholderData: keepPreviousData,
  })
  const columns = useMemo<SortableColumn<Unit>[]>(
    () => [
      {
        id: 'name',
        header: t('catalog:units.fields.name'),
        accessorFn: (unit) => unit.name,
        cell: ({ getValue }) => (
          <span className='font-medium text-foreground'>
            {String(getValue() ?? '')}
          </span>
        ),
      },
      {
        id: 'code',
        header: t('catalog:units.fields.code'),
        accessorFn: (unit) => unit.code,
        cell: ({ getValue }) => String(getValue() ?? ''),
      },
      {
        id: 'divisible',
        header: t('catalog:units.fields.divisible'),
        accessorFn: (unit) =>
          unit.divisible
            ? t('catalog:units.divisibleYes')
            : t('catalog:units.divisibleNo'),
        cell: ({ row }) => (
          <StatusBadge tone={row.original.divisible ? 'info' : 'neutral'}>
            {row.original.divisible
              ? t('catalog:units.divisibleYes')
              : t('catalog:units.divisibleNo')}
          </StatusBadge>
        ),
      },
      {
        id: 'status',
        header: t('catalog:units.fields.status'),
        accessorFn: (unit) =>
          unit.active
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
              to='/settings/system/units/$unitId'
              params={{ unitId: row.original.uuid }}
              aria-label={t('catalog:units.viewDetails', {
                name: row.original.name,
                code: row.original.code,
              })}
              title={t('catalog:common.details')}
            >
              <ArrowRightIcon size={16} aria-hidden='true' />
            </Link>
          </Button>
        ),
      },
    ],
    []
  )
  return (
    <section className='space-y-6'>
      <PageHeader
        as='h2'
        title={t('catalog:units.title')}
        description={t('catalog:units.description')}
        actions={<CreateUnitAction />}
      />
      {units.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('catalog:units.loading')}
        </p>
      )}
      {units.isError && (
        <PageErrorState
          message={errorMessage(units.error)}
          retryLabel={t('catalog:common.retry')}
          onRetry={() => void units.refetch()}
        />
      )}
      <SortableDataTable
        data={units.data?.items ?? []}
        columns={columns}
        getRowId={(unit) => unit.uuid}
        caption={t('catalog:units.caption')}
        emptyMessage={t('catalog:units.empty')}
        search={{
          label: t('catalog:units.searchLabel'),
          placeholder: t('catalog:units.searchPlaceholder'),
          value: search,
          onChange: (value) => {
            setSearch(value)
            setPage(0)
          },
        }}
        filter={{
          active: status !== 'all',
          onReset: () => {
            setStatus('all')
            setPage(0)
          },
          children: (
            <Select
              value={status}
              onValueChange={(value) => {
                if (
                  value === 'all' ||
                  value === 'active' ||
                  value === 'inactive'
                ) {
                  setStatus(value)
                  setPage(0)
                }
              }}
            >
              <SelectTrigger
                className='w-full'
                aria-label={t('catalog:units.statusLabel')}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='all'>
                  {t('catalog:units.statusAll')}
                </SelectItem>
                <SelectItem value='active'>
                  {t('catalog:common.active')}
                </SelectItem>
                <SelectItem value='inactive'>
                  {t('catalog:common.inactive')}
                </SelectItem>
              </SelectContent>
            </Select>
          ),
        }}
        pagination={{
          pageIndex: page,
          pageSize,
          total: units.data?.total ?? 0,
          loading: units.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
    </section>
  )
}
