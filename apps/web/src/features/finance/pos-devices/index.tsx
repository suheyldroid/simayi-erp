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
import { useOptionalBranch, type BranchContext } from '@/lib/branch-boundary'
import {
  branchCacheScope,
  branchCacheScopeFor,
  captureBranchScope,
  isBranchScopeCurrent,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { locale, t } from '@/lib/i18n'
import { useOrganizationSlug } from '@/lib/organization-boundary'
import { organizationLocation } from '@/lib/organization-navigation'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { BranchInactiveNotice } from '@/components/layout/branch-gate'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { errorMessage, posDevicesApi } from './api'
import { DeviceForm } from './components/device-form'
import type { PosDevice, PosDeviceInput } from './model'

function deviceColumns(
  organizationSlug: string,
  companyMode: boolean
): SortableColumn<PosDevice>[] {
  return [
    {
      id: 'name',
      header: t('operations:posDevices.list.columns.name'),
      accessorFn: (device) => device.name,
      cell: ({ getValue }) => (
        <span className='font-medium'>{String(getValue() ?? '')}</span>
      ),
    },
    ...(companyMode
      ? [
          {
            id: 'branch',
            header: t('operations:posDevices.list.columns.branch'),
            accessorFn: (device: PosDevice) => device.branch.name,
            cell: ({ row }: { row: { original: PosDevice } }) =>
              row.original.branch.name,
          } satisfies SortableColumn<PosDevice>,
        ]
      : []),
    {
      id: 'bank',
      header: t('operations:posDevices.list.columns.bank'),
      accessorFn: (device) => device.bankName,
      cell: ({ getValue }) => String(getValue() ?? ''),
    },
    {
      id: 'terminal',
      header: t('operations:posDevices.list.columns.terminalId'),
      accessorFn: (device) => device.terminalId,
      cell: ({ getValue }) => (
        <span className='tabular-nums'>{String(getValue() ?? '')}</span>
      ),
    },
    {
      id: 'state',
      header: t('operations:posDevices.list.columns.state'),
      accessorFn: (device) =>
        device.active
          ? t('operations:posDevices.state.active')
          : t('operations:posDevices.state.inactive'),
      cell: ({ row }) => (
        <StatusBadge tone={row.original.active ? 'positive' : 'neutral'}>
          {row.original.active
            ? t('operations:posDevices.state.active')
            : t('operations:posDevices.state.inactive')}
        </StatusBadge>
      ),
    },
    {
      id: 'updated',
      header: t('operations:posDevices.list.columns.updated'),
      accessorFn: (device) => new Date(device.updatedAt).getTime(),
      cell: ({ row }) => (
        <span className='text-muted-foreground tabular-nums'>
          {new Date(row.original.updatedAt).toLocaleString(locale)}
        </span>
      ),
    },
    {
      id: 'actions',
      header: t('operations:posDevices.list.columns.actions'),
      enableSorting: false,
      cell: ({ row }) => (
        <Button asChild size='icon' variant='ghost'>
          <Link
            {...organizationLocation(
              organizationSlug,
              row.original.branch.uuid,
              '/finance/pos-devices/$deviceId',
              { deviceId: row.original.uuid }
            )}
            aria-label={t('operations:posDevices.list.detailsLabel', {
              name: row.original.name,
            })}
            title={t('operations:posDevices.list.details')}
          >
            <ArrowRightIcon size={16} aria-hidden='true' />
          </Link>
        </Button>
      ),
    },
  ]
}

/**
 * Company context lists every branch's devices; a branch path lists exactly
 * its own. A company page creates into a branch picked in the form; a branch
 * page creates into its own active branch. Every row link opens the owning
 * branch path.
 */
export function PosDevicesPage() {
  const branch = useOptionalBranch()
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <PosDeviceDirectory branch={branch} />
      </Main>
    </>
  )
}

