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
import type { Asset, AssetStock } from '../model'
import { AssetValues } from './asset-values'

export function AssetStockPanel({
  asset,
  branch,
  onOpenIntake,
  onOpenIssue,
}: {
  asset: Asset
  branch: BranchContext | null
  onOpenIntake: () => void
  onOpenIssue: (stock: AssetStock | null) => void
}) {
  const organizationSlug = useOrganizationSlug()
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const branchUuid = branch?.branchUuid ?? null
  const assetUuid = asset.uuid
  const scope = branchCacheScope(branchUuid)
  const canWrite = branch !== null && branch.branch.active
  const stock = useQuery({
    queryKey: assetKeys.stock(scope, branchUuid, assetUuid, page, pageSize),
    queryFn: () => assetApi.stock(assetUuid, { branchUuid, page, pageSize }),
    placeholderData: keepPreviousData,
  })
  const data = stock.data
  const emptyMessage =
    branch === null
      ? t('operations:assets.stock.emptyCompany')
      : t('operations:assets.stock.empty')

  return (
    <SectionCard
      title={
        branch === null
          ? t('operations:assets.stock.title')
          : t('operations:assets.stock.titleBranch', {
              branch: branch.branch.name,
            })
      }
      description={
        branch === null
          ? t('operations:assets.stock.descriptionCompany')
          : t('operations:assets.stock.description')
      }
      actions={
        branch === null ? undefined : (
          <div className='flex flex-wrap gap-2'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              disabled={!canWrite}
              onClick={onOpenIntake}
            >
              {t('operations:assets.stock.intake')}
            </Button>
            <Button
              type='button'
              size='sm'
              disabled={!canWrite}
              onClick={() => onOpenIssue(null)}
            >
              {t('operations:assets.stock.issue')}
            </Button>
          </div>
        )
      }
    >
      <div className='space-y-4'>
        {!data && stock.isPending && (
          <p role='status' className='text-sm text-muted-foreground'>
            {t('operations:assets.stock.loading')}
          </p>
        )}
        {stock.isError && (
          <PageErrorState
            message={errorMessage(stock.error)}
            retryLabel={t('operations:common.retry')}
            onRetry={() => void stock.refetch()}
          />
        )}
        {data && (
          <>
            <Table>
              <caption className='sr-only'>
                {branch === null
                  ? t('operations:assets.stock.captionCompany')
                  : t('operations:assets.stock.caption', {
                      branch: branch.branch.name,
                    })}
              </caption>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    {t('operations:assets.stock.columns.values')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.stock.columns.branch')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.stock.columns.available')}
                  </TableHead>
                  <TableHead>
                    {t('operations:assets.stock.columns.actions')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className='text-muted-foreground'>
                      {emptyMessage}
                    </TableCell>
                  </TableRow>
                ) : (
                  data.items.map((row) => (
                    <TableRow key={row.uuid}>
                      <TableCell className='whitespace-normal'>
                        <AssetValues
                          values={row.values}
                          fields={asset.fields}
                        />
                      </TableCell>
                      <TableCell>{row.branch.name}</TableCell>
                      <TableCell>
                        {row.available > 0 ? (
                          <StatusBadge tone='positive'>
                            {t('operations:assets.stock.availableInline', {
                              count: row.available,
                            })}
                          </StatusBadge>
                        ) : (
                          <StatusBadge tone='neutral'>
                            {t('operations:assets.stock.unavailable')}
                          </StatusBadge>
                        )}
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
                        ) : canWrite && row.available > 0 ? (
                          <Button
                            type='button'
                            size='sm'
                            variant='outline'
                            onClick={() => onOpenIssue(row)}
                          >
                            {t('operations:assets.stock.issue')}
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
              loading={stock.isFetching}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </>
        )}
      </div>
    </SectionCard>
  )
}
