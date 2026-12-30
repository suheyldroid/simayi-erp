import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { branchCacheScope } from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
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
import { errorMessage, personnelApi } from '../api'

export function PersonnelTransferHistory({
  personnelUuid,
  personnelName,
  branchUuid,
}: {
  personnelUuid: string
  personnelName: string
  branchUuid: string | null
}) {
  const scope = branchCacheScope(branchUuid)
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const transfers = useQuery({
    queryKey: [
      'personnel',
      scope,
      branchUuid,
      'transfers',
      personnelUuid,
      page,
      pageSize,
    ],
    queryFn: () =>
      personnelApi.transfers(branchUuid, personnelUuid, { page, pageSize }),
    placeholderData: keepPreviousData,
  })
  const data = transfers.data
  const rows = data?.items ?? []

  return (
    <SectionCard
      title={t('operations:personnel.detail.transferHistory.title')}
      description={t('operations:personnel.detail.transferHistory.description')}
    >
      <div className='space-y-4'>
        {!data && transfers.isPending && (
          <p role='status' className='text-sm text-muted-foreground'>
            {t('operations:personnel.detail.transferHistory.loading')}
          </p>
        )}
        {transfers.isError && (
          <PageErrorState
            message={errorMessage(transfers.error)}
            retryLabel={t('operations:common.retry')}
            onRetry={() => void transfers.refetch()}
          />
        )}
        {data && (
          <>
            <Table>
              <caption className='sr-only'>
                {t('operations:personnel.detail.transferHistory.caption', {
                  name: personnelName,
                })}
              </caption>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    {t(
                      'operations:personnel.detail.transferHistory.columns.from'
                    )}
                  </TableHead>
                  <TableHead>
                    {t(
                      'operations:personnel.detail.transferHistory.columns.to'
                    )}
                  </TableHead>
                  <TableHead>
                    {t(
                      'operations:personnel.detail.transferHistory.columns.date'
                    )}
                  </TableHead>
                  <TableHead>
                    {t(
                      'operations:personnel.detail.transferHistory.columns.actor'
                    )}
                  </TableHead>
                  <TableHead>
                    {t(
                      'operations:personnel.detail.transferHistory.columns.note'
                    )}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className='text-muted-foreground'>
                      {t('operations:personnel.detail.transferHistory.empty')}
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((row) => (
                    <TableRow key={row.uuid}>
                      <TableCell>{row.fromBranch.name}</TableCell>
                      <TableCell className='font-medium'>
                        {row.toBranch.name}
                      </TableCell>
                      <TableCell className='tabular-nums'>{row.date}</TableCell>
                      <TableCell>
                        {row.createdByName ||
                          t(
                            'operations:personnel.detail.transferHistory.unknownActor'
                          )}
                      </TableCell>
                      <TableCell className='whitespace-normal'>
                        {row.note || '—'}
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
              loading={transfers.isFetching}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </>
        )}
      </div>
    </SectionCard>
  )
}