function PosDeviceDirectory({ branch }: { branch: BranchContext | null }) {
  const organizationSlug = useOrganizationSlug()
  const client = useQueryClient()
  const branchUuid = branch?.branchUuid ?? null
  const companyMode = branchUuid === null
  const scope = branchCacheScope(branchUuid)
  const writable = branch === null || branch.branch.active
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const [createCapture, setCreateCapture] =
    useState<CapturedBranchScope | null>(null)
  const columns = useMemo(
    () => deviceColumns(organizationSlug, companyMode),
    [organizationSlug, companyMode]
  )
  const devices = useQuery({
    queryKey: [
      'pos-devices',
      scope,
      branchUuid,
      'list',
      page,
      pageSize,
      search,
    ],
    queryFn: () => posDevicesApi.list({ branchUuid, page, search, pageSize }),
    placeholderData: keepPreviousData,
  })
  const create = useMutation({
    mutationFn: (input: {
      body: PosDeviceInput
      branchUuid: string
      captured: CapturedBranchScope
    }) => posDevicesApi.create(input.branchUuid, input.body),
    onSuccess: async (_device, input) => {
      const destinationScope = branchCacheScopeFor(
        input.captured.organizationScope,
        input.branchUuid
      )
      await Promise.all([
        client.invalidateQueries({
          queryKey: ['pos-devices', destinationScope],
        }),
        client.invalidateQueries({
          queryKey: ['pos-devices', input.captured.companyScope],
        }),
      ])
      if (!isBranchScopeCurrent(input.captured)) return
      setCreateCapture(null)
      toast.success(t('operations:posDevices.list.created'))
    },
    onError: (caught, input) => {
      if (!isBranchScopeCurrent(input.captured)) return
      toast.error(errorMessage(caught))
    },
  })
  const data = devices.data

  return (
    <div className='space-y-6'>
      <PageHeader
        title={t('operations:posDevices.index.title')}
        description={
          companyMode
            ? t('operations:posDevices.index.companyDescription')
            : t('operations:posDevices.index.description')
        }
        actions={
          <Button
            type='button'
            disabled={!writable}
            onClick={() => {
              create.reset()
              setCreateCapture(captureBranchScope(branchUuid))
            }}
          >
            {t('operations:posDevices.list.create')}
          </Button>
        }
      />
      {branch !== null && !branch.branch.active && (
        <BranchInactiveNotice branchName={branch.branch.name} />
      )}
      {devices.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('operations:posDevices.list.loading')}
        </p>
      )}
      {devices.isError && (
        <PageErrorState
          message={errorMessage(devices.error)}
          retryLabel={t('operations:common.retry')}
          onRetry={() => void devices.refetch()}
        />
      )}
      <SortableDataTable
        data={data?.items ?? []}
        columns={columns}
        getRowId={(device) => device.uuid}
        caption={
          companyMode
            ? t('operations:posDevices.list.captionCompany')
            : t('operations:posDevices.list.caption', {
                branch: branch?.branch.name ?? '',
              })
        }
        emptyMessage={
          search
            ? t('operations:posDevices.list.emptySearch')
            : data?.total
              ? t('operations:posDevices.list.emptyPage')
              : companyMode
                ? t('operations:posDevices.list.emptyCompany')
                : t('operations:posDevices.list.empty')
        }
        search={{
          label: t('operations:posDevices.list.searchLabel'),
          placeholder: t('operations:posDevices.list.searchPlaceholder'),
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
          loading: devices.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
      {createCapture !== null && (
        <DeviceForm
          device='new'
          fixedBranch={
            branch === null
              ? null
              : {
                  uuid: branch.branchUuid,
                  name: branch.branch.name,
                  active: branch.branch.active,
                }
          }
          pending={create.isPending}
          error={create.error}
          onClose={() => {
            setCreateCapture(null)
            create.reset()
          }}
          onTargetChange={() => create.reset()}
          onSubmit={({ body, branchUuid: destination }) =>
            create.mutate({
              body,
              branchUuid: destination,
              captured: createCapture,
            })
          }
        />
      )}
    </div>
  )
}
