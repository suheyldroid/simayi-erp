import { useState } from 'react'
import axios from 'axios'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
import { toast } from 'sonner'
import { useOptionalBranch } from '@/lib/branch-boundary'
import { captureBranchScope, isBranchScopeCurrent } from '@/lib/branch-scope'
import { locale, t } from '@/lib/i18n'
import { invalidateItemStockCaches } from '@/lib/item-stock-cache'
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
import {
  DetailLoadingSkeleton,
  KeyValueGrid,
  KeyValueItem,
  PageErrorState,
  PageHeader,
  SectionCard,
} from '@/components/layout/page-primitives'
import { ItemStockPanel } from '@/features/stock/components/stock-panel'
import { errorMessage, itemApi } from './api'
import { ItemForm } from './components/item-form'
import type { Item } from './model'

const itemLabel = (item: Item) =>
  item.name || item.ipn || t('catalog:items.fallbackName')

function EditItemAction({ item }: { item: Item }) {
  const [draft, setDraft] = useState<Item | null>(null)
  return (
    <>
      <Button type='button' variant='outline' onClick={() => setDraft(item)}>
        {t('catalog:common.edit')}
      </Button>
      <ItemForm
        draft={draft ? { mode: 'edit', item: draft } : null}
        canSubmit={draft != null}
        onOpenChange={(open) => {
          if (!open) setDraft(null)
        }}
      />
    </>
  )
}

