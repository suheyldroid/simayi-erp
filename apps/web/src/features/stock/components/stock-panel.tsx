import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { t } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { BranchInactiveNotice } from '@/components/layout/branch-gate'
import {
  MetricStrip,
  MetricTile,
  PageEmptyState,
  PageErrorState,
  SectionCard,
} from '@/components/layout/page-primitives'
import { errorMessage, stockApi } from '../api'
import { branchStockBalanceKey } from '../cache'
import { ItemStockActions } from './stock-actions'
import { ItemStockHistory } from './stock-history'
import { StockMinimumSheet } from './stock-minimum'

export type BranchStockContext = {
  uuid: string
  name: string
  active: boolean
}

/**
 * One branch's balance for one catalog item. Company context has no balance:
 * the panel never falls back to a company-wide zero or a shared item figure.
 */
export function ItemStockPanel({
  itemUuid,
  branch,
}: {
  itemUuid: string
  branch: BranchStockContext | null
}) {
  const [editingMinimum, setEditingMinimum] = useState(false)
  if (branch === null)
    return (
      <PageEmptyState
        title={t('catalog:stock.panel.noBranchTitle')}
        description={t('catalog:stock.panel.noBranchDescription')}
      />
    )
  return (
    <BranchStockPanel
      key={`${branch.uuid}:${itemUuid}`}
      itemUuid={itemUuid}
      branch={branch}
      editingMinimum={editingMinimum}
      onEditingMinimumChange={setEditingMinimum}
    />
  )
}

function BranchStockPanel({
  itemUuid,
  branch,
  editingMinimum,
  onEditingMinimumChange,
}: {
  itemUuid: string
  branch: BranchStockContext
  editingMinimum: boolean
  onEditingMinimumChange: (open: boolean) => void
}) {
  const balance = useQuery({
    queryKey: branchStockBalanceKey(branch.uuid, itemUuid),
    queryFn: () => stockApi.balance(itemUuid, branch.uuid),
    refetchOnWindowFocus: false,
  })
  const record = balance.data
  return (
    <div className='space-y-8'>
      {!branch.active && <BranchInactiveNotice branchName={branch.name} />}
      {balance.isError && (
        <PageErrorState
          message={errorMessage(balance.error)}
          retryLabel={t('catalog:common.retry')}
          onRetry={() => void balance.refetch()}
        />
      )}
      {record ? (
        <MetricStrip columns={2}>
          <MetricTile
            emphasis
            label={
              <span className='inline-flex items-center gap-2'>
                <span>
                  {t('catalog:stock.panel.currentStock', {
                    branch: branch.name,
                  })}
                  {branch.active
                    ? ''
                    : t('catalog:stock.panel.inactiveBranchSuffix')}
                </span>
                {record.belowMinimum ? (
                  <StatusBadge tone='destructive'>
                    {t('catalog:stock.panel.belowMinimum')}
                  </StatusBadge>
                ) : null}
              </span>
            }
            value={
              <span
                className={record.belowMinimum ? 'text-destructive' : undefined}
              >
                {record.stock}
                {record.units
                  ? ` ${record.units}`
                  : t('catalog:stock.panel.unitUnresolvedSuffix')}
              </span>
            }
            hint={t('catalog:stock.panel.minimumLine', {
              minimum: record.minimumStock,
              version: record.version,
            })}
          />
          <div className='flex flex-col justify-between gap-4 border border-border-subtle bg-card p-5'>
            <div className='space-y-1'>
              <span className='text-xs font-medium text-muted-foreground'>
                {t('catalog:stock.columns.minimum')}
              </span>
              <p className='text-2xl font-semibold tracking-tight text-foreground tabular-nums'>
                {record.minimumStock}
                {record.units ? ` ${record.units}` : ''}
              </p>
            </div>
            <div>
              <Button
                type='button'
                variant='outline'
                size='sm'
                disabled={!branch.active}
                onClick={() => onEditingMinimumChange(true)}
              >
                {t('catalog:stock.panel.editMinimum')}
              </Button>
            </div>
          </div>
        </MetricStrip>
      ) : (
        <SectionCard>
          <p role='status' className='text-sm text-muted-foreground'>
            {balance.isError
              ? t('catalog:stock.panel.balanceUnavailable')
              : t('catalog:stock.panel.loadingBalance')}
          </p>
        </SectionCard>
      )}
      {record && <ItemStockActions balance={record} branch={branch} />}
      <SectionCard
        title={t('catalog:stock.panel.historyHeading', { branch: branch.name })}
      >
        <ItemStockHistory itemUuid={itemUuid} branchUuid={branch.uuid} />
      </SectionCard>
      {record && editingMinimum && (
        <StockMinimumSheet
          balance={record}
          branch={branch}
          onClose={() => onEditingMinimumChange(false)}
        />
      )}
    </div>
  )
}
