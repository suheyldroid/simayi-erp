import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { BranchContext } from '@/lib/branch-boundary'
import { branchCacheScope } from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
import { useOrganizationSlug } from '@/lib/organization-boundary'
import { organizationLocation } from '@/lib/organization-navigation'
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
import { TablePagination } from '@/components/data-table'
import {
  PageErrorState,
  SectionCard,
} from '@/components/layout/page-primitives'
import { assetApi, assetKeys, errorMessage } from '../api'
import { formatAssetDateTime } from '../format'
import type { Asset, AssetAssignment } from '../model'
import { AssetValues } from './asset-values'
import { CloseAssignmentSheet } from './close-assignment-sheet'

export function AssetAssignmentsPanel({
  asset,
  branch,
}: {
  asset: Asset
  branch: BranchContext | null
}) {
  const organizationSlug = useOrganizationSlug()
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [closing, setClosing] = useState<AssetAssignment | null>(null)
  const branchUuid = branch?.branchUuid ?? null
  const assetUuid = asset.uuid
  const scope = branchCacheScope(branchUuid)
  const assignments = useQuery({
    queryKey: assetKeys.assignments(
      scope,
      branchUuid,
      assetUuid,
      undefined,
      page,
      pageSize
    ),
    queryFn: () =>
      assetApi.assignments({
        branchUuid,
        assetUuid,
        page,
        pageSize,
      }),
    placeholderData: keepPreviousData,
  })
  const data = assignments.data

  return (
    <SectionCard
      title={t('operations:assets.assignments.title')}
      description={t('operations:assets.assignments.description')}
    >
      <div className='space-y-4'>
        {!data && assignments.isPending && (
          <p role='status' className='text-sm text-muted-foreground'>
            {t('operations:assets.assignments.loading')}
          </p>
        )}
        {assignments.isError && (
          <PageErrorState
            message={errorMessage(assignments.error)}
            retryLabel={t('operations:common.retry')}
            onRetry={() => void assignments.refetch()}
          />
        )}
        {data && (
          <>
            <Table>
              <caption className='sr-only'>
                {t('operations:assets.assignments.caption', {
                  asset: asset.name,
                })}
              </caption>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    {t('operations:assets.assignments.columns.personnel')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.assignments.columns.stock')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.assignments.columns.branch')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.assignments.columns.quantity')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.assignments.columns.remaining')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.assignments.columns.status')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.assignments.columns.createdAt')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.assignments.columns.actions')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className='text-muted-foreground'>
                      {branch === null
                        ? t('operations:assets.assignments.emptyCompany')
                        : t('operations:assets.assignments.empty')}
                    </TableCell>
                  </TableRow>
                ) : (
                  data.items.map((row) => (
                    <TableRow key={row.uuid}>
                      <TableCell>
                        <span className='inline-flex items-center gap-2'>
                          <span className='font-medium'>
                            {row.personnel.name}
                          </span>
                          {!row.personnel.active && (
                            <StatusBadge tone='neutral'>
                              {t(
                                'operations:assets.assignments.inactivePersonnel'
                              )}
                            </StatusBadge>
                          )}
                        </span>
                      </TableCell>
                      <TableCell className='whitespace-normal'>
                        <AssetValues
                          values={row.stock.values}
                          fields={asset.fields}
                        />
                      </TableCell>
                      <TableCell>{row.branch.name}</TableCell>
                      <TableCell className='tabular-nums'>
                        {row.quantity}
                      </TableCell>
                      <TableCell className='tabular-nums'>
                        {row.remaining}
                      </TableCell>
                      <TableCell>
                        {row.remaining > 0 ? (
                          <StatusBadge tone='warning'>
                            {t(
                              row.personnel.active
                                ? 'operations:assets.assignments.statusOpen'
                                : 'operations:assets.assignments.statusAwaitingReturn'
                            )}
                          </StatusBadge>
                        ) : (
                          <StatusBadge tone='neutral'>
                            {t('operations:assets.assignments.statusClosed')}
                          </StatusBadge>
                        )}
                      </TableCell>
                      <TableCell className='tabular-nums'>
                        {formatAssetDateTime(row.createdAt)}
                      </TableCell>
                      <TableCell>
                        {branch === null ? (
                          <Link
                            {...organizationLocation(
                              organizationSlug,
                              row.branch.uuid,
                              '/assets/$assetId',
                              { assetId: asset.uuid }
                            )}
                            className='text-sm text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                          >
                            {t('operations:assets.openInBranch')}
                          </Link>
                        ) : row.remaining > 0 ? (
                          <Button
                            type='button'
                            size='sm'
                            variant='outline'
                            disabled={!branch.branch.active}
                            onClick={() => setClosing(row)}
                          >
                            {t('operations:assets.assignments.close')}
                          </Button>
                        ) : (
                          <span className='text-muted-foreground'>—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
            <TablePagination
              pageIndex={page}
              pageSize={pageSize}
              total={data.total}
              loading={assignments.isFetching}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </>
        )}
      </div>
      {closing !== null && branch !== null && branch.branch.active && (
        <CloseAssignmentSheet
          key={closing.uuid}
          assignment={closing}
          fields={asset.fields}
          branch={branch}
          onClose={() => setClosing(null)}
        />
      )}
    </SectionCard>
  )
}
