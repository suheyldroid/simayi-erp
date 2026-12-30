import { useState } from 'react'
import axios from 'axios'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
import { toast } from 'sonner'
import { useOptionalBranch } from '@/lib/branch-boundary'
import {
  branchCacheScope,
  branchCacheScopeFor,
  captureBranchScope,
  isBranchScopeCurrent,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { locale, t } from '@/lib/i18n'
import {
  organizationLocation,
  useOrganizationResourceParams,
} from '@/lib/organization-navigation'
import { parseResourceUuid } from '@/lib/resource-uuid'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { ConfirmDialog } from '@/components/confirm-dialog'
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
import { PersonnelAssetsPanel } from '@/features/assets'
import { invalidateAssetOrganizationCaches } from '@/features/assets/api'
import { currentBalanceLabel } from '@/features/finance/model'
import { errorMessage, personnelApi } from './api'
import { PersonnelTransferHistory } from './components/personnel-transfer-history'
import { PersonnelTransferSheet } from './components/personnel-transfer-sheet'

export function PersonnelDetail() {
  const branch = useOptionalBranch()
  const branchUuid = branch?.branchUuid ?? null
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <PersonnelDetailBody
          branchUuid={branchUuid}
          branchActive={branch?.branch.active ?? null}
        />
      </Main>
    </>
  )
}

