import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { t } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { TablePagination } from '@/components/data-table'
import { errorMessage, stockApi } from '../api'
import { branchStockTrackingKey } from '../cache'
import { StockHistoryTable } from './stock-history-table'

export function ItemStockHistory({
  itemUuid,
  branchUuid,
}: {
  itemUuid: string
  branchUuid: string
}) {
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const entries = useQuery({
    queryKey: branchStockTrackingKey(branchUuid, itemUuid, page, pageSize),
    queryFn: () => stockApi.tracking(itemUuid, branchUuid, page, pageSize),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  })
  return (
    <div className='space-y-3'>
      {entries.isPending && (
        <p role='status'>{t('catalog:stock.panel.historyLoading')}</p>
      )}
      {entries.isError && (
        <p role='alert'>
          {errorMessage(entries.error)}{' '}
          <Button variant='outline' onClick={() => void entries.refetch()}>
            {t('catalog:common.retry')}
          </Button>
        </p>
      )}
      <StockHistoryTable rows={entries.data?.items ?? []} />
      <TablePagination
        pageIndex={page}
        pageSize={pageSize}
        total={entries.data?.total ?? 0}
        loading={entries.isFetching}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />
    </div>
  )
}
