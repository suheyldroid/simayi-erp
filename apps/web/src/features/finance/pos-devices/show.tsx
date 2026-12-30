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
import { useOrganizationSlug } from '@/lib/organization-boundary'
import {
  organizationLocation,
  useOrganizationResourceParams,
} from '@/lib/organization-navigation'
import { parseResourceUuid } from '@/lib/resource-uuid'
import { Button, buttonVariants } from '@/components/ui/button'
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
import { errorMessage, posDevicesApi } from './api'
import { DeviceForm } from './components/device-form'
import type { PosDevice, PosDeviceInput } from './model'

export function PosDeviceDetail() {
  const branch = useOptionalBranch()
  const branchUuid = branch?.branchUuid ?? null
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <DeviceDetailBody branchUuid={branchUuid} />
      </Main>
    </>
  )
}

function DeviceDetailBody({ branchUuid }: { branchUuid: string | null }) {
  const { deviceId } = useOrganizationResourceParams()
  const organizationSlug = useOrganizationSlug()
  const client = useQueryClient()
  const scope = branchCacheScope(branchUuid)
  const uuid = deviceId === undefined ? null : parseResourceUuid(deviceId)
  const branchActive = useOptionalBranch()?.branch.active ?? false
  const [editing, setEditing] = useState<PosDevice | null>(null)
  const device = useQuery({
    queryKey: ['pos-devices', scope, branchUuid, 'detail', uuid],
    queryFn: () => {
      if (uuid === null)
        throw new Error(t('operations:common.errors.uuidRequired'))
      return posDevicesApi.get(branchUuid, uuid)
    },
    enabled: uuid !== null,
  })
  const update = useMutation({
    mutationFn: (input: {
      body: PosDeviceInput
      version: number
      targetUuid: string
      branchUuid: string
      captured: CapturedBranchScope
    }) =>
      posDevicesApi.update(input.branchUuid, input.targetUuid, {
        ...input.body,
        version: input.version,
      }),
    onSuccess: async (_device, input) => {
      const destinationScope = branchCacheScopeFor(
        input.captured.organizationScope,
        input.branchUuid
      )
      await Promise.all([
        client.invalidateQueries({
          queryKey: ['pos-devices', destinationScope],
        }),
        client.invalidateQueries({
          queryKey: ['pos-devices', input.captured.companyScope],
        }),
      ])
      if (!isBranchScopeCurrent(input.captured)) return
      setEditing(null)
      toast.success(t('operations:posDevices.detail.saved'))
    },
    onError: (caught, input) => {
      if (!isBranchScopeCurrent(input.captured)) return
      toast.error(errorMessage(caught))
    },
  })
  const detailStatus =
    device.error && axios.isAxiosError(device.error)
      ? device.error.response?.status
      : undefined
  const record = device.data

  return (
    <>
      <PageHeader
        back={
          <Link
            {...organizationLocation(
              organizationSlug,
              branchUuid,
              '/finance/pos-devices'
            )}
            className='inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
          >
            <ArrowLeftIcon size={14} aria-hidden='true' />
            {t('operations:posDevices.detail.back')}
          </Link>
        }
        title={
          record && !device.isError
            ? record.name
            : t('operations:posDevices.detail.title')
        }
        badge={
          record && !device.isError ? (
            <StatusBadge tone={record.active ? 'positive' : 'neutral'}>
              {record.active
                ? t('operations:posDevices.state.active')
                : t('operations:posDevices.state.inactive')}
            </StatusBadge>
          ) : null
        }
        actions={
          record && !device.isError ? (
            <>
              <Link
                {...organizationLocation(
                  organizationSlug,
                  record.branch.uuid,
                  '/finance/pos-devices/$deviceId/z-reports',
                  { deviceId: record.uuid }
                )}
                className={buttonVariants({ variant: 'outline' })}
              >
                {t('operations:posDevices.detail.zReports')}
              </Link>
              {branchActive ? (
                <Button
                  type='button'
                  onClick={() => {
                    update.reset()
                    setEditing(record)
                  }}
                >
                  {t('operations:posDevices.detail.edit')}
                </Button>
              ) : null}
            </>
          ) : null
        }
      />

      {!branchActive && <BranchInactiveNotice />}

      {uuid === null && (
        <PageErrorState message={t('operations:posDevices.detail.notFound')} />
      )}
      {uuid !== null && device.isPending && (
        <DetailLoadingSkeleton
          label={t('operations:posDevices.detail.loading')}
        />
      )}
      {uuid !== null && device.isError && detailStatus === 404 && (
        <PageErrorState message={t('operations:posDevices.detail.notFound')} />
      )}
      {uuid !== null && device.isError && detailStatus !== 404 && (
        <PageErrorState
          message={errorMessage(device.error)}
          retryLabel={t('operations:common.retry')}
          onRetry={() => void device.refetch()}
        />
      )}

      {record && !device.isError && (
        <SectionCard
          title={t('operations:posDevices.detail.sectionTitle')}
          description={t('operations:posDevices.detail.retirementHint')}
        >
          <KeyValueGrid columns={3}>
            <KeyValueItem
              label={t('operations:posDevices.detail.fields.name')}
              value={record.name}
            />
            <KeyValueItem
              label={t('operations:posDevices.detail.fields.bank')}
              value={record.bankName}
            />
            <KeyValueItem
              label={t('operations:posDevices.detail.fields.terminalId')}
              value={record.terminalId}
              numeric
            />
            <KeyValueItem
              label={t('operations:posDevices.detail.fields.branch')}
              value={record.branch.name}
            />
            <KeyValueItem
              label={t('operations:posDevices.detail.fields.version')}
              value={record.version}
              numeric
            />
            <KeyValueItem
              label={t('operations:posDevices.detail.fields.created')}
              value={new Date(record.createdAt).toLocaleString(locale)}
              numeric
            />
            <KeyValueItem
              label={t('operations:posDevices.detail.fields.updated')}
              value={new Date(record.updatedAt).toLocaleString(locale)}
              numeric
            />
          </KeyValueGrid>
        </SectionCard>
      )}
      {editing && editing.uuid === uuid && branchActive && (
        <DeviceForm
          key={`${branchUuid}:${editing.uuid}`}
          device={editing}
          fixedBranch={{
            uuid: editing.branch.uuid,
            name: editing.branch.name,
            active: editing.branch.active,
          }}
          pending={update.isPending}
          error={update.error}
          onClose={() => {
            setEditing(null)
            update.reset()
          }}
          onTargetChange={() => update.reset()}
          onSubmit={({ body, branchUuid: destination }) =>
            update.mutate({
              body,
              branchUuid: destination,
              version: editing.version,
              targetUuid: editing.uuid,
              captured: captureBranchScope(branchUuid),
            })
          }
        />
      )}
    </>
  )
}
