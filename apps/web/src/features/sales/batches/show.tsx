import { useState } from 'react'
import axios from 'axios'
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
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
import { invalidateBranchStockCaches } from '@/lib/item-stock-cache'
import {
  useOrganizationBoundary,
  useOrganizationSlug,
} from '@/lib/organization-boundary'
import {
  organizationLocation,
  useOrganizationResourceParams,
} from '@/lib/organization-navigation'
import { parseResourceUuid } from '@/lib/resource-uuid'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ConfirmDialog } from '@/components/confirm-dialog'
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
import { BatchZReports } from '@/features/finance/pos-devices/components/batch-reports'
import { batchRowProblems, errorMessage, salesBatchesApi } from './api'
import { BatchMapping } from './components/batch-mapping'
import { batchIssueLabel, type BatchIssue } from './issue-labels'
import {
  batchStatusLabel,
  batchStatusTone,
  type BatchPatch,
  type BatchPreview,
  type BatchPreviewRow,
} from './model'

async function refreshBatchCaches(
  client: QueryClient,
  captured: CapturedBranchScope,
  organizationId: string
) {
  // Company aggregate of the same organization: processing records sales, so
  // the company index goes stale with the branch.
  await Promise.all([
    client.invalidateQueries({ queryKey: ['sales', captured.scope] }),
    client.invalidateQueries({ queryKey: ['sales', captured.companyScope] }),
    invalidateBranchStockCaches(client, captured),
    client.invalidateQueries({
      queryKey: [
        'dashboard',
        'builder',
        'organization',
        organizationId,
        captured.organizationScope,
      ],
      predicate: ({ queryKey }) =>
        queryKey[7] === 'data' &&
        (queryKey[6] === captured.scope ||
          queryKey[6] === captured.companyScope),
    }),
  ])
}

export function SalesBatchDetail() {
  const { batchId } = useOrganizationResourceParams()
  const uuid = batchId === undefined ? null : parseResourceUuid(batchId)
  return <SalesBatchDetailView key={uuid ?? 'invalid'} uuid={uuid} />
}

