import { useState } from 'react'
import axios from 'axios'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
import { toast } from 'sonner'
import {
  captureBranchScope,
  isBranchScopeCurrent,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { locale, t } from '@/lib/i18n'
import {
  organizationLocation,
  useOrganizationResourceParams,
  useOrganizationScope,
} from '@/lib/organization-navigation'
import { parseResourceUuid } from '@/lib/resource-uuid'
import { organizationCacheScope } from '@/lib/tenant'
import { Button } from '@/components/ui/button'
import { StatusBadge, type StatusTone } from '@/components/ui/status-badge'
import { ConfirmDialog } from '@/components/confirm-dialog'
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
import { errorMessage, financeApi } from '../api'
import {
  invalidateFinanceEntryCaches,
  invalidateFinancialProjections,
} from '../cache'
import { ManualTransactionForm } from '../components/manual-transaction-form'
import {
  transactionKindLabel,
  transactionStatusLabel,
  type DraftTransactionPatch,
  type FinanceTransaction,
} from '../model'

function transactionTone(row: FinanceTransaction): StatusTone {
  if (row.status === 'posted') return 'positive'
  if (row.status === 'draft') return 'warning'
  return 'neutral'
}

export function FinanceTransactionDetail() {
  const { transactionId } = useOrganizationResourceParams()
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const client = useQueryClient()
  const scope = organizationCacheScope()
  const uuid =
    transactionId === undefined ? null : parseResourceUuid(transactionId)
  const [editing, setEditing] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const transaction = useQuery({
    queryKey: ['finance', scope, 'transactions', 'detail', uuid],
    queryFn: () => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      return financeApi.transaction(uuid)
    },
    enabled: uuid !== null,
  })
  const invalidate = async (captured: CapturedBranchScope) => {
    await Promise.all([
      invalidateFinanceEntryCaches(client, captured),
      client.invalidateQueries({
        queryKey: ['invoices', captured.organizationScope],
      }),
      client.invalidateQueries({
        queryKey: ['supplier-ledger', captured.organizationScope],
      }),
      invalidateFinancialProjections(client, captured, 'sales'),
      invalidateFinancialProjections(client, captured, 'personnel'),
    ])
  }
  const showError = (
    caught: unknown,
    { captured }: { captured: CapturedBranchScope }
  ) => {
    if (isBranchScopeCurrent(captured)) toast.error(errorMessage(caught))
  }
  const update = useMutation({
    mutationFn: (input: {
      uuid: string
      body: DraftTransactionPatch
      captured: CapturedBranchScope
    }) =>
      financeApi.patchDraft(input.uuid, input.body, input.captured.branchUuid),
    onSuccess: async (_updated, { captured }) => {
      await invalidate(captured)
      if (!isBranchScopeCurrent(captured)) return
      setEditing(false)
      toast.success(t('operations:finance.transactions.updated'))
    },
    onError: showError,
  })
  const post = useMutation({
    mutationFn: (input: {
      uuid: string
      version: number
      captured: CapturedBranchScope
    }) =>
      financeApi.postDraft(
        input.uuid,
        input.version,
        input.captured.branchUuid
      ),
    onSuccess: async (_posted, { captured }) => {
      await invalidate(captured)
      if (!isBranchScopeCurrent(captured)) return
      toast.success(t('operations:finance.transactions.posted'))
    },
    onError: showError,
  })
  const cancel = useMutation({
    mutationFn: (input: {
      uuid: string
      version: number
      captured: CapturedBranchScope
    }) => financeApi.cancelDraft(input.uuid, input.version),
    onSuccess: async (_cancelled, { captured }) => {
      await invalidate(captured)
      if (!isBranchScopeCurrent(captured)) return
      setCancelling(false)
      toast.success(t('operations:finance.transactions.cancelled'))
    },
    onError: showError,
  })
  const detailStatus =
    transaction.error && axios.isAxiosError(transaction.error)
      ? transaction.error.response?.status
      : undefined
  const record = transaction.data
  const isDraft = record?.status === 'draft'

  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <PageHeader
          back={
            <Link
              {...organizationLocation(
                organizationSlug,
                branchUuid,
                '/finance/transactions'
              )}
              className='inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
            >
              <ArrowLeftIcon size={14} aria-hidden='true' />
              {t('operations:finance.detail.back')}
            </Link>
          }
          title={
            record && !transaction.isError
              ? transactionKindLabel(record.kind)
              : t('operations:finance.detail.title')
          }
          badge={
            record && !transaction.isError ? (
              <StatusBadge tone={transactionTone(record)}>
                {transactionStatusLabel(record)}
              </StatusBadge>
            ) : null
          }
          actions={
            record && !transaction.isError ? (
              <>
                {isDraft && (
                  <>
                    <Button
                      type='button'
                      variant='outline'
                      onClick={() => {
                        update.reset()
                        setEditing(true)
                      }}
                    >
                      {t('operations:finance.transactions.edit')}
                    </Button>
                    <Button
                      type='button'
                      onClick={() =>
                        post.mutate({
                          uuid: record.uuid,
                          version: record.version,
                          captured: captureBranchScope(branchUuid),
                        })
                      }
                      disabled={post.isPending}
                    >
                      {t('operations:finance.transactions.post')}
                    </Button>
                    <Button
                      type='button'
                      variant='destructive'
                      onClick={() => {
                        cancel.reset()
                        setCancelling(true)
                      }}
                    >
                      {t('operations:finance.transactions.cancelDraft')}
                    </Button>
                  </>
                )}
              </>
            ) : null
          }
        />

        {uuid === null && (
          <PageErrorState message={t('operations:finance.detail.notFound')} />
        )}
        {uuid !== null && transaction.isPending && (
          <DetailLoadingSkeleton
            label={t('operations:finance.detail.loading')}
          />
        )}
        {uuid !== null && transaction.isError && detailStatus === 404 && (
          <PageErrorState message={t('operations:finance.detail.notFound')} />
        )}
        {uuid !== null && transaction.isError && detailStatus !== 404 && (
          <PageErrorState
            message={errorMessage(transaction.error)}
            retryLabel={t('operations:common.retry')}
            onRetry={() => void transaction.refetch()}
          />
        )}

        {record && !transaction.isError && (
          <>
            <MetricStrip columns={3}>
              <MetricTile
                emphasis
                label={t('operations:finance.detail.fields.amount')}
                value={`${record.amount} TRY`}
                hint={record.occurredAt}
              />
              <MetricTile
                label={t('operations:finance.transactions.columns.debit')}
                value={
                  <Link
                    {...organizationLocation(
                      organizationSlug,
                      branchUuid,
                      '/finance/ledgers/$ledgerId',
                      { ledgerId: record.debitLedgerUuid }
                    )}
                    className='text-lg font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                  >
                    {record.debitLedgerName}
                  </Link>
                }
              />
              <MetricTile
                label={t('operations:finance.transactions.columns.credit')}
                value={
                  <Link
                    {...organizationLocation(
                      organizationSlug,
                      branchUuid,
                      '/finance/ledgers/$ledgerId',
                      { ledgerId: record.creditLedgerUuid }
                    )}
                    className='text-lg font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                  >
                    {record.creditLedgerName}
                  </Link>
                }
              />
            </MetricStrip>

            <SectionCard
              title={t('operations:finance.detail.sectionTitle')}
              description={t('operations:finance.detail.hint')}
            >
              <KeyValueGrid columns={3}>
                <KeyValueItem
                  label={t('operations:finance.detail.fields.type')}
                  value={transactionKindLabel(record.kind)}
                />
                <KeyValueItem
                  label={t('operations:finance.detail.fields.date')}
                  value={record.occurredAt}
                  numeric
                />
                <KeyValueItem
                  label={t('operations:finance.detail.fields.sourceBranch')}
                  value={
                    record.branchName ??
                    (record.branchUuid
                      ? record.branchUuid
                      : t('operations:finance.detail.companyWideEntry'))
                  }
                />
                <KeyValueItem
                  label={t('operations:finance.detail.fields.recorded')}
                  value={new Date(record.createdAt).toLocaleString(locale)}
                  numeric
                />
                {record.supplierUuid != null && (
                  <KeyValueItem
                    label={t('operations:finance.detail.fields.supplier')}
                    value={
                      <Link
                        {...organizationLocation(
                          organizationSlug,
                          branchUuid,
                          '/supplier/$supplierId',
                          { supplierId: record.supplierUuid }
                        )}
                        className='text-primary underline underline-offset-4 hover:text-primary-hover focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                      >
                        {record.supplierName ?? record.supplierUuid}
                      </Link>
                    }
                  />
                )}
                {record.purchaseOrderUuid != null && (
                  <KeyValueItem
                    label={t('operations:finance.detail.fields.purchaseOrder')}
                    value={
                      <Link
                        {...organizationLocation(
                          organizationSlug,
                          record.branchUuid,
                          '/purchasing/$orderId',
                          { orderId: record.purchaseOrderUuid }
                        )}
                        className='text-primary underline underline-offset-4 hover:text-primary-hover focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                      >
                        {record.purchaseOrderReference ??
                          record.purchaseOrderUuid}
                      </Link>
                    }
                  />
                )}
                {record.invoiceUuid != null && (
                  <KeyValueItem
                    label={t('operations:finance.detail.fields.invoice')}
                    value={
                      <Link
                        {...organizationLocation(
                          organizationSlug,
                          branchUuid,
                          '/finance/invoices/$invoiceId',
                          { invoiceId: record.invoiceUuid }
                        )}
                        className='text-primary underline underline-offset-4 hover:text-primary-hover focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                      >
                        {record.invoiceUuid}
                      </Link>
                    }
                  />
                )}
                {record.saleUuid != null && (
                  <KeyValueItem
                    label={t('operations:finance.detail.fields.sale')}
                    value={
                      <Link
                        {...organizationLocation(
                          organizationSlug,
                          record.branchUuid,
                          '/sales/$saleId',
                          { saleId: record.saleUuid }
                        )}
                        className='text-primary underline underline-offset-4 hover:text-primary-hover focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                      >
                        {record.saleReference ?? record.saleUuid}
                      </Link>
                    }
                  />
                )}
                <KeyValueItem
                  spanFull
                  label={t('operations:finance.detail.fields.note')}
                  value={record.note || '—'}
                />
              </KeyValueGrid>
            </SectionCard>
          </>
        )}
      </Main>
      {record && editing && isDraft && (
        <ManualTransactionForm
          draft={record}
          pending={update.isPending}
          error={update.error}
          onClose={() => {
            if (!update.isPending) setEditing(false)
          }}
          onUpdate={(body) =>
            update.mutate({
              uuid: record.uuid,
              body,
              captured: captureBranchScope(branchUuid),
            })
          }
        />
      )}
      <ConfirmDialog
        open={cancelling && isDraft}
        onOpenChange={(open) => {
          if (!open && cancel.isPending) return
          if (!open) setCancelling(false)
        }}
        title={t('operations:finance.transactions.cancelTitle')}
        desc={t('operations:finance.transactions.cancelDescription')}
        cancelBtnText={t('operations:finance.detail.keepEntry')}
        confirmText={t('operations:finance.transactions.cancelDraft')}
        destructive
        disabled={!record}
        isLoading={cancel.isPending}
        handleConfirm={() => {
          if (record)
            cancel.mutate({
              uuid: record.uuid,
              version: record.version,
              captured: captureBranchScope(branchUuid),
            })
        }}
      >
        {cancel.isError && (
          <p role='alert' className='text-sm text-destructive'>
            {errorMessage(cancel.error)}
          </p>
        )}
      </ConfirmDialog>
    </>
  )
}
