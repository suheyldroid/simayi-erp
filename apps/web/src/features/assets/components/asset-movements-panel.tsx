import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { BranchContext } from '@/lib/branch-boundary'
import { branchCacheScope } from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
import { StatusBadge, type StatusTone } from '@/components/ui/status-badge'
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
import type { Asset, AssetMovementKind } from '../model'
import { AssetValues } from './asset-values'

const kindTone: Record<AssetMovementKind, StatusTone> = {
  intake: 'positive',
  issue: 'info',
  return: 'positive',
  lost: 'destructive',
  damaged: 'warning',
}

function kindLabel(kind: AssetMovementKind) {
  if (kind === 'intake') return t('operations:assets.movements.kinds.intake')
  if (kind === 'issue') return t('operations:assets.movements.kinds.issue')
  if (kind === 'return') return t('operations:assets.movements.kinds.return')
  if (kind === 'lost') return t('operations:assets.movements.kinds.lost')
  return t('operations:assets.movements.kinds.damaged')
}

export function AssetMovementsPanel({
  asset,
  branch,
}: {
  asset: Asset
  branch: BranchContext | null
}) {
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const branchUuid = branch?.branchUuid ?? null
  const assetUuid = asset.uuid
  const scope = branchCacheScope(branchUuid)
  const movements = useQuery({
    queryKey: assetKeys.movements(scope, branchUuid, assetUuid, page, pageSize),
    queryFn: () =>
      assetApi.movements(assetUuid, { branchUuid, page, pageSize }),
    placeholderData: keepPreviousData,
  })
  const data = movements.data

  return (
    <SectionCard
      title={t('operations:assets.movements.title')}
      description={
        branch === null
          ? t('operations:assets.movements.descriptionCompany', {
              asset: asset.name,
            })
          : t('operations:assets.movements.descriptionBranch', {
              asset: asset.name,
              branch: branch.branch.name,
            })
      }
    >
      <div className='space-y-4'>
        {!data && movements.isPending && (
          <p role='status' className='text-sm text-muted-foreground'>
            {t('operations:assets.movements.loading')}
          </p>
        )}
        {movements.isError && (
          <PageErrorState
            message={errorMessage(movements.error)}
            retryLabel={t('operations:common.retry')}
            onRetry={() => void movements.refetch()}
          />
        )}
        {data && (
          <>
            <Table>
              <caption className='sr-only'>
                {t('operations:assets.movements.caption', {
                  asset: asset.name,
                })}
              </caption>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    {t('operations:assets.movements.columns.createdAt')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.movements.columns.kind')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.movements.columns.stock')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.movements.columns.branch')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.movements.columns.personnel')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.movements.columns.quantity')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.movements.columns.note')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.movements.columns.createdBy')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className='text-muted-foreground'>
                      {branch === null
                        ? t('operations:assets.movements.emptyCompany')
                        : t('operations:assets.movements.empty')}
                    </TableCell>
                  </TableRow>
                ) : (
                  data.items.map((row) => (
                    <TableRow key={row.uuid}>
                      <TableCell className='tabular-nums'>
                        {formatAssetDateTime(row.createdAt)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge tone={kindTone[row.kind]}>
                          {kindLabel(row.kind)}
                        </StatusBadge>
                      </TableCell>
                      <TableCell className='whitespace-normal'>
                        <AssetValues
                          values={row.stock.values}
                          fields={asset.fields}
                        />
                      </TableCell>
                      <TableCell>{row.branch.name}</TableCell>
                      <TableCell>
                        {row.personnel ? (
                          <span className='inline-flex items-center gap-2'>
                            {row.personnel.name}
                            {!row.personnel.active && (
                              <StatusBadge tone='neutral'>
                                {t(
                                  'operations:assets.assignments.inactivePersonnel'
                                )}
                              </StatusBadge>
                            )}
                          </span>
                        ) : (
                          <span className='text-muted-foreground'>
                            {t('operations:assets.movements.noPersonnel')}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className='tabular-nums'>
                        {row.quantity}
                      </TableCell>
                      <TableCell className='whitespace-normal'>
                        {row.note || '—'}
                      </TableCell>
                      <TableCell>
                        <span
                          className={
                            row.createdByName === null
                              ? 'font-mono text-xs text-muted-foreground'
                              : 'text-sm'
                          }
                        >
                          {row.createdByName ?? row.createdById}
                        </span>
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
              loading={movements.isFetching}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </>
        )}
      </div>
    </SectionCard>
  )
}
