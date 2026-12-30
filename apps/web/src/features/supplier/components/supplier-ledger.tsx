import { useState } from 'react'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { toast } from 'sonner'
import {
  captureBranchScope,
  isBranchScopeCurrent,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
import {
  organizationLocation,
  useOrganizationScope,
} from '@/lib/organization-navigation'
import { organizationCacheScope } from '@/lib/tenant'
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
  MetricStrip,
  MetricTile,
  PageErrorState,
  SectionCard,
} from '@/components/layout/page-primitives'
import { errorMessage, supplierLedgerApi } from '@/features/finance/api'
import { invalidateFinanceEntryCaches } from '@/features/finance/cache'
import { MoneyForm } from '@/features/finance/components/money-form'
import {
  supplierEntryKindLabel,
  type MoneyInput,
} from '@/features/finance/model'

export function SupplierLedgerPanel({
  supplierUuid,
  supplierName,
}: {
  supplierUuid: string
  supplierName: string
}) {
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const client = useQueryClient()
  const scope = organizationCacheScope()
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(10)
  const [paymentOpen, setPaymentOpen] = useState(false)
  const ledger = useQuery({
    queryKey: ['supplier-ledger', scope, 'list', supplierUuid, page, pageSize],
    queryFn: () => supplierLedgerApi.ledger(supplierUuid, { page, pageSize }),
    placeholderData: keepPreviousData,
  })
  const payment = useMutation({
    mutationFn: (input: { body: MoneyInput; captured: CapturedBranchScope }) =>
      supplierLedgerApi.payment(
        supplierUuid,
        input.body,
        input.captured.branchUuid
      ),
    onSuccess: async (_entry, { captured }) => {
      await Promise.all([
        client.invalidateQueries({
          queryKey: ['supplier-ledger', captured.organizationScope],
        }),
        invalidateFinanceEntryCaches(client, captured),
      ])
      if (!isBranchScopeCurrent(captured)) return
      setPaymentOpen(false)
      toast.success(t('operations:supplier.ledger.paymentRecorded'))
    },
    onError: (caught, { captured }) => {
      if (isBranchScopeCurrent(captured)) toast.error(errorMessage(caught))
    },
  })
  const data = ledger.data
  const pending = payment.isPending
  const activeError = payment.error
  return (
    <>
      <SectionCard
        title={t('operations:supplier.ledger.title')}
        description={t('operations:supplier.ledger.description')}
        actions={
          <Button
            type='button'
            onClick={() => {
              payment.reset()
              setPaymentOpen(true)
            }}
          >
            {t('operations:supplier.ledger.recordPayment')}
          </Button>
        }
      >
        {ledger.isPending && (
          <p role='status' className='text-sm text-muted-foreground'>
            {t('operations:supplier.ledger.loading')}
          </p>
        )}
        {ledger.isError && (
          <PageErrorState
            message={errorMessage(ledger.error)}
            retryLabel={t('operations:common.retry')}
            onRetry={() => void ledger.refetch()}
          />
        )}
        {data && !ledger.isError && (
          <MetricStrip columns={3}>
            <MetricTile
              emphasis
              label={t('operations:supplier.ledger.fields.outstanding')}
              value={`${data.outstanding} TRY`}
              hint={
                data.outstanding.startsWith('-')
                  ? t('operations:supplier.ledger.negativeBalance')
                  : undefined
              }
            />
            <MetricTile
              label={t('operations:supplier.ledger.fields.pendingProvision')}
              value={`${data.pendingProvision} TRY`}
              hint={
                data.pendingPricingCount > 0
                  ? t('operations:supplier.ledger.pendingPricing', {
                      count: data.pendingPricingCount,
                    })
                  : undefined
              }
            />
            <MetricTile
              label={t(
                'operations:supplier.ledger.fields.projectedOutstanding'
              )}
              value={`${data.projectedOutstanding} TRY`}
            />
          </MetricStrip>
        )}
        <Table>
          <caption className='sr-only'>
            {t('operations:supplier.ledger.caption', {
              supplier: supplierName,
            })}
          </caption>
          <TableHeader>
            <TableRow>
              <TableHead>
                {t('operations:supplier.ledger.columns.date')}
              </TableHead>
              <TableHead>
                {t('operations:supplier.ledger.columns.type')}
              </TableHead>
              <TableHead className='text-end'>
                {t('operations:supplier.ledger.columns.amount')}
              </TableHead>
              <TableHead>
                {t('operations:supplier.ledger.columns.note')}
              </TableHead>
              <TableHead>
                {t('operations:supplier.ledger.columns.sourceBranch')}
              </TableHead>
              <TableHead>
                {t('operations:supplier.ledger.columns.reference')}
              </TableHead>
              <TableHead>
                {t('operations:supplier.ledger.columns.status')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(data?.items ?? []).map((entry) => (
              <TableRow key={entry.uuid}>
                <TableCell className='tabular-nums'>
                  {entry.occurredAt}
                </TableCell>
                <TableCell>{supplierEntryKindLabel(entry.kind)}</TableCell>
                <TableCell className='text-end font-medium tabular-nums'>
                  {entry.amount} TRY
                </TableCell>
                <TableCell>{entry.note || '—'}</TableCell>
                <TableCell>
                  {entry.branchName ??
                    t('operations:supplier.ledger.companyWide')}
                </TableCell>
                <TableCell>
                  {entry.invoiceUuid != null ? (
                    <Link
                      {...organizationLocation(
                        organizationSlug,
                        branchUuid,
                        '/finance/invoices/$invoiceId',
                        { invoiceId: entry.invoiceUuid }
                      )}
                      className='text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                    >
                      {t('operations:supplier.ledger.invoice')}
                    </Link>
                  ) : entry.purchaseOrderUuid != null ? (
                    <Link
                      {...organizationLocation(
                        organizationSlug,
                        entry.branchUuid,
                        '/purchasing/$orderId',
                        { orderId: entry.purchaseOrderUuid }
                      )}
                      className='text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                    >
                      {entry.purchaseOrderReference ??
                        t('operations:supplier.ledger.purchaseOrder')}
                    </Link>
                  ) : entry.transactionUuid != null ? (
                    <Link
                      {...organizationLocation(
                        organizationSlug,
                        branchUuid,
                        '/finance/transactions/$transactionId',
                        { transactionId: entry.transactionUuid }
                      )}
                      className='text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                    >
                      {t('operations:supplier.ledger.transaction')}
                    </Link>
                  ) : (
                    '—'
                  )}
                </TableCell>
                <TableCell>
                  <StatusBadge tone='positive'>
                    {t('operations:supplier.ledger.posted')}
                  </StatusBadge>
                </TableCell>
              </TableRow>
            ))}
            {(data?.items ?? []).length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className='py-8 text-center text-muted-foreground'
                >
                  {t('operations:supplier.ledger.empty')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        <TablePagination
          pageIndex={page}
          pageSize={pageSize}
          total={data?.total ?? 0}
          loading={ledger.isFetching}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </SectionCard>
      {paymentOpen && (
        <MoneyForm
          title={t('operations:supplier.ledger.paymentFormTitle')}
          description={t('operations:supplier.ledger.paymentFormDescription')}
          submitLabel={t('operations:supplier.ledger.recordPayment')}
          pending={pending}
          error={activeError}
          onClose={() => {
            if (!pending) setPaymentOpen(false)
          }}
          onSubmit={(body) => {
            payment.mutate({ body, captured: captureBranchScope(branchUuid) })
          }}
        />
      )}
    </>
  )
}
