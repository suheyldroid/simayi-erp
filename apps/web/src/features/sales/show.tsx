import { useState } from 'react'
import axios from 'axios'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { toast } from 'sonner'
import { useOptionalBranch } from '@/lib/branch-boundary'
import {
  branchCacheScope,
  captureBranchScope,
  isBranchScopeCurrent,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { isPositiveDecimal } from '@/lib/decimal-string'
import { locale, t } from '@/lib/i18n'
import { useOrganizationSlug } from '@/lib/organization-boundary'
import {
  organizationLocation,
  useOrganizationResourceParams,
} from '@/lib/organization-navigation'
import { parseResourceUuid } from '@/lib/resource-uuid'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { BranchInactiveNotice } from '@/components/layout/branch-gate'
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
import { invalidateFinanceEntryCaches } from '@/features/finance/cache'
import { MoneyForm } from '@/features/finance/components/money-form'
import { errorMessage, salesApi } from './api'
import type { SaleIngredient, SaleReceiptInput } from './model'

export function SaleDetail() {
  const { saleId } = useOrganizationResourceParams()
  const uuid = saleId === undefined ? null : parseResourceUuid(saleId)
  return <SaleDetailView key={uuid ?? 'invalid'} uuid={uuid} />
}

function SaleDetailView({ uuid }: { uuid: string | null }) {
  const branch = useOptionalBranch()
  const organizationSlug = useOrganizationSlug()
  const client = useQueryClient()
  const branchUuid = branch?.branchUuid ?? null
  const scopeKey = branchCacheScope(branchUuid)
  const writable = branch?.branch.active ?? false
  const [receiptOpen, setReceiptOpen] = useState(false)
  const sale = useQuery({
    queryKey: ['sales', scopeKey, 'detail', uuid, branchUuid],
    queryFn: () => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      return salesApi.get(branchUuid, uuid)
    },
    enabled: uuid !== null,
  })
  const receipt = useMutation({
    mutationFn: (input: {
      uuid: string
      body: SaleReceiptInput
      captured: CapturedBranchScope
    }) => {
      if (input.captured.branchUuid === null)
        throw new Error(t('operations:common.errors.branchRequired'))
      return salesApi.receipt(input.captured.branchUuid, input.uuid, input.body)
    },
    onSuccess: async (_next, input) => {
      // Receipts change the sale's payment state, so the company aggregate of
      // the same organization goes stale with the written branch. Both keys
      // come from the captured scope, never the ambient selection.
      await Promise.all([
        client.invalidateQueries({
          queryKey: ['sales', input.captured.scope],
        }),
        client.invalidateQueries({
          queryKey: ['sales', input.captured.companyScope],
        }),
        invalidateFinanceEntryCaches(client, input.captured),
      ])
      if (!isBranchScopeCurrent(input.captured)) return
      setReceiptOpen(false)
      toast.success(t('operations:sales.detail.receiptRecorded'))
    },
    onError: (caught, input) => {
      if (!isBranchScopeCurrent(input.captured)) return
      toast.error(errorMessage(caught))
    },
  })
  const detailStatus =
    sale.error && axios.isAxiosError(sale.error)
      ? sale.error.response?.status
      : undefined
  const record = sale.data
  const priced = record != null && record.totalPrice != null
  const ingredientNames = new Map(
    (record?.ingredients ?? []).map(
      (ingredient) => [ingredient.uuid, ingredient.itemName] as const
    )
  )
  const backLink = (
    <Link
      {...organizationLocation(organizationSlug, branchUuid, '/sales')}
      className='inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
    >
      <ArrowLeftIcon size={14} aria-hidden='true' />
      <span>{t('operations:sales.detail.back')}</span>
    </Link>
  )
  const subtitle =
    record && !sale.isError
      ? [record.recipeName || null, record.branch.name, record.channelName]
          .filter((part): part is string => Boolean(part))
          .join(' · ')
      : undefined
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <PageHeader
          back={backLink}
          title={
            record && !sale.isError
              ? t('operations:sales.detail.titleWithReference', {
                  reference: record.reference || record.referenceInt,
                })
              : t('operations:sales.detail.title')
          }
          description={subtitle}
        />
        {branch !== null && !branch.branch.active && (
          <BranchInactiveNotice branchName={branch.branch.name} />
        )}
        {uuid === null && (
          <PageErrorState message={t('operations:sales.detail.notFound')} />
        )}
        {uuid !== null && sale.isPending && (
          <DetailLoadingSkeleton label={t('operations:sales.detail.loading')} />
        )}
        {uuid !== null && sale.isError && detailStatus === 404 && (
          <PageErrorState message={t('operations:sales.detail.notFound')} />
        )}
        {uuid !== null && sale.isError && detailStatus !== 404 && (
          <PageErrorState
            message={t('operations:sales.detail.loadError')}
            retryLabel={t('operations:common.retry')}
            onRetry={() => void sale.refetch()}
          />
        )}
        {record && !sale.isError && (
          <>
            {priced ? (
              <MetricStrip columns={4}>
                <MetricTile
                  emphasis
                  label={t('operations:sales.detail.fields.saleTotal')}
                  value={`${record.totalPrice} TRY`}
                  hint={
                    record.unitPrice
                      ? `${t('operations:sales.detail.fields.unitPrice')}: ${record.unitPrice} TRY`
                      : undefined
                  }
                />
                <MetricTile
                  label={t('operations:sales.detail.fields.collected')}
                  value={`${record.collectedAmount} TRY`}
                />
                <MetricTile
                  label={t('operations:sales.detail.fields.outstanding')}
                  value={`${record.outstandingAmount} TRY`}
                />
                <MetricTile
                  label={t('operations:sales.detail.fields.quantity')}
                  value={record.quantity}
                  hint={record.businessDate ?? undefined}
                />
              </MetricStrip>
            ) : (
              <MetricStrip columns={4}>
                <MetricTile
                  emphasis
                  label={t('operations:sales.detail.fields.quantity')}
                  value={record.quantity}
                />
                <MetricTile
                  label={t('operations:sales.detail.fields.ingredients')}
                  value={record.ingredientCount}
                />
                <MetricTile
                  label={t('operations:sales.detail.fields.channel')}
                  value={
                    <span className='text-lg'>{record.channelName ?? '—'}</span>
                  }
                />
                <MetricTile
                  label={t('operations:sales.detail.fields.businessDate')}
                  value={record.businessDate ?? '—'}
                />
              </MetricStrip>
            )}

            <SectionCard title={t('operations:sales.detail.sectionTitle')}>
              <KeyValueGrid columns={3}>
                <KeyValueItem
                  label={t('operations:sales.detail.fields.reference')}
                  value={record.reference || record.referenceInt || '—'}
                />
                <KeyValueItem
                  label={t('operations:sales.detail.fields.branch')}
                  value={
                    <>
                      {record.branch.name}
                      {record.branch.uuid === branchUuid
                        ? ''
                        : t('operations:sales.detail.sourceBranchSuffix')}
                    </>
                  }
                />
                <KeyValueItem
                  label={t('operations:sales.detail.fields.channel')}
                  value={record.channelName ?? '—'}
                />
                <KeyValueItem
                  label={t('operations:sales.detail.fields.recipe')}
                  value={record.recipeName || '—'}
                />
                <KeyValueItem
                  label={t('operations:sales.detail.fields.recipeVersion')}
                  value={record.recipeVersion}
                  numeric
                />
                <KeyValueItem
                  label={t('operations:sales.detail.fields.businessDate')}
                  value={record.businessDate ?? '—'}
                  numeric
                />
                <KeyValueItem
                  label={t('operations:sales.detail.fields.batch')}
                  value={
                    record.batchUuid == null ? (
                      '—'
                    ) : (
                      <Link
                        {...organizationLocation(
                          organizationSlug,
                          record.branch.uuid,
                          '/sales/batches/$batchId',
                          { batchId: record.batchUuid }
                        )}
                        className='text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                      >
                        {record.batchReference ?? record.batchUuid}
                      </Link>
                    )
                  }
                />
                <KeyValueItem
                  label={t('operations:sales.detail.fields.recorded')}
                  value={new Date(record.createdAt).toLocaleString(locale)}
                  numeric
                />
                <KeyValueItem
                  label={t('operations:sales.detail.fields.staff')}
                  value={record.createdByName}
                />
                {record.recipeDefinitionUuid !== null && (
                  <KeyValueItem
                    label={t('operations:sales.detail.fields.recipeDefinition')}
                    spanFull
                    value={
                      <span className='break-all'>
                        {record.recipeDefinitionUuid}
                        {record.recipeSourceVersion === null
                          ? ''
                          : t('operations:sales.detail.customization', {
                              version: record.recipeSourceVersion,
                            })}
                      </span>
                    }
                  />
                )}
                {record.sourceRow != null && (
                  <KeyValueItem
                    label={t('operations:sales.detail.fields.source')}
                    spanFull
                    value={
                      <>
                        {t('operations:sales.detail.sourceRow', {
                          sheet:
                            record.sourceSheet ??
                            t('operations:sales.detail.sheet'),
                          row: record.sourceRow,
                        })}
                        {record.sourceChannelText
                          ? ` · ${record.sourceChannelText}`
                          : ''}
                        {record.sourceProductText
                          ? ` · ${record.sourceProductText}`
                          : ''}
                      </>
                    }
                  />
                )}
              </KeyValueGrid>
            </SectionCard>

            <SectionCard
              title={t('operations:sales.detail.paymentTitle')}
              actions={
                priced ? (
                  <Button
                    type='button'
                    disabled={
                      !writable ||
                      !isPositiveDecimal(record.outstandingAmount ?? '0')
                    }
                    onClick={() => {
                      receipt.reset()
                      setReceiptOpen(true)
                    }}
                  >
                    {t('operations:sales.detail.recordReceipt')}
                  </Button>
                ) : undefined
              }
            >
              {!priced ? (
                <p className='text-sm text-muted-foreground'>
                  {t('operations:sales.detail.noPrice')}
                </p>
              ) : (
                <Table>
                  <caption className='sr-only'>
                    {t('operations:sales.detail.receiptsCaption')}
                  </caption>
                  <TableHeader>
                    <TableRow>
                      <TableHead>
                        {t('operations:sales.detail.receipts.date')}
                      </TableHead>
                      <TableHead className='text-end'>
                        {t('operations:sales.detail.receipts.amount')}
                      </TableHead>
                      <TableHead>
                        {t('operations:sales.detail.receipts.note')}
                      </TableHead>
                      <TableHead>
                        {t('operations:sales.detail.receipts.actions')}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {record.receipts.map((entry) => (
                      <TableRow key={entry.uuid}>
                        <TableCell className='tabular-nums'>
                          {entry.occurredAt}
                        </TableCell>
                        <TableCell className='text-end font-medium tabular-nums'>
                          {entry.amount} TRY
                        </TableCell>
                        <TableCell>{entry.note || '—'}</TableCell>
                        <TableCell>
                          <Button asChild size='icon' variant='ghost'>
                            <Link
                              {...organizationLocation(
                                organizationSlug,
                                null,
                                '/finance/transactions/$transactionId',
                                { transactionId: entry.uuid }
                              )}
                              aria-label={t(
                                'operations:sales.detail.receiptDetailsLabel'
                              )}
                              title={t(
                                'operations:sales.detail.receipts.details'
                              )}
                            >
                              <ArrowRightIcon size={16} aria-hidden='true' />
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {record.receipts.length === 0 && (
                      <TableRow>
                        <TableCell
                          colSpan={4}
                          className='py-8 text-center text-muted-foreground'
                        >
                          {t('operations:sales.detail.receipts.empty')}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              )}
            </SectionCard>

            <SectionCard title={t('operations:sales.detail.ingredientsTitle')}>
              <Table>
                <caption className='sr-only'>
                  {t('operations:sales.detail.ingredientsCaption')}
                </caption>
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      {t(
                        'operations:sales.detail.ingredientColumns.ingredient'
                      )}
                    </TableHead>
                    <TableHead className='text-end'>
                      {t('operations:sales.detail.ingredientColumns.perRecipe')}
                    </TableHead>
                    <TableHead className='text-end'>
                      {t('operations:sales.detail.ingredientColumns.required')}
                    </TableHead>
                    <TableHead className='text-end'>
                      {t('operations:sales.detail.ingredientColumns.consumed')}
                    </TableHead>
                    <TableHead>
                      {t('operations:sales.detail.ingredientColumns.units')}
                    </TableHead>
                    <TableHead>
                      {t('operations:sales.detail.ingredientColumns.note')}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {record.ingredients.map((ingredient) => (
                    <IngredientRow
                      key={ingredient.uuid}
                      ingredient={ingredient}
                    />
                  ))}
                  {record.ingredients.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className='py-8 text-center text-muted-foreground'
                      >
                        {t('operations:sales.detail.ingredientsEmpty')}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </SectionCard>

            <SectionCard title={t('operations:sales.detail.consumptionTitle')}>
              {record.consumptions.length === 0 ? (
                <p className='text-sm text-muted-foreground'>
                  {t('operations:sales.detail.consumptionEmpty')}
                </p>
              ) : (
                <Table>
                  <caption className='sr-only'>
                    {t('operations:sales.detail.consumptionCaption')}
                  </caption>
                  <TableHeader>
                    <TableRow>
                      <TableHead>
                        {t(
                          'operations:sales.detail.ingredientColumns.ingredient'
                        )}
                      </TableHead>
                      <TableHead>
                        {t('operations:sales.detail.consumptionColumns.item')}
                      </TableHead>
                      <TableHead className='text-end'>
                        {t(
                          'operations:sales.detail.ingredientColumns.consumed'
                        )}
                      </TableHead>
                      <TableHead className='text-end'>
                        {t('operations:sales.detail.consumptionColumns.before')}
                      </TableHead>
                      <TableHead className='text-end'>
                        {t('operations:sales.detail.consumptionColumns.after')}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {record.consumptions.map((consumption) => (
                      <TableRow key={consumption.uuid}>
                        <TableCell>
                          {ingredientNames.get(
                            consumption.buildComponentUuid
                          ) ?? t('operations:sales.detail.ingredientFallback')}
                        </TableCell>
                        <TableCell className='break-all'>
                          {consumption.itemUuid != null ? (
                            <Link
                              {...organizationLocation(
                                organizationSlug,
                                record.branch.uuid,
                                '/stock/$itemId',
                                { itemId: consumption.itemUuid }
                              )}
                              className='text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                            >
                              {consumption.itemUuid}
                            </Link>
                          ) : (
                            consumption.itemUuidRef
                          )}
                        </TableCell>
                        <TableCell className='text-end font-medium tabular-nums'>
                          {consumption.quantity}
                        </TableCell>
                        <TableCell className='text-end text-muted-foreground tabular-nums'>
                          {consumption.quantityBefore}
                        </TableCell>
                        <TableCell className='text-end tabular-nums'>
                          {consumption.quantityAfter}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </SectionCard>
          </>
        )}
      </Main>
      {receiptOpen && record && writable && (
        <MoneyForm
          title={t('operations:sales.detail.receiptFormTitle')}
          description={t('operations:sales.detail.receiptFormDescription')}
          hint={t('operations:sales.detail.receiptFormHint', {
            amount: record.outstandingAmount,
            currency: 'TRY',
          }).trim()}
          submitLabel={t('operations:sales.detail.recordReceipt')}
          pending={receipt.isPending}
          error={receipt.error}
          onClose={() => {
            if (!receipt.isPending) setReceiptOpen(false)
          }}
          onSubmit={(input) => {
            if (uuid !== null)
              receipt.mutate({
                uuid,
                body: input,
                captured: captureBranchScope(branchUuid),
              })
          }}
        />
      )}
    </>
  )
}

function IngredientRow({ ingredient }: { ingredient: SaleIngredient }) {
  return (
    <TableRow>
      <TableCell>
        {ingredient.itemName}
        {ingredient.itemIpn ? ` · ${ingredient.itemIpn}` : ''}
      </TableCell>
      <TableCell className='text-end tabular-nums'>
        {ingredient.quantityPerRecipe}
      </TableCell>
      <TableCell className='text-end tabular-nums'>
        {ingredient.requiredQuantity}
      </TableCell>
      <TableCell className='text-end font-medium tabular-nums'>
        {ingredient.consumedQuantity}
      </TableCell>
      <TableCell>
        {ingredient.itemUnits || t('operations:common.unknownUnit')}
      </TableCell>
      <TableCell>{ingredient.note || '—'}</TableCell>
    </TableRow>
  )
}
