import { useId, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { locale, t } from '@/lib/i18n'
import { organizationCacheScope } from '@/lib/tenant'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { TablePagination } from '@/components/data-table'
import { errorMessage, purchasingApi } from '../api'
import type { PurchaseLine, PurchaseOrder, PurchaseReceipt } from '../model'

const shortUuid = (uuid: string) => uuid.slice(0, 8)

const receiptEvent = (receipt: PurchaseReceipt) =>
  receipt.legacyBaseline
    ? t('operations:purchasing.receipts.eventLegacy')
    : t('operations:purchasing.receipts.eventReceipt')

function ReceiptRow({
  receipt,
  line,
}: {
  receipt: PurchaseReceipt
  line: PurchaseLine | undefined
}) {
  const itemLabel =
    line?.item?.name ?? t('operations:purchasing.receipts.lineUnavailable')
  return (
    <TableRow>
      <TableCell>
        {receipt.occurredAt === null
          ? t('operations:purchasing.receipts.notRecorded')
          : new Date(receipt.occurredAt).toLocaleString(locale)}
      </TableCell>
      <TableCell>{receiptEvent(receipt)}</TableCell>
      <TableCell>{receipt.branch.name}</TableCell>
      <TableCell>{itemLabel}</TableCell>
      <TableCell>{receipt.quantity}</TableCell>
      <TableCell>
        {receipt.stockQuantity ??
          t('operations:purchasing.receipts.notRecorded')}
      </TableCell>
      <TableCell>
        {receipt.unitCode ?? t('operations:purchasing.receipts.notRecorded')}
      </TableCell>
      <TableCell>
        {receipt.purchasePrice === null
          ? t('operations:purchasing.receipts.notRecorded')
          : `${receipt.purchasePrice} TRY`}
      </TableCell>
      <TableCell>
        {receipt.discount === null
          ? t('operations:purchasing.receipts.notRecorded')
          : receipt.discount}
      </TableCell>
      <TableCell className='max-w-48'>{receipt.notes ?? '—'}</TableCell>
      <TableCell>
        {receipt.createdById ?? t('operations:purchasing.receipts.notRecorded')}
      </TableCell>
    </TableRow>
  )
}

/**
 * Immutable receipt event history: one row per receipt event and destination
 * branch, with the price and unit snapshots recorded at receipt
 * time. Legacy baselines keep their unknown price, actor and time visible
 * instead of inventing values.
 */
export function OrderReceipts({
  order,
  lines,
}: {
  order: PurchaseOrder
  lines: PurchaseLine[]
}) {
  const lineFilterId = useId()
  const branchFilterId = useId()
  const scope = organizationCacheScope()
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [lineFilter, setLineFilter] = useState('all')
  const [branchFilter, setBranchFilter] = useState('all')
  const receipts = useQuery({
    queryKey: [
      'purchasing',
      scope,
      'receipts',
      order.uuid,
      page,
      pageSize,
      lineFilter,
      branchFilter,
    ],
    queryFn: () =>
      purchasingApi.receipts(order.uuid, {
        page,
        pageSize,
        lineUuid: lineFilter === 'all' ? undefined : lineFilter,
        branchUuid: branchFilter === 'all' ? undefined : branchFilter,
      }),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  })
  const branches = useQuery({
    queryKey: ['purchasing', scope, 'destination-branches'],
    queryFn: () => purchasingApi.receiptBranches(),
    refetchOnWindowFocus: false,
  })
  const linesByUuid = new Map(lines.map((line) => [line.uuid, line]))
  return (
    <section className='space-y-3'>
      <div>
        <h2 className='text-xl font-semibold'>
          {t('operations:purchasing.receipts.title')}
        </h2>
        <p className='text-sm text-muted-foreground'>
          {t('operations:purchasing.receipts.description')}
        </p>
      </div>
      <div className='flex flex-wrap items-center gap-3'>
        <div className='flex items-center gap-2'>
          <Label htmlFor={lineFilterId} className='font-normal'>
            {t('operations:purchasing.receipts.lineFilter')}
          </Label>
          <Select
            value={lineFilter}
            onValueChange={(value) => {
              setLineFilter(value)
              setPage(0)
            }}
          >
            <SelectTrigger id={lineFilterId} className='w-56'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value='all'>
                {t('operations:purchasing.receipts.allLines')}
              </SelectItem>
              {lines.map((line) => (
                <SelectItem key={line.uuid} value={line.uuid}>
                  {line.item?.name ??
                    t('operations:purchasing.receipts.lineFallback', {
                      uuid: shortUuid(line.uuid),
                    })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className='flex items-center gap-2'>
          <Label htmlFor={branchFilterId} className='font-normal'>
            {t('operations:purchasing.receipts.branchFilter')}
          </Label>
          <Select
            value={branchFilter}
            onValueChange={(value) => {
              setBranchFilter(value)
              setPage(0)
            }}
          >
            <SelectTrigger id={branchFilterId} className='w-56'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value='all'>
                {t('operations:purchasing.receipts.allBranches')}
              </SelectItem>
              {(branches.data ?? []).map((branch) => (
                <SelectItem key={branch.uuid} value={branch.uuid}>
                  {branch.name}
                  {branch.active ? '' : t('operations:common.inactiveSuffix')}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {receipts.isPending && (
        <p role='status'>{t('operations:purchasing.receipts.loading')}</p>
      )}
      {receipts.isError && (
        <p role='alert'>
          {errorMessage(receipts.error)}{' '}
          <Button variant='outline' onClick={() => void receipts.refetch()}>
            {t('operations:common.retry')}
          </Button>
        </p>
      )}
      <Table>
        <caption className='sr-only'>
          {t('operations:purchasing.receipts.caption')}
        </caption>
        <TableHeader>
          <TableRow>
            <TableHead>
              {t('operations:purchasing.receipts.columns.when')}
            </TableHead>
            <TableHead>
              {t('operations:purchasing.receipts.columns.event')}
            </TableHead>
            <TableHead>
              {t('operations:purchasing.receipts.columns.destination')}
            </TableHead>
            <TableHead>
              {t('operations:purchasing.receipts.columns.line')}
            </TableHead>
            <TableHead>
              {t('operations:purchasing.receipts.columns.quantity')}
            </TableHead>
            <TableHead>
              {t('operations:purchasing.receipts.columns.stockQuantity')}
            </TableHead>
            <TableHead>
              {t('operations:purchasing.receipts.columns.unit')}
            </TableHead>
            <TableHead>
              {t('operations:purchasing.receipts.columns.unitPrice')}
            </TableHead>
            <TableHead>
              {t('operations:purchasing.receipts.columns.discount')}
            </TableHead>
            <TableHead>
              {t('operations:purchasing.receipts.columns.notes')}
            </TableHead>
            <TableHead>
              {t('operations:purchasing.receipts.columns.recordedBy')}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(receipts.data?.items ?? []).map((receipt) => (
            <ReceiptRow
              key={receipt.uuid}
              receipt={receipt}
              line={linesByUuid.get(receipt.lineUuid)}
            />
          ))}
          {(receipts.data?.items ?? []).length === 0 && (
            <TableRow>
              <TableCell colSpan={11}>
                {t('operations:purchasing.receipts.empty')}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <TablePagination
        pageIndex={page}
        pageSize={pageSize}
        total={receipts.data?.total ?? 0}
        loading={receipts.isFetching}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />
    </section>
  )
}
