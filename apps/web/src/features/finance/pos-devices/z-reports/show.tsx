import { useState } from 'react'
import axios from 'axios'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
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
import { BranchInactiveNotice } from '@/components/layout/branch-gate'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import {
  DetailLoadingSkeleton,
  KeyValueGrid,
  KeyValueItem,
  MetricStrip,
  MetricTile,
  PageErrorState,
  PageHeader,
  SectionCard,
} from '@/components/layout/page-primitives'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { errorMessage, zReportsApi } from '../api'
import { ReportForm } from '../components/report-form'
import type { ZReport, ZReportInput } from '../model'

export function ZReportDetail() {
  const branch = useOptionalBranch()
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <ReportDetailBody branchUuid={branch?.branchUuid ?? null} />
      </Main>
    </>
  )
}

function ReportDetailBody({ branchUuid }: { branchUuid: string | null }) {
  const { deviceId, reportId } = useOrganizationResourceParams()
  const branchActive = useOptionalBranch()?.branch.active ?? false
  const organizationSlug = useOrganizationSlug()
  const client = useQueryClient()
  const scope = branchCacheScope(branchUuid)
  const deviceUuid = deviceId === undefined ? null : parseResourceUuid(deviceId)
  const reportUuid = reportId === undefined ? null : parseResourceUuid(reportId)
  const [editing, setEditing] = useState<ZReport | null>(null)
  const report = useQuery({
    queryKey: [
      'pos-devices',
      scope,
      branchUuid,
      'reports',
      'detail',
      deviceUuid,
      reportUuid,
    ],
    queryFn: () => {
      if (deviceUuid === null || reportUuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      return zReportsApi.get(branchUuid, deviceUuid, reportUuid)
    },
    enabled: deviceUuid !== null && reportUuid !== null,
  })
  const update = useMutation({
    mutationFn: (input: {
      body: ZReportInput
      version: number
      target: { deviceUuid: string; reportUuid: string }
      captured: CapturedBranchScope
      ui: CapturedBranchScope
    }) => {
      if (input.captured.branchUuid === null)
        throw new Error(t('operations:common.errors.branchRequired'))
      return zReportsApi.update(
        input.captured.branchUuid,
        input.target.deviceUuid,
        input.target.reportUuid,
        {
          ...input.body,
          version: input.version,
        }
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
      setEditing(null)
      toast.success(t('operations:zReports.detail.saved'))
    },
    onError: (caught, input) => {
      if (!isBranchScopeCurrent(input.ui)) return
      toast.error(errorMessage(caught))
    },
  })
  const detailStatus =
    report.error && axios.isAxiosError(report.error)
      ? report.error.response?.status
      : undefined
  const record = report.data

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
              {t('operations:zReports.detail.back')}
            </Link>
            {deviceUuid !== null && (
              <Link
                {...organizationLocation(
                  organizationSlug,
                  record?.branch.uuid ?? branchUuid,
                  '/finance/pos-devices/$deviceId/z-reports',
                  { deviceId: deviceUuid }
                )}
                className='text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
              >
                {t('operations:zReports.detail.allReports')}
              </Link>
            )}
          </div>
        }
        title={
          record && !report.isError
            ? record.reportNumber
            : t('operations:zReports.detail.title')
        }
        actions={
          record && !report.isError && branchActive ? (
            <Button
              type='button'
              onClick={() => {
                update.reset()
                setEditing(record)
              }}
            >
              {t('operations:zReports.detail.edit')}
            </Button>
          ) : null
        }
      />

      {!branchActive && <BranchInactiveNotice />}

      {(deviceUuid === null || reportUuid === null) && (
        <PageErrorState message={t('operations:zReports.detail.notFound')} />
      )}
      {deviceUuid !== null && reportUuid !== null && report.isPending && (
        <DetailLoadingSkeleton
          label={t('operations:zReports.detail.loading')}
        />
      )}
      {deviceUuid !== null &&
        reportUuid !== null &&
        report.isError &&
        detailStatus === 404 && (
          <PageErrorState message={t('operations:zReports.detail.notFound')} />
        )}
      {deviceUuid !== null &&
        reportUuid !== null &&
        report.isError &&
        detailStatus !== 404 && (
          <PageErrorState
            message={errorMessage(report.error)}
            retryLabel={t('operations:common.retry')}
            onRetry={() => void report.refetch()}
          />
        )}

      {record && !report.isError && (
        <>
          <MetricStrip columns={3}>
            <MetricTile
              emphasis
              label={t('operations:zReports.detail.fields.total')}
              value={`${record.totalAmount} TRY`}
            />
            <MetricTile
              label={t('operations:zReports.detail.fields.businessDate')}
              value={record.businessDate}
            />
            <MetricTile
              label={t('operations:zReports.detail.fields.device')}
              value={
                <Link
                  {...organizationLocation(
                    organizationSlug,
                    record.branch.uuid,
                    '/finance/pos-devices/$deviceId',
                    { deviceId: record.posDevice.uuid }
                  )}
                  className='text-lg font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                >
                  {record.posDevice.name}
                </Link>
              }
            />
          </MetricStrip>

          <SectionCard
            title={t('operations:zReports.detail.sectionTitle')}
            description={t('operations:zReports.detail.hint')}
          >
            <KeyValueGrid columns={3}>
              <KeyValueItem
                label={t('operations:zReports.detail.fields.reportNumber')}
                value={record.reportNumber}
                numeric
              />
              <KeyValueItem
                label={t('operations:zReports.detail.fields.branch')}
                value={record.branch.name}
              />
              <KeyValueItem
                label={t('operations:zReports.detail.fields.closed')}
                value={new Date(record.closedAt).toLocaleString(locale)}
                numeric
              />
              <KeyValueItem
                label={t('operations:zReports.detail.fields.batch')}
                value={
                  record.salesBatch ? (
                    <Link
                      {...organizationLocation(
                        organizationSlug,
                        record.branch.uuid,
                        '/sales/batches/$batchId',
                        { batchId: record.salesBatch.uuid }
                      )}
                      className='text-primary underline underline-offset-4 hover:text-primary-hover focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                    >
                      {record.salesBatch.reference || record.salesBatch.uuid}
                    </Link>
                  ) : (
                    t('operations:zReports.detail.noBatch')
                  )
                }
              />
              <KeyValueItem
                label={t('operations:zReports.detail.fields.version')}
                value={record.version}
                numeric
              />
              <KeyValueItem
                label={t('operations:zReports.detail.fields.created')}
                value={new Date(record.createdAt).toLocaleString(locale)}
                numeric
              />
              <KeyValueItem
                label={t('operations:zReports.detail.fields.updated')}
                value={new Date(record.updatedAt).toLocaleString(locale)}
                numeric
              />
              <KeyValueItem
                spanFull
                label={t('operations:zReports.detail.fields.note')}
                value={record.note || '—'}
              />
            </KeyValueGrid>
          </SectionCard>
        </>
      )}
      {editing &&
        branchActive &&
        editing.uuid === reportUuid &&
        editing.posDevice.uuid === deviceUuid && (
          <ReportForm
            key={`${editing.branch.uuid}:${editing.uuid}`}
            report={editing}
            branchUuid={editing.branch.uuid}
            branchName={editing.branch.name}
            pending={update.isPending}
            error={update.error}
            onClose={() => setEditing(null)}
            onSubmit={(body) =>
              update.mutate({
                body,
                version: editing.version,
                target: {
                  deviceUuid: editing.posDevice.uuid,
                  reportUuid: editing.uuid,
                },
                captured: captureBranchScope(editing.branch.uuid),
                ui: captureBranchScope(branchUuid),
              })
            }
          />
        )}
    </>
  )
}
