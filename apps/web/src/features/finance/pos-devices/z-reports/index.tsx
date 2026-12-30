import { useMemo, useState } from 'react'
import axios from 'axios'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { toast } from 'sonner'
import { useOptionalBranch } from '@/lib/branch-boundary'
import {
  branchCacheScope,
  captureBranchScope,
  isBranchScopeCurrent,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { locale, t } from '@/lib/i18n'
import { useOrganizationSlug } from '@/lib/organization-boundary'
import {
  organizationLocation,
  useOrganizationResourceParams,
} from '@/lib/organization-navigation'
import { parseResourceUuid } from '@/lib/resource-uuid'
import { Button } from '@/components/ui/button'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { BranchInactiveNotice } from '@/components/layout/branch-gate'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import {
  DetailLoadingSkeleton,
  PageErrorState,
  PageHeader,
} from '@/components/layout/page-primitives'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { errorMessage, posDevicesApi, zReportsApi } from '../api'
import { ReportForm } from '../components/report-form'
import type { ZReport, ZReportInput } from '../model'

function reportColumns(organizationSlug: string): SortableColumn<ZReport>[] {
  return [
    {
      id: 'number',
      header: t('operations:zReports.list.columns.report'),
      accessorFn: (report) => report.reportNumber,
      cell: ({ getValue }) => (
        <span className='font-medium tabular-nums'>
          {String(getValue() ?? '')}
        </span>
      ),
    },
    {
      id: 'businessDate',
      header: t('operations:zReports.list.columns.businessDate'),
      accessorFn: (report) => report.businessDate,
      cell: ({ getValue }) => (
        <span className='tabular-nums'>{String(getValue() ?? '')}</span>
      ),
    },
    {
      id: 'closedAt',
      header: t('operations:zReports.list.columns.closed'),
      accessorFn: (report) => new Date(report.closedAt).getTime(),
      cell: ({ row }) => (
        <span className='text-muted-foreground tabular-nums'>
          {new Date(row.original.closedAt).toLocaleString(locale)}
        </span>
      ),
    },
    {
      id: 'amount',
      header: t('operations:zReports.list.columns.total'),
      meta: { numeric: true },
      enableSorting: false,
      accessorFn: (report) => report.totalAmount,
      cell: ({ row }) => (
        <span className='font-medium tabular-nums'>
          {row.original.totalAmount} TRY
        </span>
      ),
    },
    {
      id: 'batch',
      header: t('operations:zReports.list.columns.batch'),
      accessorFn: (report) =>
        report.salesBatch?.reference || report.salesBatch?.uuid || '',
      cell: ({ getValue }) => String(getValue() ?? '') || '—',
    },
    {
      id: 'actions',
      header: t('operations:zReports.list.columns.actions'),
      enableSorting: false,
      cell: ({ row }) => (
        <Button asChild size='icon' variant='ghost'>
          <Link
            {...organizationLocation(
              organizationSlug,
              row.original.branch.uuid,
              '/finance/pos-devices/$deviceId/z-reports/$reportId',
              {
                deviceId: row.original.posDevice.uuid,
                reportId: row.original.uuid,
              }
            )}
            aria-label={t('operations:zReports.list.detailsLabel', {
              report: row.original.reportNumber,
            })}
            title={t('operations:zReports.list.details')}
          >
            <ArrowRightIcon size={16} aria-hidden='true' />
          </Link>
        </Button>
      ),
    },
  ]
}

export function ZReportsPage() {
  const branch = useOptionalBranch()
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <ZReportsBody branchUuid={branch?.branchUuid ?? null} />
      </Main>
    </>
  )
}