function DeleteItemAction({
  item,
  organizationSlug,
}: {
  item: Item
  organizationSlug: string
}) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const { branchUuid } = useOrganizationScope()
  const [target, setTarget] = useState<Item | null>(null)
  const deletion = useMutation({
    mutationFn: (input: { uuid: string; scope: string }) =>
      itemApi.removeItem(input.uuid),
    onSuccess: async (_data, input) => {
      await invalidateItemStockCaches(client, input.scope)
      // Branch balances embed the shared item identity, so every branch stock
      // view of this company is refreshed after the catalog deletion.
      await client.invalidateQueries({
        predicate: (query) =>
          query.queryKey[0] === 'stock' &&
          typeof query.queryKey[1] === 'string' &&
          query.queryKey[1].startsWith(`${input.scope}::`),
      })
      await client.invalidateQueries({ queryKey: ['item-category'] })
      setTarget(null)
      toast.success(t('catalog:items.deletedToast'))
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
  return (
    <>
      <Button
        type='button'
        variant='destructive'
        disabled={deletion.isPending}
        onClick={() => setTarget(item)}
      >
        {t('catalog:common.delete')}
      </Button>
      <ConfirmDialog
        open={target != null}
        onOpenChange={(open) => {
          if (!open) setTarget(null)
        }}
        title={t('catalog:items.deleteTitle')}
        desc={t('catalog:items.deleteDescription')}
        confirmText={t('catalog:common.delete')}
        destructive
        isLoading={deletion.isPending}
        handleConfirm={() => {
          if (!target) return
          const ui = captureBranchScope(branchUuid)
          deletion.mutate(
            { uuid: target.uuid, scope: organizationCacheScope() },
            {
              onSuccess: () => {
                // The catalog write is not aborted by a scope switch; only the
                // scope that confirmed the deletion is redirected.
                if (!isBranchScopeCurrent(ui)) return
                void navigate(
                  organizationLocation(
                    organizationSlug,
                    ui.branchUuid,
                    '/settings/items'
                  )
                )
              },
            }
          )
        }}
      />
    </>
  )
}

export function ItemDetail() {
  const { itemId, organizationSlug, branchUuid } =
    useOrganizationResourceParams()
  const branch = useOptionalBranch()
  const uuid = parseResourceUuid(itemId ?? '')
  const details = useQuery({
    queryKey: ['item', 'items', organizationCacheScope(), 'detail', uuid],
    queryFn: () => itemApi.item(uuid as string),
    enabled: uuid != null,
  })
  const detailStatus =
    details.error && axios.isAxiosError(details.error)
      ? details.error.response?.status
      : undefined
  const item = details.data
  const liveItem =
    uuid !== null &&
    details.isSuccess &&
    !details.isError &&
    item != null &&
    item.uuid === uuid
      ? item
      : null
  const backLink = (
    <Link
      {...organizationLocation(organizationSlug, branchUuid, '/settings/items')}
      className='inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
    >
      <ArrowLeftIcon size={14} aria-hidden='true' />
      <span>{t('catalog:items.back')}</span>
    </Link>
  )
  const metaLine = liveItem
    ? [
        t('catalog:items.meta.id', { uuid: liveItem.uuid }),
        liveItem.ipn
          ? t('catalog:items.meta.ipn', { ipn: liveItem.ipn })
          : null,
        liveItem.category ? liveItem.category.pathstring : null,
        t('catalog:items.meta.version', { version: liveItem.version }),
      ]
        .filter((part) => part !== null)
        .join(' · ')
    : undefined
  return (
    <section className='space-y-8'>
      <PageHeader
        as='h2'
        back={backLink}
        title={liveItem ? itemLabel(liveItem) : t('catalog:items.detailTitle')}
        badge={
          liveItem ? (
            <StatusBadge tone={liveItem.active ? 'positive' : 'neutral'}>
              {liveItem.active
                ? t('catalog:common.active')
                : t('catalog:common.inactive')}
            </StatusBadge>
          ) : undefined
        }
        description={metaLine}
        actions={
          liveItem ? (
            <>
              <EditItemAction
                key={`edit-${organizationSlug}-${liveItem.uuid}`}
                item={liveItem}
              />
              {!liveItem.hasReceipts && (
                <DeleteItemAction
                  key={`delete-${organizationSlug}-${liveItem.uuid}`}
                  item={liveItem}
                  organizationSlug={organizationSlug}
                />
              )}
            </>
          ) : undefined
        }
      />
      {uuid === null && (
        <PageErrorState message={t('catalog:items.notFound')} />
      )}
      {uuid !== null && details.isPending && (
        <DetailLoadingSkeleton label={t('catalog:items.loadingOne')} />
      )}
      {details.isError && detailStatus === 404 && (
        <PageErrorState message={t('catalog:items.notFound')} />
      )}
      {details.isError && detailStatus !== 404 && (
        <PageErrorState
          message={t('catalog:items.loadError')}
          retryLabel={t('catalog:common.retry')}
          onRetry={() => void details.refetch()}
        />
      )}
      {liveItem && item && !details.isError && (
        <>
          <SectionCard title={t('catalog:items.detailTitle')}>
            {item.description && (
              <p className='text-sm leading-relaxed text-foreground'>
                {item.description}
              </p>
            )}
            <KeyValueGrid columns={3}>
              <KeyValueItem
                label={t('catalog:items.fields.category')}
                value={
                  item.category ? (
                    <Link
                      {...organizationLocation(
                        organizationSlug,
                        branchUuid,
                        '/settings/item-categories/$categoryId',
                        { categoryId: item.category.uuid }
                      )}
                      className='text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                    >
                      {item.category.pathstring}
                    </Link>
                  ) : (
                    '—'
                  )
                }
              />
              <KeyValueItem
                label={t('catalog:items.fields.unit')}
                value={
                  <>
                    {item.unit ? (
                      <span>
                        {item.unit.name} · {item.unit.code}
                      </span>
                    ) : item.units ? (
                      item.units
                    ) : (
                      t('catalog:items.unresolvedLegacy')
                    )}
                    {item.unit && !item.unit.active
                      ? t('catalog:items.inactiveSuffix')
                      : null}
                  </>
                }
              />
              <KeyValueItem
                label={t('catalog:items.fields.status')}
                value={
                  <StatusBadge tone={item.active ? 'positive' : 'neutral'}>
                    {item.active
                      ? t('catalog:common.active')
                      : t('catalog:common.inactive')}
                  </StatusBadge>
                }
              />
              <KeyValueItem
                label={t('catalog:items.fields.created')}
                value={new Date(item.createdAt).toLocaleDateString(locale)}
                numeric
              />
              <KeyValueItem
                label={t('catalog:items.fields.image')}
                value={<span className='break-all'>{item.image || '—'}</span>}
              />
            </KeyValueGrid>
            {item.hasReceipts && (
              <p className='border-t border-border-subtle pt-4 text-sm text-muted-foreground'>
                {t('catalog:items.receiptsLock')}
              </p>
            )}
          </SectionCard>
          <section className='space-y-4'>
            <h3 className='text-base font-semibold tracking-tight text-foreground'>
              {t('catalog:items.stockHeading')}
            </h3>
            <ItemStockPanel
              itemUuid={item.uuid}
              branch={branch == null ? null : branch.branch}
            />
          </section>
        </>
      )}
    </section>
  )
}