function PersonnelDetailBody({
  branchUuid,
  branchActive,
}: {
  branchUuid: string | null
  branchActive: boolean | null
}) {
  const { personnelId, organizationSlug } = useOrganizationResourceParams()
  const client = useQueryClient()
  const scope = branchCacheScope(branchUuid)
  const uuid = personnelId === undefined ? null : parseResourceUuid(personnelId)
  const [confirming, setConfirming] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)
  const personnel = useQuery({
    queryKey: ['personnel', scope, branchUuid, 'detail', uuid],
    queryFn: () => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      return personnelApi.get(branchUuid, uuid)
    },
    enabled: uuid !== null,
  })
  const update = useMutation({
    mutationFn: (input: {
      uuid: string
      branchUuid: string
      version: number
      active: boolean
      captured: CapturedBranchScope
    }) =>
      personnelApi.setActive(input.branchUuid, input.uuid, {
        version: input.version,
        active: input.active,
      }),
    onSuccess: async (_personnel, input) => {
      const destination = branchCacheScopeFor(
        input.captured.organizationScope,
        input.branchUuid
      )
      await Promise.all([
        client.invalidateQueries({ queryKey: ['personnel', destination] }),
        client.invalidateQueries({
          queryKey: ['personnel', input.captured.companyScope],
        }),
        invalidateAssetOrganizationCaches(
          client,
          input.captured.organizationScope
        ),
      ])
      if (!isBranchScopeCurrent(input.captured)) return
      setConfirming(false)
      toast.success(
        input.active
          ? t('operations:personnel.detail.activated')
          : t('operations:personnel.detail.deactivated')
      )
    },
    onError: (caught, input) => {
      if (!isBranchScopeCurrent(input.captured)) return
      toast.error(errorMessage(caught))
    },
  })
  const detailStatus =
    personnel.error && axios.isAxiosError(personnel.error)
      ? personnel.error.response?.status
      : undefined
  const record = personnel.data
  const writable = record?.branch.active === true
  const pending = update.isPending

  function changeActive(active: boolean) {
    if (!record) return
    update.mutate({
      uuid: record.uuid,
      branchUuid: record.branch.uuid,
      version: record.version,
      active,
      captured: captureBranchScope(branchUuid),
    })
  }

  return (
    <>
      <PageHeader
        back={
          <Link
            {...organizationLocation(
              organizationSlug,
              branchUuid,
              '/personnel'
            )}
            className='inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
          >
            <ArrowLeftIcon size={14} aria-hidden='true' />
            {t('operations:personnel.detail.back')}
          </Link>
        }
        title={
          record && !personnel.isError
            ? record.contact.displayName
            : t('operations:personnel.detail.title')
        }
        badge={
          record && !personnel.isError ? (
            <StatusBadge tone={record.active ? 'positive' : 'neutral'}>
              {record.active
                ? t('operations:personnel.state.active')
                : t('operations:personnel.state.inactive')}
            </StatusBadge>
          ) : null
        }
        actions={
          record && !personnel.isError && writable ? (
            <>
              {record.active && (
                <Button
                  type='button'
                  variant='outline'
                  disabled={pending}
                  onClick={() => setTransferOpen(true)}
                >
                  {t('operations:personnel.detail.transfer')}
                </Button>
              )}
              {record.active ? (
                <Button
                  type='button'
                  variant='destructive'
                  disabled={pending}
                  onClick={() => setConfirming(true)}
                >
                  {t('operations:personnel.detail.deactivate')}
                </Button>
              ) : (
                <Button
                  type='button'
                  variant='outline'
                  disabled={pending}
                  onClick={() => changeActive(true)}
                >
                  {pending
                    ? t('operations:personnel.detail.activating')
                    : t('operations:personnel.detail.activate')}
                </Button>
              )}
            </>
          ) : null
        }
      />

      {branchActive === false && <BranchInactiveNotice />}

      {uuid === null && (
        <PageErrorState message={t('operations:personnel.detail.notFound')} />
      )}
      {uuid !== null && personnel.isPending && (
        <DetailLoadingSkeleton
          label={t('operations:personnel.detail.loading')}
        />
      )}
      {uuid !== null && personnel.isError && detailStatus === 404 && (
        <PageErrorState message={t('operations:personnel.detail.notFound')} />
      )}
      {uuid !== null && personnel.isError && detailStatus !== 404 && (
        <PageErrorState
          message={errorMessage(personnel.error)}
          retryLabel={t('operations:common.retry')}
          onRetry={() => void personnel.refetch()}
        />
      )}

      {record && !personnel.isError && (
        <>
          <MetricStrip columns={3}>
            <MetricTile
              emphasis
              label={t('operations:personnel.detail.fields.balance')}
              value={`${currentBalanceLabel(record.ledger.balance)} TRY`}
            />
            <MetricTile
              label={t('operations:personnel.detail.fields.account')}
              value={
                <Link
                  {...organizationLocation(
                    organizationSlug,
                    branchUuid,
                    '/finance/ledgers/$ledgerId',
                    { ledgerId: record.ledger.uuid }
                  )}
                  className='text-lg font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                >
                  {record.ledger.name}
                </Link>
              }
            />
            <MetricTile
              label={t('operations:personnel.detail.fields.branch')}
              value={record.branch.name}
              hint={
                record.branch.active
                  ? t('operations:personnel.state.active')
                  : t('operations:personnel.state.inactive')
              }
            />
          </MetricStrip>

          <div className='grid gap-6 lg:grid-cols-2'>
            <SectionCard
              title={t('operations:personnel.detail.contactTitle')}
              description={t('operations:personnel.detail.companyBalanceHint')}
            >
              <KeyValueGrid columns={2}>
                <KeyValueItem
                  label={t('operations:personnel.detail.fields.contact')}
                  value={record.contact.displayName}
                />
                <KeyValueItem
                  label={t('operations:personnel.detail.fields.phone')}
                  value={record.contact.phone || '—'}
                  numeric
                />
                <KeyValueItem
                  spanFull
                  label={t('operations:personnel.detail.fields.email')}
                  value={record.contact.email || '—'}
                />
              </KeyValueGrid>
            </SectionCard>

            <SectionCard
              title={t('operations:personnel.detail.assignmentTitle')}
              description={
                !writable
                  ? t('operations:personnel.detail.inactiveBranchHint')
                  : undefined
              }
            >
              <KeyValueGrid columns={2}>
                <KeyValueItem
                  label={t('operations:personnel.detail.fields.branch')}
                  value={record.branch.name}
                />
                <KeyValueItem
                  label={t('operations:personnel.detail.fields.branchState')}
                  value={
                    <StatusBadge
                      tone={record.branch.active ? 'positive' : 'neutral'}
                    >
                      {record.branch.active
                        ? t('operations:personnel.state.active')
                        : t('operations:personnel.state.inactive')}
                    </StatusBadge>
                  }
                />
                <KeyValueItem
                  label={t('operations:personnel.detail.fields.version')}
                  value={record.version}
                  numeric
                />
                <KeyValueItem
                  label={t('operations:personnel.detail.fields.created')}
                  value={new Date(record.createdAt).toLocaleString(locale)}
                  numeric
                />
                <KeyValueItem
                  spanFull
                  label={t('operations:personnel.detail.fields.updated')}
                  value={new Date(record.updatedAt).toLocaleString(locale)}
                  numeric
                />
              </KeyValueGrid>
            </SectionCard>
          </div>

          <PersonnelAssetsPanel
            personnelUuid={record.uuid}
            personnelName={record.contact.displayName}
          />

          <PersonnelTransferHistory
            key={`${record.uuid}-${branchUuid ?? 'company'}`}
            personnelUuid={record.uuid}
            personnelName={record.contact.displayName}
            branchUuid={branchUuid}
          />

          {transferOpen && record.active && record.branch.active && (
            <PersonnelTransferSheet
              key={`transfer-${record.uuid}-${record.version}`}
              personnel={record}
              organizationSlug={organizationSlug}
              branchUuid={branchUuid}
              onClose={() => setTransferOpen(false)}
            />
          )}

          {writable && record.active && (
            <ConfirmDialog
              open={confirming}
              onOpenChange={setConfirming}
              destructive
              isLoading={pending}
              title={t('operations:personnel.detail.deactivateTitle', {
                name: record.contact.displayName,
              })}
              desc={
                <>
                  {t('operations:personnel.detail.deactivateDescription')}{' '}
                  {t('operations:assets.assignments.deactivateNotice')}
                </>
              }
              confirmText={t('operations:personnel.detail.deactivateConfirm')}
              handleConfirm={() => changeActive(false)}
            />
          )}
        </>
      )}
    </>
  )
}
