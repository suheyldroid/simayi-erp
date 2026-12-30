import { useState } from 'react'
import axios from 'axios'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
import { useOptionalBranch, type BranchContext } from '@/lib/branch-boundary'
import { t } from '@/lib/i18n'
import {
  organizationLocation,
  useOrganizationResourceParams,
} from '@/lib/organization-navigation'
import { parseResourceUuid } from '@/lib/resource-uuid'
import { organizationCacheScope } from '@/lib/tenant'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { BranchInactiveNotice } from '@/components/layout/branch-gate'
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
import { assetApi, assetKeys, errorMessage } from './api'
import { AssetAssignmentsPanel } from './components/asset-assignments-panel'
import { AssetFieldSummary } from './components/asset-field-summary'
import { AssetFormSheet } from './components/asset-form-sheet'
import { AssetIntakeSheet } from './components/asset-intake-sheet'
import { AssetIssueSheet } from './components/asset-issue-sheet'
import { AssetMovementsPanel } from './components/asset-movements-panel'
import { AssetStockPanel } from './components/asset-stock-panel'
import type { AssetStock } from './model'

export function AssetDetail() {
  const branch = useOptionalBranch()
  const branchUuid = branch?.branchUuid ?? null
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <AssetDetailBody key={branchUuid ?? 'company'} branch={branch} />
      </Main>
    </>
  )
}

function AssetDetailBody({ branch }: { branch: BranchContext | null }) {
  const { assetId, organizationSlug } = useOrganizationResourceParams()
  const uuid = assetId === undefined ? null : parseResourceUuid(assetId)
  const [editing, setEditing] = useState(false)
  const [intakeOpen, setIntakeOpen] = useState(false)
  const [issueDraft, setIssueDraft] = useState<{
    initialStock: AssetStock | null
  } | null>(null)
  const detail = useQuery({
    queryKey: assetKeys.catalogDetail(organizationCacheScope(), uuid),
    queryFn: () => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      return assetApi.get(uuid)
    },
    enabled: uuid !== null,
  })
  const detailStatus =
    detail.error && axios.isAxiosError(detail.error)
      ? detail.error.response?.status
      : undefined
  const record = detail.data
  const selectedBranchUuid = branch?.branchUuid ?? null

  return (
    <>
      <PageHeader
        back={
          <Link
            {...organizationLocation(
              organizationSlug,
              selectedBranchUuid,
              '/assets'
            )}
            className='inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
          >
            <ArrowLeftIcon size={14} aria-hidden='true' />
            {t('operations:assets.detail.back')}
          </Link>
        }
        title={
          record && !detail.isError
            ? record.name
            : t('operations:assets.detail.title')
        }
        badge={
          record && !detail.isError ? (
            <StatusBadge tone={record.hasStock ? 'positive' : 'neutral'}>
              {record.hasStock
                ? t('operations:assets.state.hasStock')
                : t('operations:assets.state.noStock')}
            </StatusBadge>
          ) : null
        }
        actions={
          record && !detail.isError ? (
            <Button
              type='button'
              variant='outline'
              onClick={() => setEditing(true)}
            >
              {t('operations:assets.detail.edit')}
            </Button>
          ) : null
        }
      />

      {branch !== null && !branch.branch.active && (
        <BranchInactiveNotice branchName={branch.branch.name} />
      )}

      {uuid === null && (
        <PageErrorState message={t('operations:assets.detail.notFound')} />
      )}
      {uuid !== null && detail.isPending && (
        <DetailLoadingSkeleton label={t('operations:assets.detail.loading')} />
      )}
      {uuid !== null && detail.isError && detailStatus === 404 && (
        <PageErrorState message={t('operations:assets.detail.notFound')} />
      )}
      {uuid !== null && detail.isError && detailStatus !== 404 && (
        <PageErrorState
          message={errorMessage(detail.error)}
          retryLabel={t('operations:common.retry')}
          onRetry={() => void detail.refetch()}
        />
      )}

      {record && !detail.isError && (
        <>
          <SectionCard title={t('operations:assets.detail.infoTitle')}>
            <KeyValueGrid columns={2}>
              <KeyValueItem
                spanFull
                label={t('operations:assets.detail.fields.description')}
                value={
                  <span className='whitespace-pre-wrap'>
                    {record.description || '—'}
                  </span>
                }
              />
              <KeyValueItem
                label={t('operations:assets.detail.fields.fieldCount')}
                value={
                  record.fields.length > 0
                    ? t('operations:assets.list.fieldCount', {
                        count: record.fields.length,
                      })
                    : t('operations:assets.list.noFields')
                }
              />
              <KeyValueItem
                label={t('operations:assets.detail.fields.version')}
                value={record.version}
                numeric
              />
              <KeyValueItem
                label={t('operations:assets.detail.fields.stockState')}
                value={
                  <StatusBadge tone={record.hasStock ? 'positive' : 'neutral'}>
                    {record.hasStock
                      ? t('operations:assets.state.hasStock')
                      : t('operations:assets.state.noStock')}
                  </StatusBadge>
                }
              />
            </KeyValueGrid>
          </SectionCard>

          <SectionCard
            title={t('operations:assets.detail.fieldsTitle')}
            description={t('operations:assets.detail.fieldsDescription')}
          >
            <AssetFieldSummary fields={record.fields} />
          </SectionCard>

          <AssetStockPanel
            asset={record}
            branch={branch}
            onOpenIntake={() => setIntakeOpen(true)}
            onOpenIssue={(stock) => setIssueDraft({ initialStock: stock })}
          />

          <AssetAssignmentsPanel asset={record} branch={branch} />

          <AssetMovementsPanel asset={record} branch={branch} />

          {editing && (
            <AssetFormSheet
              key={`edit-${record.uuid}`}
              asset={record}
              onClose={() => setEditing(false)}
            />
          )}
          {intakeOpen && branch !== null && branch.branch.active && (
            <AssetIntakeSheet
              key={`intake-${record.uuid}-${branch.branchUuid}`}
              asset={record}
              branch={branch}
              onClose={() => setIntakeOpen(false)}
            />
          )}
          {issueDraft !== null && branch !== null && branch.branch.active && (
            <AssetIssueSheet
              key={`issue-${record.uuid}-${branch.branchUuid}-${
                issueDraft.initialStock?.uuid ?? 'any'
              }`}
              asset={record}
              branch={branch}
              initialStock={issueDraft.initialStock}
              onClose={() => setIssueDraft(null)}
            />
          )}
        </>
      )}
    </>
  )
}
