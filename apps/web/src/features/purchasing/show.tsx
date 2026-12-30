import { useId, useState } from 'react'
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
import { isPositiveDecimal, subtractDecimalStrings } from '@/lib/decimal-string'
import { t } from '@/lib/i18n'
import {
  organizationLocation,
  useOrganizationResourceParams,
} from '@/lib/organization-navigation'
import { parseResourceUuid } from '@/lib/resource-uuid'
import { organizationCacheScope } from '@/lib/tenant'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { StatusBadge } from '@/components/ui/status-badge'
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
import { errorMessage, purchasingApi } from './api'
import { invalidatePurchaseMutationCaches } from './cache'
import { OrderExtras } from './components/order-extras'
import { OrderLines } from './components/order-lines'
import { OrderReceipts } from './components/order-receipts'
import { OrderReceive } from './components/order-receive'
import {
  purchaseOrderStatusLabel,
  purchaseOrderStatusTone,
  remainingQuantity,
} from './model'

export function PurchaseOrderDetail() {
  const { orderId, organizationSlug, branchUuid } =
    useOrganizationResourceParams()
  const uuid = parseResourceUuid(orderId ?? '')
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelTarget, setCancelTarget] = useState<{
    uuid: string
    version: number
    reference: string
  } | null>(null)
  const [acceptIncomplete, setAcceptIncomplete] = useState(false)
  const [completeOpen, setCompleteOpen] = useState(false)
  const acceptIncompleteId = useId()
  const acceptIncompleteLabelId = `${acceptIncompleteId}-label`
  const client = useQueryClient()
  const order = useQuery({
    queryKey: ['purchasing', organizationCacheScope(), 'detail', uuid],
    queryFn: () => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      return purchasingApi.order(uuid)
    },
    enabled: uuid !== null,
  })
  const lines = useQuery({
    queryKey: ['purchasing', organizationCacheScope(), 'lines', uuid],
    queryFn: () => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      return purchasingApi.lines(uuid)
    },
    enabled: uuid !== null,
  })
  const extras = useQuery({
    queryKey: ['purchasing', organizationCacheScope(), 'extras', uuid],
    queryFn: () => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      return purchasingApi.extras(uuid)
    },
    enabled: uuid !== null,
  })
  const record = order.data
  const action = useMutation({
    mutationFn: (input: {
      name: 'place' | 'hold' | 'complete'
      acceptIncomplete?: boolean
      ui: CapturedBranchScope
    }) => {
      if (!order.data) throw new Error(t('operations:common.errors.notLoaded'))
      return purchasingApi.act(order.data.uuid, input.name, {
        version: order.data.version,
        acceptIncomplete: input.acceptIncomplete,
      })
    },
    onSuccess: async (updated, input) => {
      // Completion turns the finance reservation into the exact cash purchase
      // and settles the supplier payable in the same order transaction.
      await invalidatePurchaseMutationCaches(client, input.ui)
      if (!isBranchScopeCurrent(input.ui)) return
      setCompleteOpen(false)
      toast.success(
        t('operations:purchasing.detail.statusToast', {
          status: purchaseOrderStatusLabel(updated.status),
        })
      )
    },
    onError: (caught, input) => {
      if (isBranchScopeCurrent(input.ui)) toast.error(errorMessage(caught))
    },
  })
  const cancelMutation = useMutation({
    mutationFn: (target: {
      uuid: string
      version: number
      ui: CapturedBranchScope
    }) => purchasingApi.act(target.uuid, 'cancel', { version: target.version }),
    onSuccess: async (updated, target) => {
      // Cancelling releases the finance reservation and never debits cash.
      await invalidatePurchaseMutationCaches(client, target.ui)
      if (!isBranchScopeCurrent(target.ui)) return
      setCancelOpen(false)
      setCancelTarget(null)
      toast.success(
        t('operations:purchasing.detail.statusToast', {
          status: purchaseOrderStatusLabel(updated.status),
        })
      )
    },
    onError: (caught, target) => {
      if (isBranchScopeCurrent(target.ui)) toast.error(errorMessage(caught))
    },
  })
  const detailStatus =
    order.error && axios.isAxiosError(order.error)
      ? order.error.response?.status
      : undefined
  const isOpen =
    record?.status === 10 || record?.status === 20 || record?.status === 25
  const receivedLines = lines.data?.items ?? []
  const receivedExtras = extras.data?.items ?? []
  const linesLoaded = lines.isSuccess && extras.isSuccess
  const receivedLinesOnly = receivedLines.filter((line) =>
    isPositiveDecimal(line.received)
  )
  const allReceived =
    linesLoaded &&
    receivedLines.every(
      (line) =>
        !isPositiveDecimal(subtractDecimalStrings(line.quantity, line.received))
    )
  const pricesMet =
    linesLoaded &&
    receivedLinesOnly.every((line) => line.purchasePrice !== null) &&
    receivedExtras.every((extra) => extra.price !== null)
  const partial = linesLoaded && !allReceived
  const remainingLines = receivedLines.filter((line) =>
    isPositiveDecimal(subtractDecimalStrings(line.quantity, line.received))
  )
  const hasReceipts =
    lines.isSuccess &&
    receivedLines.some(
      (line) => isPositiveDecimal(line.received) || line.receiptEventCount > 0
    )
  const canCancel = isOpen && lines.isSuccess && !hasReceipts
  const requirements = [
    {
      label: t('operations:purchasing.detail.requirements.supplier'),
      met: record?.supplierUuid != null,
    },
    {
      label: t('operations:purchasing.detail.requirements.lines'),
      met:
        linesLoaded &&
        (receivedLinesOnly.length > 0 || receivedExtras.length > 0),
    },
    {
      label: t('operations:purchasing.detail.requirements.prices'),
      met: pricesMet,
    },
    {
      label: t('operations:purchasing.detail.requirements.received'),
      met: allReceived || acceptIncomplete,
    },
  ]
  const completable = requirements.every((requirement) => requirement.met)
  const cancelDialogOpen =
    cancelOpen &&
    canCancel &&
    cancelTarget !== null &&
    cancelTarget.uuid === uuid &&
    !order.isError
  const completeDialogOpen =
    completeOpen && record != null && record.status === 20 && !order.isError
  const completeOrder = () => {
    if (action.isPending || !completable) return
    action.mutate({
      name: 'complete',
      acceptIncomplete,
      ui: captureBranchScope(branchUuid),
    })
  }
  const requestComplete = () => {
    if (action.isPending || !completable) return
    action.reset()
    if (partial && pricesMet) {
      setCompleteOpen(true)
      return
    }
    completeOrder()
  }
  const confirmComplete = () => {
    if (action.isPending || !completable) return
    completeOrder()
  }
  const confirmCancel = () => {
    if (cancelMutation.isPending) return
    if (cancelTarget === null || cancelTarget.uuid !== uuid || order.isError) {
      setCancelOpen(false)
      return
    }
    if (!lines.isSuccess || hasReceipts) {
      setCancelOpen(false)
      return
    }
    cancelMutation.mutate({
      uuid: cancelTarget.uuid,
      version: cancelTarget.version,
      ui: captureBranchScope(branchUuid),
    })
  }
  const backLink = (
    <Link
      {...organizationLocation(organizationSlug, branchUuid, '/purchasing')}
      className='inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
    >
      <ArrowLeftIcon size={14} aria-hidden='true' />
      <span>{t('operations:purchasing.detail.back')}</span>
    </Link>
  )
  const originLabel = record
    ? record.branch
      ? `${record.branch.name}${
          record.branch.active ? '' : t('operations:common.inactiveSuffix')
        }`
      : t('operations:purchasing.companyOrigin')
    : '—'
  const totalDisplay =
    record?.totalPrice == null ? '—' : `${record.totalPrice} TRY`
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <PageHeader
          back={backLink}
          title={
            record && !order.isError
              ? t('operations:purchasing.detail.titleWithReference', {
                  reference: record.reference || record.referenceInt,
                })
              : t('operations:purchasing.detail.title')
          }
          badge={
            record && !order.isError ? (
              <StatusBadge tone={purchaseOrderStatusTone(record.status)}>
                {purchaseOrderStatusLabel(record.status)}
              </StatusBadge>
            ) : undefined
          }
          description={
            record && !order.isError
              ? record.description || undefined
              : undefined
          }
          actions={
            record && !order.isError ? (
              <>
                {record.status === 20 && (
                  <Button asChild>
                    <a href='#order-receive'>
                      {t('operations:purchasing.receive.title')}
                    </a>
                  </Button>
                )}
                {(record.status === 10 || record.status === 25) && (
                  <Button
                    type='button'
                    disabled={action.isPending}
                    onClick={() =>
                      action.mutate({
                        name: 'place',
                        ui: captureBranchScope(branchUuid),
                      })
                    }
                  >
                    {t('operations:purchasing.detail.place')}
                  </Button>
                )}
                {record.status === 20 && (
                  <Button
                    type='button'
                    variant='outline'
                    disabled={action.isPending || !completable}
                    onClick={requestComplete}
                  >
                    {t('operations:purchasing.detail.complete')}
                  </Button>
                )}
                {(record.status === 10 || record.status === 20) && (
                  <Button
                    type='button'
                    variant='outline'
                    disabled={action.isPending}
                    onClick={() =>
                      action.mutate({
                        name: 'hold',
                        ui: captureBranchScope(branchUuid),
                      })
                    }
                  >
                    {t('operations:purchasing.detail.hold')}
                  </Button>
                )}
                {canCancel && (
                  <Button
                    type='button'
                    variant='destructive'
                    disabled={action.isPending || cancelMutation.isPending}
                    onClick={() => {
                      cancelMutation.reset()
                      setCancelTarget({
                        uuid: record.uuid,
                        version: record.version,
                        reference:
                          record.reference ||
                          record.referenceInt ||
                          t('operations:purchasing.detail.thisOrder'),
                      })
                      setCancelOpen(true)
                    }}
                  >
                    {t('operations:purchasing.detail.cancel')}
                  </Button>
                )}
              </>
            ) : undefined
          }
        />
        {uuid === null && (
          <PageErrorState
            message={t('operations:purchasing.detail.notFound')}
          />
        )}
        {uuid !== null && order.isPending && (
          <DetailLoadingSkeleton
            label={t('operations:purchasing.detail.loading')}
          />
        )}
        {uuid !== null && order.isError && detailStatus === 404 && (
          <PageErrorState
            message={t('operations:purchasing.detail.notFound')}
          />
        )}
        {uuid !== null && order.isError && detailStatus !== 404 && (
          <PageErrorState
            message={t('operations:purchasing.detail.loadError')}
            retryLabel={t('operations:common.retry')}
            onRetry={() => void order.refetch()}
          />
        )}
        {record && !order.isError && (
          <>
            <MetricStrip columns={4}>
              <MetricTile
                emphasis
                label={t('operations:purchasing.detail.fields.total')}
                value={totalDisplay}
              />
              <MetricTile
                label={t('operations:purchasing.detail.fields.supplier')}
                value={
                  <span className='text-lg'>
                    {record.supplier?.name ?? '—'}
                  </span>
                }
                hint={record.supplierReference || undefined}
              />
              <MetricTile
                label={t('operations:purchasing.detail.fields.origin')}
                value={<span className='text-lg'>{originLabel}</span>}
              />
              <MetricTile
                label={t('operations:purchasing.detail.fields.targetDate')}
                value={record.targetDate ?? '—'}
                hint={record.completeDate ?? record.createdAt}
              />
            </MetricStrip>

            {record.status === 20 && (
              <SectionCard
                title={t('operations:purchasing.detail.requirementsTitle')}
                description={t(
                  'operations:purchasing.detail.requirementsDescription'
                )}
              >
                <ul className='space-y-2.5 text-sm'>
                  {requirements.map((requirement) => (
                    <li
                      key={requirement.label}
                      className='flex flex-wrap items-center gap-3'
                    >
                      <StatusBadge
                        tone={requirement.met ? 'positive' : 'destructive'}
                      >
                        {requirement.met
                          ? t('operations:purchasing.detail.ready')
                          : t('operations:purchasing.detail.missing')}
                      </StatusBadge>
                      <span className='text-foreground'>
                        {requirement.label}
                      </span>
                    </li>
                  ))}
                </ul>
                {!linesLoaded && (
                  <p className='text-sm text-muted-foreground'>
                    {t('operations:purchasing.detail.loadLinesHint')}
                  </p>
                )}
                <div className='flex items-center gap-2 border-t border-border-subtle pt-4'>
                  <Checkbox
                    id={acceptIncompleteId}
                    aria-labelledby={acceptIncompleteLabelId}
                    checked={acceptIncomplete}
                    onCheckedChange={(value) =>
                      setAcceptIncomplete(value === true)
                    }
                  />
                  <Label
                    id={acceptIncompleteLabelId}
                    htmlFor={acceptIncompleteId}
                    className='text-sm leading-snug font-normal'
                  >
                    {t('operations:purchasing.detail.acceptIncomplete')}
                  </Label>
                </div>
              </SectionCard>
            )}

            <SectionCard title={t('operations:purchasing.detail.sectionTitle')}>
              <KeyValueGrid columns={3}>
                <KeyValueItem
                  label={t('operations:purchasing.detail.fields.reference')}
                  value={record.reference || record.referenceInt || '—'}
                />
                <KeyValueItem
                  label={t('operations:purchasing.detail.fields.origin')}
                  value={originLabel}
                />
                <KeyValueItem
                  label={t('operations:purchasing.detail.fields.status')}
                  value={
                    <StatusBadge tone={purchaseOrderStatusTone(record.status)}>
                      {purchaseOrderStatusLabel(record.status)}
                    </StatusBadge>
                  }
                />
                <KeyValueItem
                  label={t('operations:purchasing.detail.fields.supplier')}
                  value={record.supplier?.name ?? '—'}
                />
                <KeyValueItem
                  label={t(
                    'operations:purchasing.detail.fields.supplierReference'
                  )}
                  value={record.supplierReference || '—'}
                />
                <KeyValueItem
                  label={t('operations:purchasing.detail.fields.version')}
                  value={record.version}
                  numeric
                />
                {record.supplier && (
                  <>
                    <KeyValueItem
                      label={t(
                        'operations:purchasing.detail.fields.supplierContact'
                      )}
                      value={
                        [
                          record.supplier.contact,
                          record.supplier.contactPhone,
                          record.supplier.contactRole,
                        ]
                          .filter((value) => value !== '')
                          .join(' · ') || '—'
                      }
                    />
                    <KeyValueItem
                      label={t(
                        'operations:purchasing.detail.fields.supplierAddress'
                      )}
                      spanFull
                      value={
                        [
                          record.supplier.line1,
                          record.supplier.line2,
                          [
                            record.supplier.postalCode,
                            record.supplier.postalCity,
                          ]
                            .filter(Boolean)
                            .join(' '),
                          record.supplier.province,
                          record.supplier.country,
                        ]
                          .filter((value) => value !== '')
                          .join(', ') || '—'
                      }
                    />
                  </>
                )}
                <KeyValueItem
                  label={t('operations:purchasing.detail.fields.createdAt')}
                  value={record.createdAt}
                  numeric
                />
                <KeyValueItem
                  label={t('operations:purchasing.detail.fields.issueDate')}
                  value={record.issueDate ?? '—'}
                  numeric
                />
                <KeyValueItem
                  label={t('operations:purchasing.detail.fields.completeDate')}
                  value={record.completeDate ?? '—'}
                  numeric
                />
                {record.description ? (
                  <KeyValueItem
                    label={t('operations:purchasing.detail.fields.description')}
                    value={record.description}
                    spanFull
                  />
                ) : null}
              </KeyValueGrid>
            </SectionCard>

            <SectionCard>
              <OrderLines
                order={record}
                lines={lines.data?.items ?? []}
                pending={lines.isPending}
                error={lines.isError ? lines.error : null}
                editable={isOpen}
                onRetry={() => void lines.refetch()}
              />
            </SectionCard>

            <SectionCard>
              <OrderExtras
                order={record}
                extras={extras.data?.items ?? []}
                pending={extras.isPending}
                error={extras.isError ? extras.error : null}
                editable={isOpen}
                onRetry={() => void extras.refetch()}
              />
            </SectionCard>

            <SectionCard>
              <OrderReceipts order={record} lines={receivedLines} />
            </SectionCard>

            {record.status === 20 && (
              <div id='order-receive' className='scroll-mt-24'>
                <SectionCard>
                  {lines.isPending && (
                    <p role='status' className='text-sm text-muted-foreground'>
                      {t('operations:purchasing.receive.loading')}
                    </p>
                  )}
                  {lines.isError && (
                    <p role='alert'>
                      {errorMessage(lines.error)}{' '}
                      <Button
                        variant='outline'
                        onClick={() => void lines.refetch()}
                      >
                        {t('operations:common.retry')}
                      </Button>
                    </p>
                  )}
                  {lines.data && (
                    <OrderReceive order={record} lines={lines.data.items} />
                  )}
                </SectionCard>
              </div>
            )}
          </>
        )}
      </Main>
      <ConfirmDialog
        open={completeDialogOpen}
        onOpenChange={(open) => {
          if (!open && action.isPending) return
          setCompleteOpen(open)
        }}
        title={t('operations:purchasing.detail.closeRemainingTitle')}
        desc={t('operations:purchasing.detail.closeRemainingDescription', {
          reference:
            record?.reference ||
            record?.referenceInt ||
            t('operations:purchasing.detail.thisOrder'),
        })}
        cancelBtnText={t('operations:purchasing.detail.keepOpen')}
        confirmText={t('operations:purchasing.detail.closeRemainingConfirm')}
        isLoading={action.isPending}
        disabled={!completable || action.isPending}
        handleConfirm={confirmComplete}
      >
        {remainingLines.length > 0 && (
          <div className='space-y-1 text-sm'>
            <p className='font-medium'>
              {t('operations:purchasing.detail.closeRemainingListTitle')}
            </p>
            <ul className='space-y-1 text-muted-foreground'>
              {remainingLines.map((line) => (
                <li key={line.uuid}>
                  {t('operations:purchasing.detail.closeRemainingLine', {
                    item:
                      line.item?.name ??
                      line.reference ??
                      line.uuid.slice(0, 8),
                    remaining: remainingQuantity(line.quantity, line.received),
                    unit: line.unitCode ?? t('operations:common.unknownUnit'),
                  })}
                </li>
              ))}
            </ul>
          </div>
        )}
        {action.isError && (
          <p role='alert' className='text-sm text-destructive'>
            {errorMessage(action.error)}
          </p>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={cancelDialogOpen}
        onOpenChange={(open) => {
          if (!open && cancelMutation.isPending) return
          if (!open) setCancelTarget(null)
          setCancelOpen(open)
        }}
        title={t('operations:purchasing.detail.cancelTitle')}
        desc={t('operations:purchasing.detail.cancelDescription', {
          reference:
            cancelTarget?.reference ??
            t('operations:purchasing.detail.thisOrder'),
        })}
        cancelBtnText={t('operations:purchasing.detail.keepOrder')}
        confirmText={t('operations:purchasing.detail.cancelConfirm')}
        destructive
        disabled={cancelTarget === null}
        isLoading={cancelMutation.isPending}
        handleConfirm={confirmCancel}
      >
        {cancelMutation.isError && (
          <p role='alert' className='text-sm text-destructive'>
            {errorMessage(cancelMutation.error)}
          </p>
        )}
      </ConfirmDialog>
    </>
  )
}
