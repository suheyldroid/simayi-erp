import { useState } from 'react'
import axios from 'axios'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
import { toast } from 'sonner'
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
import { errorMessage, invalidateInvoiceCaches, invoicesApi } from './api'
import { InvoiceForm } from './components/invoice-form'
import {
  invoiceDiscountTypeLabel,
  invoiceDocumentTypeLabel,
  invoiceKindLabel,
  invoiceStatusLabel,
  type InvoicePatchInput,
  type InvoiceStatus,
} from './model'

function invoiceStatusTone(status: InvoiceStatus): StatusTone {
  if (status === 'posted') return 'positive'
  if (status === 'draft') return 'warning'
  return 'neutral'
}

export function FinanceInvoiceDetail() {
  const { invoiceId } = useOrganizationResourceParams()
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const client = useQueryClient()
  const scope = organizationCacheScope()
  const uuid = invoiceId === undefined ? null : parseResourceUuid(invoiceId)
  const [editing, setEditing] = useState(false)
  const [posting, setPosting] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const invoice = useQuery({
    queryKey: ['invoices', scope, 'detail', uuid],
    queryFn: () => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      return invoicesApi.get(uuid)
    },
    enabled: uuid !== null,
  })
  const record = invoice.data
  const update = useMutation({
    mutationFn: (input: {
      uuid: string
      body: InvoicePatchInput
      organizationScope: string
    }) => invoicesApi.update(input.uuid, input.body),
    onSuccess: async (_next, input) => {
      setEditing(false)
      await invalidateInvoiceCaches(client, input.organizationScope)
      toast.success(t('operations:finance.invoices.detail.updated'))
    },
    onError: (caught) => toast.error(errorMessage(caught)),
  })
  const post = useMutation({
    mutationFn: (input: {
      uuid: string
      version: number
      organizationScope: string
    }) => invoicesApi.post(input.uuid, input.version),
    onSuccess: async (_next, input) => {
      setPosting(false)
      await invalidateInvoiceCaches(client, input.organizationScope)
      toast.success(t('operations:finance.invoices.detail.posted'))
    },
    onError: (caught) => toast.error(errorMessage(caught)),
  })
  const cancel = useMutation({
    mutationFn: (input: {
      uuid: string
      version: number
      organizationScope: string
    }) => invoicesApi.cancel(input.uuid, input.version),
    onSuccess: async (_next, input) => {
      setCancelling(false)
      await invalidateInvoiceCaches(client, input.organizationScope)
      toast.success(t('operations:finance.invoices.detail.cancelled'))
    },
    onError: (caught) => toast.error(errorMessage(caught)),
  })

  const detailStatus =
    invoice.error && axios.isAxiosError(invoice.error)
      ? invoice.error.response?.status
      : undefined
  const isDraft = record?.status === 'draft'
  const needsDocument =
    record !== undefined &&
    record.purchaseOrderUuid !== null &&
    record.document === null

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
                '/finance/invoices'
              )}
              className='inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
            >
              <ArrowLeftIcon size={14} aria-hidden='true' />
              {t('operations:finance.invoices.detail.back')}
            </Link>
          }
          title={
            record && !invoice.isError
              ? record.number
              : t('operations:finance.invoices.detail.title')
          }
          badge={
            record && !invoice.isError ? (
              <StatusBadge tone={invoiceStatusTone(record.status)}>
                {invoiceStatusLabel(record.status)}
              </StatusBadge>
            ) : null
          }
          description={
            record && !invoice.isError
              ? `${invoiceKindLabel(record.kind)} · ${invoiceDocumentTypeLabel(record.documentType)} · ${record.supplierSnapshot.name}`
              : undefined
          }
          actions={
            record && !invoice.isError && isDraft ? (
              <>
                <Button
                  type='button'
                  variant='outline'
                  onClick={() => {
                    update.reset()
                    setEditing(true)
                  }}
                >
                  {t('operations:finance.invoices.detail.edit')}
                </Button>
                <Button
                  type='button'
                  disabled={needsDocument}
                  onClick={() => {
                    post.reset()
                    setPosting(true)
                  }}
                >
                  {t('operations:finance.invoices.detail.post')}
                </Button>
                <Button
                  type='button'
                  variant='destructive'
                  onClick={() => {
                    cancel.reset()
                    setCancelling(true)
                  }}
                >
                  {t('operations:finance.invoices.detail.cancel')}
                </Button>
              </>
            ) : null
          }
        />

        {uuid === null && (
          <PageErrorState
            message={t('operations:finance.invoices.detail.notFound')}
          />
        )}
        {uuid !== null && invoice.isPending && (
          <DetailLoadingSkeleton
            label={t('operations:finance.invoices.detail.loading')}
          />
        )}
        {uuid !== null && invoice.isError && detailStatus === 404 && (
          <PageErrorState
            message={t('operations:finance.invoices.detail.notFound')}
          />
        )}
        {uuid !== null && invoice.isError && detailStatus !== 404 && (
          <PageErrorState
            message={errorMessage(invoice.error)}
            retryLabel={t('operations:common.retry')}
            onRetry={() => void invoice.refetch()}
          />
        )}

        {record && !invoice.isError && isDraft && needsDocument && (
          <p role='status' className='text-sm text-muted-foreground'>
            {t('operations:finance.invoices.documents.requiredToPost')}
          </p>
        )}

        {record && !invoice.isError && (
          <>
            <MetricStrip columns={4}>
              <MetricTile
                emphasis
                label={t('operations:finance.invoices.detail.totals.payable')}
                value={`${record.payableTotal} TRY`}
              />
              <MetricTile
                label={t('operations:finance.invoices.detail.totals.total')}
                value={`${record.total} TRY`}
              />
              <MetricTile
                label={t('operations:finance.invoices.detail.totals.vat')}
                value={`${record.vatTotal} TRY`}
              />
              <MetricTile
                label={t(
                  'operations:finance.invoices.detail.totals.depositOffset'
                )}
                value={`${record.depositOffset} TRY`}
              />
            </MetricStrip>

            <div className='grid gap-6 lg:grid-cols-2'>
              <SectionCard
                title={t('operations:finance.invoices.detail.sectionTitle')}
                description={
                  isDraft
                    ? t('operations:finance.invoices.detail.noStockMovement')
                    : `${t('operations:finance.invoices.detail.noStockMovement')} ${t('operations:finance.invoices.detail.readOnly')}`
                }
              >
                <KeyValueGrid columns={2}>
                  <KeyValueItem
                    label={t(
                      'operations:finance.invoices.detail.fields.number'
                    )}
                    value={record.number}
                    numeric
                  />
                  <KeyValueItem
                    label={t('operations:finance.invoices.detail.fields.kind')}
                    value={invoiceKindLabel(record.kind)}
                  />
                  <KeyValueItem
                    label={t(
                      'operations:finance.invoices.detail.fields.documentType'
                    )}
                    value={invoiceDocumentTypeLabel(record.documentType)}
                  />
                  <KeyValueItem
                    label={t('operations:finance.invoices.detail.fields.date')}
                    value={record.date}
                    numeric
                  />
                  <KeyValueItem
                    label={t(
                      'operations:finance.invoices.detail.fields.dueDate'
                    )}
                    value={record.dueDate ?? '—'}
                    numeric
                  />
                  <KeyValueItem
                    label={t(
                      'operations:finance.invoices.detail.fields.purchaseOrder'
                    )}
                    value={
                      record.purchaseOrderUuid === null ? (
                        t('operations:finance.invoices.detail.noPurchaseOrder')
                      ) : (
                        <Link
                          {...organizationLocation(
                            organizationSlug,
                            null,
                            '/purchasing/$orderId',
                            { orderId: record.purchaseOrderUuid }
                          )}
                          className='text-primary underline underline-offset-4 hover:text-primary-hover focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                        >
                          {record.purchaseOrderReference ??
                            record.purchaseOrderUuid}
                        </Link>
                      )
                    }
                  />
                  <KeyValueItem
                    label={t(
                      'operations:finance.invoices.detail.fields.recorded'
                    )}
                    value={new Date(record.createdAt).toLocaleString(locale)}
                    numeric
                  />
                  <KeyValueItem
                    spanFull
                    label={t('operations:finance.invoices.detail.fields.notes')}
                    value={record.notes || '—'}
                  />
                  <KeyValueItem
                    spanFull
                    label={t('operations:finance.invoices.documents.label')}
                    value={
                      record.document === null ? (
                        t('operations:finance.invoices.documents.none')
                      ) : (
                        <InvoiceDocumentDownload
                          key={record.document.uuid}
                          invoiceUuid={record.uuid}
                          originalName={record.document.originalName}
                        />
                      )
                    }
                  />
                </KeyValueGrid>
              </SectionCard>

              <div className='space-y-6'>
                <SectionCard
                  title={t(
                    'operations:finance.invoices.detail.supplierSnapshot'
                  )}
                >
                  <KeyValueGrid columns={2}>
                    <KeyValueItem
                      label={t('operations:finance.invoices.form.snapshotName')}
                      value={record.supplierSnapshot.name}
                    />
                    <KeyValueItem
                      label={t('operations:finance.invoices.form.taxId')}
                      value={record.supplierSnapshot.taxId || '—'}
                      numeric
                    />
                    <KeyValueItem
                      spanFull
                      label={t('operations:finance.invoices.form.address')}
                      value={
                        [
                          record.supplierSnapshot.line1,
                          record.supplierSnapshot.line2,
                          record.supplierSnapshot.postalCode,
                          record.supplierSnapshot.postalCity,
                          record.supplierSnapshot.province,
                          record.supplierSnapshot.country,
                        ]
                          .filter((part) => part.trim() !== '')
                          .join(' / ') ||
                        t('operations:finance.invoices.form.noAddress')
                      }
                    />
                  </KeyValueGrid>
                </SectionCard>

                <SectionCard
                  title={t('operations:finance.invoices.detail.totalsTitle')}
                  description={t(
                    'operations:finance.invoices.form.depositHint'
                  )}
                >
                  <KeyValueGrid columns={2}>
                    <KeyValueItem
                      label={t(
                        'operations:finance.invoices.detail.totals.subtotal'
                      )}
                      value={`${record.subtotal} TRY`}
                      numeric
                    />
                    <KeyValueItem
                      label={t(
                        'operations:finance.invoices.detail.totals.discount'
                      )}
                      value={`${invoiceDiscountTypeLabel(record.discountType)}${
                        record.discountType === 'percent'
                          ? ` %${record.discountValue}`
                          : record.discountType === 'amount'
                            ? ` ${record.discountValue} TRY`
                            : ''
                      } · ${record.discountTotal} TRY`}
                      numeric
                    />
                    <KeyValueItem
                      label={t('operations:finance.invoices.detail.totals.vat')}
                      value={`${record.vatTotal} TRY`}
                      numeric
                    />
                    <KeyValueItem
                      label={t(
                        'operations:finance.invoices.detail.totals.total'
                      )}
                      value={
                        <span className='font-semibold'>
                          {record.total} TRY
                        </span>
                      }
                      numeric
                    />
                    <KeyValueItem
                      label={t(
                        'operations:finance.invoices.detail.totals.depositOffset'
                      )}
                      value={`${record.depositOffset} TRY`}
                      numeric
                    />
                    <KeyValueItem
                      label={t(
                        'operations:finance.invoices.detail.totals.payable'
                      )}
                      value={
                        <span className='font-semibold'>
                          {record.payableTotal} TRY
                        </span>
                      }
                      numeric
                    />
                  </KeyValueGrid>
                </SectionCard>
              </div>
            </div>
          </>
        )}
      </Main>

      {record && editing && record.status === 'draft' && (
        <InvoiceForm
          key={record.uuid}
          record={record}
          pending={update.isPending}
          error={update.error}
          onClose={() => {
            if (!update.isPending) setEditing(false)
          }}
          onUpdate={(body) =>
            update.mutate({ uuid: record.uuid, body, organizationScope: scope })
          }
        />
      )}
      <ConfirmDialog
        open={posting && isDraft}
        onOpenChange={(open) => {
          if (!open && post.isPending) return
          if (!open) setPosting(false)
        }}
        title={t('operations:finance.invoices.detail.postTitle')}
        desc={t('operations:finance.invoices.detail.postDescription')}
        cancelBtnText={t('operations:finance.invoices.detail.keepDraft')}
        confirmText={t('operations:finance.invoices.detail.post')}
        disabled={!record || needsDocument}
        isLoading={post.isPending}
        handleConfirm={() => {
          if (record && !needsDocument)
            post.mutate({
              uuid: record.uuid,
              version: record.version,
              organizationScope: scope,
            })
        }}
      >
        {post.isError && (
          <p role='alert' className='text-sm text-destructive'>
            {errorMessage(post.error)}
          </p>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={cancelling && isDraft}
        onOpenChange={(open) => {
          if (!open && cancel.isPending) return
          if (!open) setCancelling(false)
        }}
        title={t('operations:finance.invoices.detail.cancelTitle')}
        desc={t('operations:finance.invoices.detail.cancelDescription')}
        cancelBtnText={t('operations:finance.invoices.detail.keepDraft')}
        confirmText={t('operations:finance.invoices.detail.cancel')}
        destructive
        disabled={!record}
        isLoading={cancel.isPending}
        handleConfirm={() => {
          if (record)
            cancel.mutate({
              uuid: record.uuid,
              version: record.version,
              organizationScope: scope,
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

function InvoiceDocumentDownload({
  invoiceUuid,
  originalName,
}: {
  invoiceUuid: string
  originalName: string
}) {
  const download = useMutation({ mutationFn: invoicesApi.downloadDocument })
  const status = axios.isAxiosError(download.error)
    ? download.error.response?.status
    : undefined

  return (
    <div className='space-y-2'>
      <div className='flex flex-wrap items-center gap-2'>
        <span className='wrap-anywhere'>{originalName}</span>
        <Button
          type='button'
          variant='outline'
          size='sm'
          disabled={download.isPending}
          onClick={() =>
            download.mutate(invoiceUuid, {
              onSuccess: (blob) => {
                const url = URL.createObjectURL(blob)
                const anchor = document.createElement('a')
                anchor.href = url
                anchor.download = originalName
                anchor.click()
                URL.revokeObjectURL(url)
              },
            })
          }
        >
          {download.isPending
            ? t('operations:finance.invoices.documents.downloading')
            : t('operations:finance.invoices.documents.download')}
        </Button>
      </div>
      {download.isError && (
        <p role='alert' className='text-sm text-destructive'>
          {status === 404
            ? t('operations:finance.invoices.documents.unavailable')
            : t('operations:finance.invoices.documents.downloadFailed', {
                message: errorMessage(download.error),
              })}
        </p>
      )}
    </div>
  )
}
