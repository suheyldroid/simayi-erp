import { useMemo, useState } from 'react'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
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
import { errorMessage, salesBatchesApi } from './api'
import { BatchUpload } from './components/batch-upload'
import { batchStatusLabel, batchStatusTone, type BatchSummary } from './model'

function batchColumns(
  organizationSlug: string,
  companyMode: boolean
): SortableColumn<BatchSummary>[] {
  return [
    {
      id: 'reference',
      header: t('operations:batches.list.columns.reference'),
      accessorFn: (batch) => batch.reference || batch.referenceInt,
      cell: ({ getValue }) => (
        <span className='font-medium text-foreground'>
          {String(getValue() ?? '')}
        </span>
      ),
    },
    ...(companyMode
      ? [
          {
            id: 'branch',
            header: t('operations:batches.list.columns.branch'),
            accessorFn: (batch: BatchSummary) => batch.branch.name,
            cell: ({ row }: { row: { original: BatchSummary } }) =>
              row.original.branch.name,
          } satisfies SortableColumn<BatchSummary>,
        ]
      : []),
    {
      id: 'businessDate',
      header: t('operations:batches.list.columns.businessDate'),
      accessorFn: (batch) => batch.businessDate,
      meta: { numeric: true },
      cell: ({ getValue }) => String(getValue() ?? ''),
    },
    {
      id: 'sourceFileName',
      header: t('operations:batches.list.columns.workbook'),
      accessorFn: (batch) => batch.sourceFileName,
      cell: ({ getValue }) => String(getValue() ?? ''),
    },
    {
      id: 'status',
      header: t('operations:batches.list.columns.state'),
      accessorFn: (batch) => batchStatusLabel(batch.status),
      cell: ({ row }) => (
        <StatusBadge tone={batchStatusTone(row.original.status)}>
          {batchStatusLabel(row.original.status)}
        </StatusBadge>
      ),
    },
    {
      id: 'channels',
      header: t('operations:batches.list.columns.channels'),
      accessorFn: (batch) => batch.channels.map((ch) => ch.name).join(', '),
      cell: ({ getValue }) => String(getValue() ?? '') || '—',
    },
    {
      id: 'rows',
      header: t('operations:batches.list.columns.rows'),
      accessorFn: (batch) => batch.rowCount,
      meta: { numeric: true },
      cell: ({ getValue }) => String(getValue() ?? ''),
    },
    {
      id: 'quantity',
      header: t('operations:batches.list.columns.quantity'),
      accessorFn: (batch) => batch.quantityTotal,
      meta: { numeric: true },
      cell: ({ getValue }) => String(getValue() ?? ''),
    },
    {
      id: 'uploaded',
      header: t('operations:batches.list.columns.uploaded'),
      accessorFn: (batch) => new Date(batch.createdAt).getTime(),
      meta: { numeric: true },
      cell: ({ row }) =>
        new Date(row.original.createdAt).toLocaleString(locale),
    },
    {
      id: 'actions',
      header: t('operations:batches.list.columns.actions'),
      enableSorting: false,
      cell: ({ row }) => {
        const batch = row.original
        return (
          <Button asChild size='icon' variant='ghost'>
            <Link
              {...organizationLocation(
                organizationSlug,
                batch.branch.uuid,
                '/sales/batches/$batchId',
                { batchId: batch.uuid }
              )}
              aria-label={t('operations:batches.list.detailsLabel', {
                reference: batch.reference || batch.referenceInt,
              })}
              title={t('operations:batches.list.details')}
            >
              <ArrowRightIcon size={16} aria-hidden='true' />
            </Link>
          </Button>
        )
      },
    },
  ]
}

/**
 * Company context lists every branch's batches; a branch path lists exactly
 * its own uploaded batches. An upload always pins its draft to one branch:
 * the route branch on a branch path, or the branch chosen in the upload
 * dialog on the company path.
 */
export function SalesBatchesPage() {
  const branch = useOptionalBranch()
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <SalesBatchDirectory branch={branch} />
      </Main>
    </>
  )
}

