import { useState } from 'react'
import axios from 'axios'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
import { toast } from 'sonner'
import { t } from '@/lib/i18n'
import { parseResourceUuid } from '@/lib/resource-uuid'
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
import { errorMessage, unitApi } from './api'
import { invalidateUnitCatalog } from './cache'
import { UnitForm } from './components/unit-form'
import type { Unit } from './model'

const unitRoute = getRouteApi(
  '/_authenticated/_system/settings/system/units/$unitId'
)

function EditUnitAction({ unit }: { unit: Unit }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type='button' variant='outline' onClick={() => setOpen(true)}>
        {t('catalog:common.edit')}
      </Button>
      <UnitForm
        draft={open ? { mode: 'edit', unit } : null}
        canSubmit={open}
        onOpenChange={setOpen}
      />
    </>
  )
}

function DeleteUnitAction({ unit }: { unit: Unit }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const deletion = useMutation({
    mutationFn: unitApi.removeUnit,
    onSuccess: async () => {
      await invalidateUnitCatalog(client)
      setOpen(false)
      toast.success(t('catalog:units.deletedToast'))
      await navigate({ to: '/settings/system/units' })
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
  return (
    <>
      <Button
        type='button'
        variant='destructive'
        disabled={deletion.isPending}
        onClick={() => setOpen(true)}
      >
        {t('catalog:common.delete')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('catalog:units.deleteTitle')}
        desc={t('catalog:units.deleteDescription')}
        confirmText={t('catalog:common.delete')}
        destructive
        isLoading={deletion.isPending}
        handleConfirm={() => deletion.mutate(unit.uuid)}
      />
    </>
  )
}

export function UnitDetail() {
  const { unitId } = unitRoute.useParams()
  const uuid = parseResourceUuid(unitId)
  const details = useQuery({
    queryKey: ['unit', 'detail', uuid],
    queryFn: () => {
      if (uuid === null) throw new Error(t('catalog:units.uuidRequired'))
      return unitApi.unit(uuid)
    },
    enabled: uuid != null,
  })
  const detailStatus =
    details.error && axios.isAxiosError(details.error)
      ? details.error.response?.status
      : undefined
  const unit = details.data
  const liveUnit =
    uuid !== null &&
    details.isSuccess &&
    !details.isError &&
    unit != null &&
    unit.uuid === uuid
      ? unit
      : null
  const backLink = (
    <Link
      to='/settings/system/units'
      className='inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
    >
      <ArrowLeftIcon size={14} aria-hidden='true' />
      <span>{t('catalog:units.back')}</span>
    </Link>
  )
  return (
    <section className='space-y-6'>
      <PageHeader
        as='h2'
        back={backLink}
        title={
          liveUnit
            ? `${liveUnit.name} · ${liveUnit.code}`
            : t('catalog:units.detailTitle')
        }
        badge={
          liveUnit ? (
            <StatusBadge tone={liveUnit.active ? 'positive' : 'neutral'}>
              {liveUnit.active
                ? t('catalog:common.active')
                : t('catalog:common.inactive')}
            </StatusBadge>
          ) : undefined
        }
        description={
          liveUnit
            ? t('catalog:units.meta', {
                uuid: liveUnit.uuid,
                version: liveUnit.version,
              })
            : undefined
        }
        actions={
          liveUnit ? (
            <>
              <EditUnitAction key={`edit-${liveUnit.uuid}`} unit={liveUnit} />
              <DeleteUnitAction
                key={`delete-${liveUnit.uuid}`}
                unit={liveUnit}
              />
            </>
          ) : undefined
        }
      />
      {uuid === null && (
        <PageErrorState message={t('catalog:units.notFound')} />
      )}
      {uuid !== null && details.isPending && (
        <DetailLoadingSkeleton label={t('catalog:units.loadingOne')} />
      )}
      {details.isError && detailStatus === 404 && (
        <PageErrorState message={t('catalog:units.notFound')} />
      )}
      {details.isError && detailStatus !== 404 && (
        <PageErrorState
          message={t('catalog:units.loadError')}
          retryLabel={t('catalog:common.retry')}
          onRetry={() => void details.refetch()}
        />
      )}
      {liveUnit && (
        <SectionCard title={t('catalog:units.detailTitle')}>
          <KeyValueGrid columns={2}>
            <KeyValueItem
              label={t('catalog:units.fields.name')}
              value={liveUnit.name}
            />
            <KeyValueItem
              label={t('catalog:units.fields.code')}
              value={liveUnit.code}
            />
            <KeyValueItem
              label={t('catalog:units.fields.status')}
              value={
                <StatusBadge tone={liveUnit.active ? 'positive' : 'neutral'}>
                  {liveUnit.active
                    ? t('catalog:common.active')
                    : t('catalog:common.inactive')}
                </StatusBadge>
              }
            />
            <KeyValueItem
              label={t('catalog:units.fields.divisible')}
              value={
                <StatusBadge tone={liveUnit.divisible ? 'info' : 'neutral'}>
                  {liveUnit.divisible
                    ? t('catalog:units.divisibleYes')
                    : t('catalog:units.divisibleNo')}
                </StatusBadge>
              }
            />
          </KeyValueGrid>
          {!liveUnit.active && (
            <p className='border-t border-border-subtle pt-4 text-sm text-muted-foreground'>
              {t('catalog:units.inactiveNote')}
            </p>
          )}
        </SectionCard>
      )}
    </section>
  )
}