function ZReportsBody({ branchUuid }: { branchUuid: string | null }) {
  const { deviceId } = useOrganizationResourceParams()
  const branch = useOptionalBranch()
  const branchActive = branch?.branch.active ?? false
  const organizationSlug = useOrganizationSlug()
  const client = useQueryClient()
  const scope = branchCacheScope(branchUuid)
  const deviceUuid = deviceId === undefined ? null : parseResourceUuid(deviceId)
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const columns = useMemo(
    () => reportColumns(organizationSlug),
    [organizationSlug]
  )
  const device = useQuery({
    queryKey: ['pos-devices', scope, branchUuid, 'detail', deviceUuid],
    queryFn: () => {
      if (deviceUuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      return posDevicesApi.get(branchUuid, deviceUuid)
    },
    enabled: deviceUuid !== null,
  })
  const reports = useQuery({
    queryKey: [
      'pos-devices',
      scope,
      branchUuid,
      'reports',
      'list',
      deviceUuid,
      page,
      pageSize,
      search,
    ],
    queryFn: () => {
      if (deviceUuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      return zReportsApi.list({
        branchUuid,
        page,
        search,
        pageSize,
        posDeviceUuid: deviceUuid,
      })
    },
    placeholderData: keepPreviousData,
    enabled: deviceUuid !== null,
  })
  const create = useMutation({
    mutationFn: (input: {
      body: ZReportInput
      deviceUuid: string
      captured: CapturedBranchScope
      ui: CapturedBranchScope
    }) => {
      if (input.captured.branchUuid === null)
        throw new Error(t('operations:common.errors.branchRequired'))
      return zReportsApi.create(
        input.captured.branchUuid,
        input.deviceUuid,
        input.body
      )
    },
    onSuccess: async (_report, input) => {
      await Promise.all([
        client.invalidateQueries({
          queryKey: ['pos-devices', input.captured.scope],
        }),
        client.invalidateQueries({
          queryKey: ['pos-devices', input.captured.companyScope],
        }),
      ])
      if (!isBranchScopeCurrent(input.ui)) return
      setCreating(false)
      toast.success(t('operations:zReports.list.created'))
    },
    onError: (caught, input) => {
      if (!isBranchScopeCurrent(input.ui)) return
      toast.error(errorMessage(caught))
    },
  })
  const detailStatus =
    device.error && axios.isAxiosError(device.error)
      ? device.error.response?.status
      : undefined
  const record = device.data
  const data = reports.data

  return (
    <>
      <PageHeader
        back={
          <div className='flex flex-wrap items-center gap-4'>
            <Link
              {...organizationLocation(
                organizationSlug,
                branchUuid,
                '/finance/pos-devices'
              )}
              className='inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
            >
              <ArrowLeftIcon size={14} aria-hidden='true' />
              {t('operations:zReports.list.back')}
            </Link>
            {deviceUuid !== null && (
              <Link
                {...organizationLocation(
                  organizationSlug,
                  record?.branch.uuid ?? branchUuid,
                  '/finance/pos-devices/$deviceId',
                  { deviceId: deviceUuid }
                )}
                className='text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
              >
                {t('operations:zReports.list.device')}
              </Link>
            )}
          </div>
        }
        title={
          record && !device.isError
            ? t('operations:zReports.list.titleWithDevice', {
                device: record.name,
              })
            : t('operations:zReports.list.title')
        }
        description={t('operations:zReports.list.description')}
        actions={
          record && !device.isError && branchActive ? (
            <Button
              type='button'
              onClick={() => {
                create.reset()
                setCreating(true)
              }}
            >
              {t('operations:zReports.list.create')}
            </Button>
          ) : null
        }
      />

      {!branchActive && <BranchInactiveNotice />}

      {deviceUuid === null && (
        <PageErrorState
          message={t('operations:zReports.list.deviceNotFound')}
        />
      )}
      {deviceUuid !== null && device.isPending && (
        <DetailLoadingSkeleton
          label={t('operations:zReports.list.loadingDevice')}
        />
      )}
      {deviceUuid !== null && device.isError && detailStatus === 404 && (
        <PageErrorState
          message={t('operations:zReports.list.deviceNotFound')}
        />
      )}
      {deviceUuid !== null && device.isError && detailStatus !== 404 && (
        <PageErrorState
          message={errorMessage(device.error)}
          retryLabel={t('operations:common.retry')}
          onRetry={() => void device.refetch()}
        />
      )}

      {record && !device.isError && (
        <div className='space-y-5'>
          {reports.isPending && (
            <p role='status' className='text-sm text-muted-foreground'>
              {t('operations:zReports.list.loading')}
            </p>
          )}
          {reports.isError && (
            <PageErrorState
              message={errorMessage(reports.error)}
              retryLabel={t('operations:common.retry')}
              onRetry={() => void reports.refetch()}
            />
          )}
          <SortableDataTable
            data={data?.items ?? []}
            columns={columns}
            getRowId={(report) => report.uuid}
            caption={t('operations:zReports.list.caption', {
              device: record.name,
            })}
            emptyMessage={
              search
                ? t('operations:zReports.list.emptySearch')
                : data?.total
                  ? t('operations:zReports.list.emptyPage')
                  : t('operations:zReports.list.empty')
            }
            search={{
              label: t('operations:zReports.list.searchLabel'),
              placeholder: t('operations:zReports.list.searchPlaceholder'),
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
              loading: reports.isFetching,
              onPageChange: setPage,
              onPageSizeChange: setPageSize,
            }}
          />
        </div>
      )}
      {creating &&
        branchActive &&
        deviceUuid !== null &&
        record !== undefined && (
          <ReportForm
            key={`${record.branch.uuid}:${deviceUuid}`}
            report='new'
            branchUuid={record.branch.uuid}
            branchName={record.branch.name}
            pending={create.isPending}
            error={create.error}
            onClose={() => setCreating(false)}
            onSubmit={(body) =>
              create.mutate({
                body,
                deviceUuid,
                captured: captureBranchScope(record.branch.uuid),
                ui: captureBranchScope(branchUuid),
              })
            }
          />
        )}
    </>
  )
}