function SalesBatchDirectory({ branch }: { branch: BranchContext | null }) {
  const organizationSlug = useOrganizationSlug()
  const client = useQueryClient()
  const navigate = useNavigate()
  const branchUuid = branch?.branchUuid ?? null
  const companyMode = branchUuid === null
  const scopeKey = branchCacheScope(branchUuid)
  // A company page uploads into a branch chosen in the dialog; a branch page
  // uploads into its own route branch and stays disabled while it is inactive.
  const writable = branch === null || branch.branch.active
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const [uploadCapture, setUploadCapture] =
    useState<CapturedBranchScope | null>(null)
  const columns = useMemo(
    () => batchColumns(organizationSlug, companyMode),
    [organizationSlug, companyMode]
  )
  const batches = useQuery({
    queryKey: [
      'sales',
      scopeKey,
      'batches',
      'list',
      page,
      pageSize,
      search,
      branchUuid,
    ],
    queryFn: () => salesBatchesApi.list({ branchUuid, page, search, pageSize }),
    placeholderData: keepPreviousData,
  })
  const upload = useMutation({
    mutationFn: (input: {
      file: File
      branchUuid: string
      captured: CapturedBranchScope
    }) => salesBatchesApi.upload(input.branchUuid, input.file),
    onSuccess: async (batch, input) => {
      // The upload writes one destination branch, even when the opening page is
      // the company aggregate. Both that branch list and the company aggregate
      // of the captured organization go stale together; settlement never
      // re-reads the current selection.
      const branchScope = branchCacheScopeFor(
        input.captured.organizationScope,
        input.branchUuid
      )
      await Promise.all([
        client.invalidateQueries({
          queryKey: ['sales', branchScope, 'batches'],
        }),
        client.invalidateQueries({
          queryKey: ['sales', input.captured.companyScope, 'batches'],
        }),
      ])
      if (!isBranchScopeCurrent(input.captured)) return
      setUploadCapture(null)
      toast.success(t('operations:batches.list.uploaded'))
      await navigate(
        organizationLocation(
          organizationSlug,
          input.branchUuid,
          '/sales/batches/$batchId',
          { batchId: batch.uuid }
        )
      )
    },
    onError: (caught, input) => {
      if (!isBranchScopeCurrent(input.captured)) return
      toast.error(errorMessage(caught))
    },
  })
  const data = batches.data
  return (
    <>
      <div className='space-y-6'>
        <PageHeader
          title={t('operations:batches.index.title')}
          actions={
            <Button
              type='button'
              disabled={!writable}
              onClick={() => {
                upload.reset()
                setUploadCapture(captureBranchScope(branchUuid))
              }}
            >
              {t('operations:batches.list.upload')}
            </Button>
          }
        />
        {branch !== null && !branch.branch.active && (
          <BranchInactiveNotice branchName={branch.branch.name} />
        )}
        {batches.isPending && (
          <p role='status' className='text-sm text-muted-foreground'>
            {t('operations:batches.list.loading')}
          </p>
        )}
        {batches.isError && (
          <PageErrorState
            message={errorMessage(batches.error)}
            retryLabel={t('operations:common.retry')}
            onRetry={() => void batches.refetch()}
          />
        )}
        <SortableDataTable
          data={data?.items ?? []}
          columns={columns}
          getRowId={(batch) => batch.uuid}
          caption={
            companyMode
              ? t('operations:batches.list.captionCompany')
              : t('operations:batches.list.caption', {
                  branch: branch?.branch.name ?? '',
                })
          }
          emptyMessage={
            search
              ? t('operations:batches.list.empty')
              : companyMode
                ? t('operations:batches.list.emptyCompany')
                : t('operations:batches.list.empty')
          }
          search={{
            label: t('operations:batches.list.searchLabel'),
            placeholder: t('operations:batches.list.searchPlaceholder'),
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
            loading: batches.isFetching,
            onPageChange: setPage,
            onPageSizeChange: setPageSize,
          }}
        />
      </div>
      {uploadCapture !== null && (
        <BatchUpload
          fixedBranch={
            branch === null
              ? null
              : {
                  uuid: branch.branchUuid,
                  name: branch.branch.name,
                  active: branch.branch.active,
                }
          }
          pending={upload.isPending}
          error={upload.error}
          onClose={() => {
            setUploadCapture(null)
            upload.reset()
          }}
          onTargetChange={() => upload.reset()}
          onSubmit={({ file, branchUuid: destination }) =>
            upload.mutate({
              file,
              branchUuid: destination,
              captured: uploadCapture,
            })
          }
        />
      )}
    </>
  )
}
