import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useOptionalBranch } from '@/lib/branch-boundary'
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
import type { AssetAssignment } from '../model'
import { AssetValues } from './asset-values'
import { CloseAssignmentSheet } from './close-assignment-sheet'

/**
 * Personnel detail embed: assignments for one person, scoped to the current
 * branch or the whole company. Inactive personnel can still close outstanding
 * assignments with a usable return; outstanding rows show awaiting return.
 */
export function PersonnelAssetsPanel({
  personnelUuid,
  personnelName,
}: {
  personnelUuid: string
  personnelName: string
}) {
  const branch = useOptionalBranch()
  const organizationSlug = useOrganizationSlug()
  const branchUuid = branch?.branchUuid ?? null
  const scope = branchCacheScope(branchUuid)
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [closing, setClosing] = useState<AssetAssignment | null>(null)
  const assignments = useQuery({
    queryKey: assetKeys.assignments(
      scope,
      branchUuid,
      undefined,
      personnelUuid,
      page,
      pageSize
    ),
    queryFn: () =>
      assetApi.assignments({
        branchUuid,
        personnelUuid,
        page,
        pageSize,
      }),
    placeholderData: keepPreviousData,
  })
  const data = assignments.data
  const rows = data?.items ?? []
  const awaitingReturn = rows.some(
    (row) => row.remaining > 0 && !row.personnel.active
  )

  return (
    <SectionCard
      title={t('operations:assets.personnel.title')}
      description={t('operations:assets.personnel.description')}
    >
      <div className='space-y-4'>
        {awaitingReturn && (
          <p
            role='status'
            className='border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-sm text-status-warning'
          >
            {t('operations:assets.personnel.awaitingReturn')}
          </p>
        )}
        {!data && assignments.isPending && (
          <p role='status' className='text-sm text-muted-foreground'>
            {t('operations:assets.personnel.loading')}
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
                {t('operations:assets.personnel.caption', {
                  name: personnelName,
                })}
              </caption>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    {t('operations:assets.assignments.columns.asset')}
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
                {rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className='text-muted-foreground'>
                      {t('operations:assets.personnel.empty')}
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((row) => (
                    <TableRow key={row.uuid}>
                      <TableCell>
                        <Link
                          {...organizationLocation(
                            organizationSlug,
                            branchUuid,
                            '/assets/$assetId',
                            { assetId: row.asset.uuid }
                          )}
                          className='font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                        >
                          {row.asset.name}
                        </Link>
                      </TableCell>
                      <TableCell className='whitespace-normal'>
                        <AssetValues
                          values={row.stock.values}
                          fields={row.asset.fields}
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
                              '/personnel/$personnelId',
                              { personnelId: personnelUuid }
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
          fields={closing.asset.fields}
          branch={branch}
          onClose={() => setClosing(null)}
        />
      )}
    </SectionCard>
  )
}