function SalesBatchDetailView({ uuid }: { uuid: string | null }) {
  const branch = useOptionalBranch()
  const organizationSlug = useOrganizationSlug()
  const { organizationId } = useOrganizationBoundary()
  const client = useQueryClient()
  const navigate = useNavigate()
  const branchUuid = branch?.branchUuid ?? null
  const scopeKey = branchCacheScope(branchUuid)
  const writable = branch?.branch.active ?? false
  const [mappingOpen, setMappingOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [exclusionEdits, setExclusionEdits] = useState<number[] | null>(null)
  // Preview snapshot the last process rejection belongs to.
  const [rejectedPreviewAt, setRejectedPreviewAt] = useState<number | null>(
    null
  )

  const batch = useQuery({
    queryKey: ['sales', scopeKey, 'batches', 'detail', uuid, branchUuid],
    queryFn: () => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      return salesBatchesApi.get(branchUuid, uuid)
    },
    enabled: uuid !== null,
  })
  const preview = useQuery({
    queryKey: ['sales', scopeKey, 'batches', 'preview', uuid, branchUuid],
    queryFn: () => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      if (branchUuid === null)
        throw new Error(t('operations:common.errors.branchRequired'))
      return salesBatchesApi.preview(branchUuid, uuid)
    },
    enabled: branchUuid !== null && uuid !== null && batch.data?.status === 10,
  })
  const save = useMutation({
    mutationFn: (input: {
      patch: BatchPatch
      captured: CapturedBranchScope
    }) => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      if (input.captured.branchUuid === null)
        throw new Error(t('operations:common.errors.branchRequired'))
      return salesBatchesApi.update(
        input.captured.branchUuid,
        uuid,
        input.patch
      )
    },
    onSuccess: async (_batch, input) => {
      await refreshBatchCaches(client, input.captured, organizationId)
      if (!isBranchScopeCurrent(input.captured)) return
      // A corrected configuration invalidates the previous process rejection.
      process.reset()
      setRejectedPreviewAt(null)
      setMappingOpen(false)
      toast.success(t('operations:batches.detail.configSaved'))
    },
    onError: (caught, input) => {
      if (!isBranchScopeCurrent(input.captured)) return
      toast.error(errorMessage(caught))
    },
  })
  const saveExclusions = useMutation({
    mutationFn: (input: { rows: number[]; captured: CapturedBranchScope }) => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      if (input.captured.branchUuid === null)
        throw new Error(t('operations:common.errors.branchRequired'))
      return salesBatchesApi.update(input.captured.branchUuid, uuid, {
        excludedRows: input.rows,
      })
    },
    onSuccess: async (_batch, input) => {
      await refreshBatchCaches(client, input.captured, organizationId)
      if (!isBranchScopeCurrent(input.captured)) return
      // A corrected exclusion set invalidates the previous process rejection.
      process.reset()
      setRejectedPreviewAt(null)
      setExclusionEdits(null)
      toast.success(t('operations:batches.detail.exclusionsSaved'))
    },
    onError: (caught, input) => {
      if (!isBranchScopeCurrent(input.captured)) return
      toast.error(errorMessage(caught))
    },
  })
  const process = useMutation({
    mutationFn: (input: { captured: CapturedBranchScope }) => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      if (input.captured.branchUuid === null)
        throw new Error(t('operations:common.errors.branchRequired'))
      return salesBatchesApi.process(input.captured.branchUuid, uuid)
    },
    onSuccess: async (_batch, input) => {
      await refreshBatchCaches(client, input.captured, organizationId)
      if (!isBranchScopeCurrent(input.captured)) return
      toast.success(t('operations:batches.detail.processed'))
    },
    onError: (caught, input) => {
      if (!isBranchScopeCurrent(input.captured)) return
      // Tie the rejected rows to the preview they were rejected against, so a
      // refetched preview supersedes them instead of keeping stale issues.
      setRejectedPreviewAt(preview.dataUpdatedAt)
      toast.error(errorMessage(caught))
    },
  })
  const destroy = useMutation({
    mutationFn: (input: { captured: CapturedBranchScope }) => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      if (input.captured.branchUuid === null)
        throw new Error(t('operations:common.errors.branchRequired'))
      return salesBatchesApi.destroy(input.captured.branchUuid, uuid)
    },
    onSuccess: async (_batch, input) => {
      await refreshBatchCaches(client, input.captured, organizationId)
      if (!isBranchScopeCurrent(input.captured)) return
      setDeleteOpen(false)
      toast.success(t('operations:batches.detail.deleted'))
      await navigate(
        organizationLocation(
          organizationSlug,
          input.captured.branchUuid,
          '/sales/batches'
        )
      )
    },
    onError: (caught, input) => {
      if (!isBranchScopeCurrent(input.captured)) return
      toast.error(errorMessage(caught))
    },
  })
  const download = useMutation({
    mutationFn: (input: { captured: CapturedBranchScope }) => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      return salesBatchesApi.download(input.captured.branchUuid, uuid)
    },
    onSuccess: ({ blob, fileName }, input) => {
      if (!isBranchScopeCurrent(input.captured)) return
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = fileName
      anchor.click()
      URL.revokeObjectURL(url)
    },
    onError: (caught, input) => {
      if (!isBranchScopeCurrent(input.captured)) return
      toast.error(errorMessage(caught))
    },
  })

  const detailStatus =
    batch.error && axios.isAxiosError(batch.error)
      ? batch.error.response?.status
      : undefined
  const record = batch.data
  const analysis = preview.data
  // Process rejections belong in the matching row's issue cell, not a second
  // list above the table. They stay only while the preview they were computed
  // against is still the current one; a refetched preview supersedes them.
  const problems =
    rejectedPreviewAt !== null && rejectedPreviewAt === preview.dataUpdatedAt
      ? batchRowProblems(process.error)
      : []
  const processProblems = new Map(
    problems.map((problem) => [problem.row, problem.issues] as const)
  )
  const isDraft = record?.status === 10
  const excluded = exclusionEdits ?? analysis?.excludedRows ?? []
  const exclusionsDirty =
    exclusionEdits !== null &&
    analysis !== undefined &&
    JSON.stringify(exclusionEdits) !== JSON.stringify(analysis.excludedRows)

  function toggleExcluded(row: number, checked: boolean) {
    setExclusionEdits((current) => {
      const base = current ?? analysis?.excludedRows ?? []
      return checked
        ? [...new Set([...base, row])].sort((left, right) => left - right)
        : base.filter((value) => value !== row)
    })
  }

  const backLinks = (
    <div className='flex flex-wrap items-center gap-4'>
      <Link
        {...organizationLocation(
          organizationSlug,
          branchUuid,
          '/sales/batches'
        )}
        className='inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
      >
        <ArrowLeftIcon size={14} aria-hidden='true' />
        <span>{t('operations:batches.detail.allBatches')}</span>
      </Link>
      <span aria-hidden='true' className='text-muted-foreground/40'>
        /
      </span>
      <Link
        {...organizationLocation(organizationSlug, branchUuid, '/sales')}
        className='text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
      >
        {t('operations:batches.detail.backToSales')}
      </Link>
    </div>
  )

  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <PageHeader
          back={backLinks}
          title={
            record && !batch.isError
              ? t('operations:batches.detail.titleWithReference', {
                  reference: record.reference || record.referenceInt,
                })
              : t('operations:batches.detail.title')
          }
          badge={
            record && !batch.isError ? (
              <StatusBadge tone={batchStatusTone(record.status)}>
                {batchStatusLabel(record.status)}
              </StatusBadge>
            ) : undefined
          }
          description={
            record && !batch.isError ? record.sourceFileName : undefined
          }
          actions={
            record && !batch.isError ? (
              <>
                {isDraft && (
                  <Button
                    type='button'
                    disabled={
                      !writable ||
                      process.isPending ||
                      saveExclusions.isPending ||
                      analysis === undefined ||
                      !analysis.configured ||
                      analysis.blockingIssueCount > 0 ||
                      exclusionsDirty
                    }
                    onClick={() =>
                      process.mutate({
                        captured: captureBranchScope(branchUuid),
                      })
                    }
                  >
                    {process.isPending
                      ? t('operations:batches.detail.processing')
                      : t('operations:batches.detail.process')}
                  </Button>
                )}
                {isDraft && (
                  <Button
                    type='button'
                    variant='outline'
                    disabled={!writable || analysis === undefined}
                    onClick={() => setMappingOpen(true)}
                  >
                    {t('operations:batches.detail.configure')}
                  </Button>
                )}
                <Button
                  type='button'
                  variant='outline'
                  disabled={download.isPending}
                  onClick={() =>
                    download.mutate({
                      captured: captureBranchScope(branchUuid),
                    })
                  }
                >
                  {download.isPending
                    ? t('operations:batches.detail.downloading')
                    : t('operations:batches.detail.download')}
                </Button>
                {isDraft && (
                  <Button
                    type='button'
                    variant='destructive'
                    disabled={!writable}
                    onClick={() => setDeleteOpen(true)}
                  >
                    {t('operations:batches.detail.delete')}
                  </Button>
                )}
              </>
            ) : undefined
          }
        />

        {branch !== null && !branch.branch.active && (
          <BranchInactiveNotice branchName={branch.branch.name} />
        )}

        {uuid === null && (
          <PageErrorState message={t('operations:batches.detail.notFound')} />
        )}
        {uuid !== null && batch.isPending && (
          <DetailLoadingSkeleton
            label={t('operations:batches.detail.loading')}
          />
        )}
        {uuid !== null && batch.isError && detailStatus === 404 && (
          <PageErrorState
            message={t('operations:batches.detail.notFoundOtherBranch')}
          />
        )}
        {uuid !== null && batch.isError && detailStatus !== 404 && (
          <PageErrorState
            message={t('operations:batches.detail.loadError')}
            retryLabel={t('operations:common.retry')}
            onRetry={() => void batch.refetch()}
          />
        )}

        {record && !batch.isError && (
          <>
            <MetricStrip columns={4}>
              <MetricTile
                emphasis
                label={t('operations:batches.detail.fields.businessDate')}
                value={record.businessDate}
              />
              <MetricTile
                label={t('operations:batches.list.columns.rows')}
                value={record.rowCount}
              />
              <MetricTile
                label={t('operations:batches.list.columns.quantity')}
                value={record.quantityTotal}
              />
              <MetricTile
                label={t('operations:batches.detail.fields.branch')}
                value={<span className='text-lg'>{record.branch.name}</span>}
              />
            </MetricStrip>

            {process.isError && (
              <PageErrorState message={errorMessage(process.error)} />
            )}
            {save.isError && (
              <PageErrorState message={errorMessage(save.error)} />
            )}
            {saveExclusions.isError && (
              <PageErrorState message={errorMessage(saveExclusions.error)} />
            )}
            {destroy.isError && (
              <PageErrorState message={errorMessage(destroy.error)} />
            )}
            {download.isError && (
              <PageErrorState message={errorMessage(download.error)} />
            )}

            <SectionCard title={t('operations:batches.detail.sectionTitle')}>
              <KeyValueGrid columns={3}>
                <KeyValueItem
                  label={t('operations:batches.detail.fields.batch')}
                  value={record.reference || record.referenceInt || '—'}
                />
                <KeyValueItem
                  label={t('operations:batches.detail.fields.branch')}
                  value={record.branch.name}
                />
                <KeyValueItem
                  label={t('operations:batches.detail.fields.businessDate')}
                  value={record.businessDate}
                  numeric
                />
                <KeyValueItem
                  label={t('operations:batches.detail.fields.workbook')}
                  value={
                    <span className='break-all'>{record.sourceFileName}</span>
                  }
                />
                <KeyValueItem
                  label={t('operations:batches.detail.fields.size')}
                  value={t('operations:batches.detail.sizeBytes', {
                    size: record.sourceFileSize,
                  })}
                  numeric
                />
                <KeyValueItem
                  label={t('operations:batches.detail.fields.uploaded')}
                  value={new Date(record.createdAt).toLocaleString(locale)}
                  numeric
                />
                <KeyValueItem
                  label={t('operations:batches.detail.fields.staff')}
                  value={record.createdByName}
                />
                {record.processedAt != null && (
                  <KeyValueItem
                    label={t('operations:batches.detail.fields.processed')}
                    value={new Date(record.processedAt).toLocaleString(locale)}
                    numeric
                  />
                )}
                <KeyValueItem
                  label={t('operations:batches.detail.fields.draftRows')}
                  value={t('operations:batches.detail.draftRowsSummary', {
                    rows: record.rowCount,
                    quantity: record.quantityTotal,
                  })}
                  numeric
                />
                <KeyValueItem
                  label={t('operations:batches.detail.fields.channels')}
                  spanFull
                  value={
                    record.channels.length === 0
                      ? '—'
                      : record.channels
                          .map((channel) => channel.name)
                          .join(', ')
                  }
                />
              </KeyValueGrid>
              {isDraft && analysis && !analysis.configured && (
                <p className='border-t border-border-subtle pt-4 text-sm text-muted-foreground'>
                  {t('operations:batches.detail.configureHint')}
                </p>
              )}
            </SectionCard>

            {isDraft && analysis && (
              <DraftPreview
                analysis={analysis}
                processProblems={processProblems}
                excluded={excluded}
                pending={saveExclusions.isPending}
                disabled={!writable}
                onToggle={toggleExcluded}
                onSave={() =>
                  saveExclusions.mutate({
                    rows: excluded,
                    captured: captureBranchScope(branchUuid),
                  })
                }
              />
            )}

            {record.status === 20 && (
              <SectionCard title={t('operations:batches.detail.salesTitle')}>
                {record.sales.length === 0 ? (
                  <p className='text-sm text-muted-foreground'>
                    {t('operations:batches.detail.salesEmpty')}
                  </p>
                ) : (
                  <Table>
                    <caption className='sr-only'>
                      {t('operations:batches.detail.salesCaption')}
                    </caption>
                    <TableHeader>
                      <TableRow>
                        <TableHead>
                          {t('operations:batches.detail.saleColumns.sale')}
                        </TableHead>
                        <TableHead>
                          {t('operations:batches.detail.saleColumns.recipe')}
                        </TableHead>
                        <TableHead>
                          {t('operations:batches.detail.saleColumns.channel')}
                        </TableHead>
                        <TableHead className='text-end'>
                          {t('operations:batches.detail.saleColumns.quantity')}
                        </TableHead>
                        <TableHead className='text-end'>
                          {t('operations:batches.detail.saleColumns.sourceRow')}
                        </TableHead>
                        <TableHead>
                          {t('operations:batches.detail.saleColumns.actions')}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {record.sales.map((sale) => (
                        <TableRow key={sale.uuid}>
                          <TableCell className='font-medium'>
                            {sale.reference}
                          </TableCell>
                          <TableCell>{sale.recipeName}</TableCell>
                          <TableCell>{sale.channel?.name ?? '—'}</TableCell>
                          <TableCell className='text-end tabular-nums'>
                            {sale.quantity}
                          </TableCell>
                          <TableCell className='text-end text-muted-foreground tabular-nums'>
                            {sale.sourceRow ?? '—'}
                          </TableCell>
                          <TableCell>
                            <Button asChild size='icon' variant='ghost'>
                              <Link
                                {...organizationLocation(
                                  organizationSlug,
                                  record.branch.uuid,
                                  '/sales/$saleId',
                                  { saleId: sale.uuid }
                                )}
                                aria-label={t(
                                  'operations:batches.detail.saleDetails',
                                  {
                                    reference: sale.reference,
                                  }
                                )}
                                title={t(
                                  'operations:batches.detail.saleColumns.details'
                                )}
                              >
                                <ArrowRightIcon size={16} aria-hidden='true' />
                              </Link>
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </SectionCard>
            )}

            {record.status === 20 && (
              <SectionCard>
                <BatchZReports
                  batchUuid={record.uuid}
                  branchUuid={record.branch.uuid}
                />
              </SectionCard>
            )}

            <ConfirmDialog
              open={deleteOpen}
              onOpenChange={setDeleteOpen}
              title={t('operations:batches.detail.deleteDraftTitle')}
              desc={t('operations:batches.detail.deleteDraftDescription')}
              confirmText={t('operations:batches.detail.deleteDraftConfirm')}
              destructive
              isLoading={destroy.isPending}
              handleConfirm={() =>
                destroy.mutate({ captured: captureBranchScope(branchUuid) })
              }
            />
          </>
        )}
      </Main>
      {mappingOpen && record && analysis && writable && (
        <BatchMapping
          detail={record}
          preview={analysis}
          branchUuid={record.branch.uuid}
          pending={save.isPending}
          error={save.error}
          onClose={() => setMappingOpen(false)}
          onSubmit={(patch) =>
            save.mutate({
              patch,
              captured: captureBranchScope(branchUuid),
            })
          }
        />
      )}
    </>
  )
}

function DraftPreview({
  analysis,
  processProblems,
  excluded,
  pending,
  disabled,
  onToggle,
  onSave,
}: {
  analysis: BatchPreview
  /** Per-row issues of the last rejected process attempt. */
  processProblems: ReadonlyMap<number, BatchIssue[]>
  excluded: number[]
  pending: boolean
  disabled: boolean
  onToggle: (row: number, checked: boolean) => void
  onSave: () => void
}) {
  const requirements = analysis.requirements
  const [rowPage, setRowPage] = useState(0)
  const pageSize = 50
  const pageCount = Math.max(1, Math.ceil(analysis.rows.length / pageSize))
  const safePage = Math.min(rowPage, pageCount - 1)
  const visibleRows = analysis.rows.slice(
    safePage * pageSize,
    safePage * pageSize + pageSize
  )
  return (
    <>
      {analysis.modpos !== null && (
        <SectionCard
          title={t('operations:batches.preview.modposTitle')}
          description={t('operations:batches.preview.modposDescription', {
            sheet: analysis.modpos.sheetName,
            headerRow: analysis.modpos.headerRow,
          })}
        >
          {analysis.modpos.dateFrom !== null && (
            <p className='text-sm text-muted-foreground tabular-nums'>
              {t('operations:batches.preview.modposDate', {
                from: analysis.modpos.dateFrom,
                to: analysis.modpos.dateTo ?? analysis.modpos.dateFrom,
              })}
            </p>
          )}
          <ul className='list-disc space-y-1 ps-5 text-sm text-muted-foreground'>
            {analysis.modpos.notes.map((note) => (
              <li key={note.code}>{batchIssueLabel(note)}</li>
            ))}
          </ul>
        </SectionCard>
      )}
      <SectionCard
        title={t('operations:batches.preview.title')}
        description={t('operations:batches.preview.summary', {
          included: analysis.includedRows,
          quantity: analysis.saleQuantity,
          excluded: analysis.excludedRowsCount,
          empty: analysis.emptyRowCount,
          blocking: analysis.blockingIssueCount,
          currency: 'TRY',
          truncated: analysis.rowsTruncated
            ? t('operations:batches.preview.truncatedSuffix')
            : '',
        })}
        actions={
          <Button
            type='button'
            variant='outline'
            disabled={pending || disabled}
            onClick={onSave}
          >
            {pending
              ? t('operations:batches.preview.saving')
              : t('operations:batches.preview.saveExclusions')}
          </Button>
        }
      >
        <p className='text-sm text-muted-foreground'>
          {t('operations:batches.preview.explanation')}
        </p>
        {analysis.channels.length > 0 && (
          <div className='flex flex-wrap gap-2 text-xs'>
            {analysis.channels.map((channel) => (
              <span
                key={channel.sourceValue}
                className='border border-border-subtle bg-muted/40 px-2.5 py-1 text-foreground'
              >
                {t('operations:batches.preview.channelChip', {
                  source: channel.sourceValue,
                  rows: channel.rows,
                  quantity: channel.quantity,
                  mapped: channel.channelName
                    ? t('operations:batches.preview.channelMapped', {
                        channel: channel.channelName,
                      })
                    : '',
                })}
              </span>
            ))}
          </div>
        )}
        <div className='overflow-x-auto border border-border-subtle'>
          <Table>
            <caption className='sr-only'>
              {t('operations:batches.preview.caption')}
            </caption>
            <TableHeader>
              <TableRow>
                <TableHead>
                  {t('operations:batches.preview.columns.exclude')}
                </TableHead>
                <TableHead>
                  {t('operations:batches.preview.columns.code')}
                </TableHead>
                <TableHead>
                  {t('operations:batches.preview.columns.channel')}
                </TableHead>
                <TableHead>
                  {t('operations:batches.preview.columns.product')}
                </TableHead>
                <TableHead className='text-end'>
                  {t('operations:batches.preview.columns.quantity')}
                </TableHead>
                <TableHead>
                  {t('operations:batches.preview.columns.recipe')}
                </TableHead>
                <TableHead className='text-end'>
                  {t('operations:batches.preview.columns.unitPrice')}
                </TableHead>
                <TableHead className='text-end'>
                  {t('operations:batches.preview.columns.lineTotal')}
                </TableHead>
                <TableHead>
                  {t('operations:batches.preview.columns.issues')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleRows.map((row) => (
                <PreviewRow
                  key={row.row}
                  row={row}
                  processIssues={processProblems.get(row.row) ?? []}
                  excluded={excluded.includes(row.row)}
                  disabled={disabled}
                  onToggle={(checked) => onToggle(row.row, checked)}
                />
              ))}
              {analysis.rows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={9}
                    className='py-8 text-center text-muted-foreground'
                  >
                    {t('operations:batches.preview.empty')}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        <div className='flex flex-wrap items-center justify-between gap-2 text-sm'>
          <span className='text-muted-foreground tabular-nums'>
            {t('operations:batches.preview.rowRange', {
              from: safePage * pageSize + 1,
              to: Math.min((safePage + 1) * pageSize, analysis.rows.length),
              total: analysis.rows.length,
            })}
          </span>
          <div className='flex items-center gap-2'>
            <Button
              type='button'
              size='sm'
              variant='outline'
              disabled={safePage === 0}
              onClick={() => setRowPage((page) => Math.max(0, page - 1))}
            >
              {t('operations:batches.preview.previousRows')}
            </Button>
            <Button
              type='button'
              size='sm'
              variant='outline'
              disabled={safePage + 1 >= pageCount}
              onClick={() => setRowPage((page) => page + 1)}
            >
              {t('operations:batches.preview.nextRows')}
            </Button>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title={t('operations:batches.requirements.title')}
        description={t('operations:batches.requirements.description', {
          branch: analysis.branch.name,
        })}
      >
        {requirements.length === 0 ? (
          <p className='text-sm text-muted-foreground'>
            {t('operations:batches.requirements.empty')}
          </p>
        ) : (
          <Table>
            <caption className='sr-only'>
              {t('operations:batches.requirements.caption')}
            </caption>
            <TableHeader>
              <TableRow>
                <TableHead>
                  {t('operations:batches.requirements.columns.item')}
                </TableHead>
                <TableHead className='text-end'>
                  {t('operations:batches.requirements.columns.required')}
                </TableHead>
                <TableHead className='text-end'>
                  {t('operations:batches.requirements.columns.available')}
                </TableHead>
                <TableHead className='text-end'>
                  {t('operations:batches.requirements.columns.missing')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {requirements.map((requirement) => (
                <TableRow key={requirement.itemUuid}>
                  <TableCell>{requirement.itemName}</TableCell>
                  <TableCell className='text-end tabular-nums'>
                    {requirement.required} {requirement.itemUnits}
                  </TableCell>
                  <TableCell className='text-end tabular-nums'>
                    {requirement.available}
                  </TableCell>
                  <TableCell className='text-end tabular-nums'>
                    {requirement.missing === '0' ? (
                      '—'
                    ) : (
                      <span className='font-medium text-destructive'>
                        {requirement.missing} {requirement.itemUnits}
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>
    </>
  )
}

function PreviewRow({
  row,
  processIssues,
  excluded,
  disabled,
  onToggle,
}: {
  row: BatchPreviewRow
  processIssues: BatchIssue[]
  excluded: boolean
  disabled: boolean
  onToggle: (checked: boolean) => void
}) {
  // The same problem can arrive from the preview and from the rejected process
  // attempt; one line per issue keeps the cell readable.
  const issues = [...row.issues, ...processIssues].filter(
    (issue, index, list) =>
      list.findIndex(
        (candidate) =>
          candidate.code === issue.code && candidate.message === issue.message
      ) === index
  )
  return (
    <TableRow>
      <TableCell>
        <input
          type='checkbox'
          aria-label={t('operations:batches.preview.excludeRowLabel', {
            row: row.row,
          })}
          checked={excluded}
          disabled={disabled}
          onChange={(event) => onToggle(event.target.checked)}
          className='size-4'
        />
      </TableCell>
      <TableCell className='tabular-nums'>{row.productCode || '—'}</TableCell>
      <TableCell>
        {row.channelValue || '—'}
        {row.channelName ? ` → ${row.channelName}` : ''}
      </TableCell>
      <TableCell>
        {row.productValue || row.productCode || '—'}
        {row.recipeName ? ` → ${row.recipeName}` : ''}
      </TableCell>
      <TableCell className='text-end tabular-nums'>
        {row.quantityRaw || '—'}
        {row.quantity !== null ? ` (${row.quantity})` : ''}
      </TableCell>
      <TableCell>{row.recipeName ?? '—'}</TableCell>
      <TableCell className='text-end tabular-nums'>
        {row.unitPrice === null ? '—' : `${row.unitPrice} TRY`}
      </TableCell>
      <TableCell className='text-end font-medium tabular-nums'>
        {row.lineTotal === null ? '—' : `${row.lineTotal} TRY`}
      </TableCell>
      <TableCell>
        {excluded ? (
          <StatusBadge tone='neutral'>
            {t('operations:batches.preview.excluded')}
          </StatusBadge>
        ) : issues.length === 0 ? (
          '—'
        ) : (
          <ul className='space-y-1 text-xs text-destructive'>
            {issues.map((issue) => (
              <li key={`${issue.code}:${issue.message}`}>
                {batchIssueLabel(issue)}
              </li>
            ))}
          </ul>
        )}
      </TableCell>
    </TableRow>
  )
}
