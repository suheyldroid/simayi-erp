import { useState } from 'react'
import axios from 'axios'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
import { toast } from 'sonner'
import { t } from '@/lib/i18n'
import { imageUrl } from '@/lib/image-url'
import {
  organizationLocation,
  useOrganizationResourceParams,
  useOrganizationScope,
} from '@/lib/organization-navigation'
import { parseResourceUuid } from '@/lib/resource-uuid'
import { organizationCacheScope } from '@/lib/tenant'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import {
  DetailLoadingSkeleton,
  KeyValueGrid,
  KeyValueItem,
  PageErrorState,
  PageHeader,
  SectionCard,
} from '@/components/layout/page-primitives'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { OrdersDirectory } from '@/features/purchasing/components/orders-directory'
import { errorMessage, supplierApi } from './api'
import { SupplierForm } from './components/supplier-form'
import { SupplierLedgerPanel } from './components/supplier-ledger'
import { formatSupplierAddress } from './format'
import { supplierImagePrefix } from './image-api'
import type { Supplier, SupplierInput } from './model'

export function SupplierDetail() {
  const { supplierId } = useOrganizationResourceParams()
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const uuid = supplierId === undefined ? null : parseResourceUuid(supplierId)
  const client = useQueryClient()
  const navigate = useNavigate()
  const [editing, setEditing] = useState<Supplier | null>(null)
  const [deleting, setDeleting] = useState<Supplier | null>(null)
  const [failedImage, setFailedImage] = useState<string | null>(null)
  const details = useQuery({
    queryKey: ['supplier', organizationCacheScope(), 'detail', uuid],
    queryFn: () => supplierApi.get(uuid as string),
    enabled: uuid !== null,
    refetchOnWindowFocus: false,
  })
  const detailStatus =
    details.error && axios.isAxiosError(details.error)
      ? details.error.response?.status
      : undefined
  const supplier = details.data
  const eligibleRead =
    details.isSuccess &&
    supplier != null &&
    uuid !== null &&
    supplier.uuid === uuid
  const editingEligible =
    eligibleRead && editing != null && editing.uuid === uuid
  const deletingEligible =
    eligibleRead && deleting != null && deleting.uuid === uuid
  const save = useMutation({
    mutationFn: (input: { body: SupplierInput; uuid: string; scope: string }) =>
      supplierApi.save(input.body, input.uuid),
    onSuccess: async (saved, input) => {
      client.setQueryData(
        ['supplier', input.scope, 'detail', saved.uuid],
        saved
      )
      setEditing(null)
      await client.invalidateQueries({
        queryKey: ['supplier', input.scope],
      })
      toast.success(t('operations:supplier.detail.saved'))
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
  const remove = useMutation({
    mutationFn: (target: Supplier) => supplierApi.remove(target.uuid),
    onSuccess: async () => {
      setDeleting(null)
      await client.invalidateQueries({ queryKey: ['supplier'] })
      toast.success(t('operations:supplier.detail.deleted'))
      await navigate(
        organizationLocation(organizationSlug, branchUuid, '/supplier')
      )
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
  const backLink = (
    <Link
      {...organizationLocation(organizationSlug, branchUuid, '/supplier')}
      className='inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
    >
      <ArrowLeftIcon size={14} aria-hidden='true' />
      <span>{t('operations:supplier.detail.back')}</span>
    </Link>
  )
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <PageHeader
          back={backLink}
          title={
            eligibleRead && supplier
              ? supplier.name
              : t('operations:supplier.detail.title')
          }
          badge={
            eligibleRead && supplier ? (
              <StatusBadge tone={supplier.active ? 'positive' : 'neutral'}>
                {supplier.active
                  ? t('operations:supplier.detail.active')
                  : t('operations:supplier.detail.inactive')}
              </StatusBadge>
            ) : undefined
          }
          description={
            eligibleRead && supplier
              ? [
                  supplier.description || null,
                  supplier.taxId
                    ? t('operations:supplier.detail.taxIdSuffix', {
                        taxId: supplier.taxId,
                      }).replace(/^\s*·\s*/, '')
                    : null,
                ]
                  .filter((part): part is string => Boolean(part))
                  .join(' · ') || undefined
              : undefined
          }
          actions={
            eligibleRead && supplier ? (
              <>
                <Button variant='outline' onClick={() => setEditing(supplier)}>
                  {t('operations:supplier.detail.edit')}
                </Button>
                <Button
                  variant='destructive'
                  onClick={() => setDeleting(supplier)}
                >
                  {t('operations:supplier.detail.delete')}
                </Button>
              </>
            ) : undefined
          }
        />
        {uuid === null && (
          <PageErrorState message={t('operations:supplier.detail.notFound')} />
        )}
        {uuid !== null && details.isPending && (
          <DetailLoadingSkeleton
            label={t('operations:supplier.detail.loading')}
          />
        )}
        {details.isError && detailStatus === 404 && (
          <PageErrorState message={t('operations:supplier.detail.notFound')} />
        )}
        {details.isError && detailStatus !== 404 && (
          <PageErrorState
            message={t('operations:supplier.detail.loadError')}
            retryLabel={t('operations:common.retry')}
            onRetry={() => void details.refetch()}
          />
        )}
        {eligibleRead && supplier ? (
          <SectionCard>
            <div className='flex flex-col gap-6 sm:flex-row sm:items-start'>
              {supplier.image ? (
                failedImage === supplier.image ? (
                  <span className='flex size-24 shrink-0 items-center justify-center border border-border-subtle bg-muted px-2 text-center text-xs text-muted-foreground'>
                    {t('operations:supplier.detail.imageUnavailable')}
                  </span>
                ) : (
                  <img
                    src={imageUrl(supplier.image)}
                    alt={t('operations:supplier.detail.imageAlt', {
                      name: supplier.name,
                    })}
                    className='size-24 shrink-0 border border-border-subtle bg-muted object-contain'
                    crossOrigin={
                      supplier.image.startsWith(supplierImagePrefix)
                        ? 'use-credentials'
                        : undefined
                    }
                    onError={() => setFailedImage(supplier.image)}
                  />
                )
              ) : null}
              <KeyValueGrid columns={3} className='flex-1'>
                <KeyValueItem
                  label={t('operations:supplier.detail.contact')}
                  value={
                    <div className='space-y-0.5'>
                      <p>{supplier.contact || '—'}</p>
                      {supplier.contactPhone ? (
                        <p className='text-muted-foreground tabular-nums'>
                          {supplier.contactPhone}
                        </p>
                      ) : null}
                      {supplier.contactRole ? (
                        <p className='text-muted-foreground'>
                          {supplier.contactRole}
                        </p>
                      ) : null}
                    </div>
                  }
                />
                <KeyValueItem
                  label={t('operations:supplier.detail.phone')}
                  value={supplier.phone || '—'}
                  numeric
                />
                <KeyValueItem
                  label={t('operations:supplier.detail.taxId')}
                  value={supplier.taxId || '—'}
                  numeric
                />
                <KeyValueItem
                  label={t('operations:supplier.detail.address')}
                  spanFull
                  value={
                    <div className='space-y-1'>
                      <p>{formatSupplierAddress(supplier) || '—'}</p>
                      <p className='text-muted-foreground'>
                        {t('operations:supplier.detail.shippingNotes', {
                          notes: supplier.shippingNotes || '—',
                        })}
                      </p>
                      <p className='text-muted-foreground'>
                        {t('operations:supplier.detail.internalShippingNotes', {
                          notes: supplier.internalShippingNotes || '—',
                        })}
                      </p>
                      <p className='text-muted-foreground'>
                        {t('operations:supplier.detail.addressLink', {
                          link: supplier.addressLink || '—',
                        })}
                      </p>
                    </div>
                  }
                />
              </KeyValueGrid>
            </div>
          </SectionCard>
        ) : null}
        {eligibleRead && supplier ? (
          <SectionCard
            title={t('operations:supplier.detail.ordersTitle')}
            description={t('operations:supplier.detail.ordersDescription')}
          >
            <OrdersDirectory
              key={`${organizationSlug}:${supplier.uuid}`}
              supplier={{
                uuid: supplier.uuid,
                name: supplier.name,
                contact: supplier.contact,
              }}
              emptyMessage={t('operations:supplier.detail.ordersEmpty')}
            />
          </SectionCard>
        ) : null}
        {eligibleRead && supplier ? (
          <SupplierLedgerPanel
            key={`${organizationSlug}:${supplier.uuid}`}
            supplierUuid={supplier.uuid}
            supplierName={supplier.name}
          />
        ) : null}
        {editingEligible && editing ? (
          <SupplierForm
            supplier={editing}
            pending={save.isPending}
            error={save.error}
            onClose={() => setEditing(null)}
            onSubmit={async (body, scope) => {
              if (!eligibleRead || editing.uuid !== uuid) return
              await save.mutateAsync({ body, uuid: editing.uuid, scope })
            }}
          />
        ) : null}
        {deletingEligible && deleting ? (
          <ConfirmDialog
            open
            onOpenChange={(open) => {
              if (!open && !remove.isPending) setDeleting(null)
            }}
            title={t('operations:supplier.detail.deleteTitle')}
            desc={t('operations:supplier.detail.deleteDescription', {
              name: deleting.name,
            })}
            destructive
            confirmText={t('operations:common.delete')}
            isLoading={remove.isPending}
            handleConfirm={() => {
              if (!eligibleRead || deleting.uuid !== uuid) return
              remove.mutate(deleting)
            }}
          />
        ) : null}
      </Main>
    </>
  )
}
