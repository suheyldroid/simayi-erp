import { useState } from 'react'
import axios from 'axios'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
import { toast } from 'sonner'
import { locale, t } from '@/lib/i18n'
import {
  organizationLocation,
  useOrganizationResourceParams,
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
  PageEmptyState,
  PageErrorState,
  PageHeader,
  SectionCard,
} from '@/components/layout/page-primitives'
import { branchDetailQueryOptions, branchesApi, errorMessage } from './api'
import { BranchForm } from './components/branch-form'
import type { Branch } from './model'

function isNotFound(error: unknown) {
  return axios.isAxiosError(error) && error.response?.status === 404
}

export function BranchDetail() {
  const {
    branchId,
    organizationSlug,
    branchUuid: selectedBranchUuid,
  } = useOrganizationResourceParams()
  const uuid = parseResourceUuid(branchId ?? '')
  const branch = useQuery({
    ...branchDetailQueryOptions(uuid ?? ''),
    enabled: uuid !== null,
  })
  const backLink = (
    <Link
      {...organizationLocation(
        organizationSlug,
        selectedBranchUuid,
        '/settings/branches'
      )}
      className='inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
    >
      <ArrowLeftIcon size={14} aria-hidden='true' />
      <span>{t('catalog:branches.title')}</span>
    </Link>
  )

  if (uuid === null) return <MissingBranch backLink={backLink} />
  if (branch.isError)
    return isNotFound(branch.error) ? (
      <MissingBranch backLink={backLink} />
    ) : (
      <section className='space-y-6'>
        <PageHeader
          as='h2'
          back={backLink}
          title={t('catalog:branches.title')}
        />
        <PageErrorState
          message={errorMessage(branch.error)}
          retryLabel={t('catalog:common.retry')}
          onRetry={() => void branch.refetch()}
        />
      </section>
    )

  const record = branch.data
  if (!record)
    return (
      <section className='space-y-6'>
        <PageHeader
          as='h2'
          back={backLink}
          title={t('catalog:branches.title')}
        />
        <DetailLoadingSkeleton label={t('catalog:branches.loadingOne')} />
      </section>
    )

  return (
    <section className='space-y-8'>
      <PageHeader
        as='h2'
        back={backLink}
        title={record.name}
        badge={
          <StatusBadge tone={record.active ? 'positive' : 'neutral'}>
            {record.active
              ? t('catalog:common.active')
              : t('catalog:common.inactive')}
          </StatusBadge>
        }
        description={t('catalog:branches.subtitle', {
          organizationSlug,
          version: record.version,
        })}
        actions={
          <>
            <EditBranchAction branch={record} />
            {record.active ? (
              <DeactivateBranchAction branch={record} />
            ) : (
              <ActivateBranchAction branch={record} />
            )}
          </>
        }
      />

      <SectionCard>
        <KeyValueGrid columns={3}>
          <KeyValueItem
            label={t('catalog:branches.fields.status')}
            value={
              <StatusBadge tone={record.active ? 'positive' : 'neutral'}>
                {record.active
                  ? t('catalog:common.active')
                  : t('catalog:common.inactive')}
              </StatusBadge>
            }
          />
          <KeyValueItem
            label={t('catalog:branches.fields.version')}
            value={record.version}
            numeric
          />
          <KeyValueItem
            label={t('catalog:branches.fields.created')}
            value={
              record.createdAt
                ? new Date(record.createdAt).toLocaleString(locale)
                : '—'
            }
            numeric
          />
          <KeyValueItem
            label={t('catalog:branches.fields.updated')}
            value={
              record.updatedAt
                ? new Date(record.updatedAt).toLocaleString(locale)
                : '—'
            }
            numeric
          />
          <KeyValueItem
            label={t('catalog:branches.fields.description')}
            value={record.description ?? '—'}
            spanFull
          />
        </KeyValueGrid>
        <div className='space-y-2 border-t border-border-subtle pt-4 text-sm text-muted-foreground'>
          <p>
            {record.active
              ? t('catalog:branches.activeNote')
              : t('catalog:branches.inactiveNote')}
          </p>
          <p>
            {selectedBranchUuid === record.uuid
              ? t('catalog:branches.currentSelection')
              : t('catalog:branches.selectHint')}{' '}
            <NavigateToBranch branch={record} />
          </p>
        </div>
      </SectionCard>
    </section>
  )
}

function NavigateToBranch({ branch }: { branch: Branch }) {
  const navigate = useNavigate()
  const { organizationSlug } = useOrganizationResourceParams()
  return (
    <Button
      variant='link'
      className='h-auto p-0'
      onClick={() =>
        void navigate(
          organizationLocation(
            organizationSlug,
            branch.uuid,
            '/settings/branches/$branchId',
            { branchId: branch.uuid }
          )
        )
      }
    >
      {t('catalog:branches.select')}
    </Button>
  )
}

function MissingBranch({ backLink }: { backLink: React.ReactNode }) {
  return (
    <section className='space-y-6'>
      <PageHeader
        as='h2'
        back={backLink}
        title={t('catalog:branches.notFoundTitle')}
      />
      <PageEmptyState
        title={t('catalog:branches.notFoundTitle')}
        description={t('catalog:branches.notFoundDescription')}
      />
    </section>
  )
}

function EditBranchAction({ branch }: { branch: Branch }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type='button' variant='outline' onClick={() => setOpen(true)}>
        {t('catalog:common.edit')}
      </Button>
      <BranchForm
        draft={open ? { mode: 'edit', branch } : null}
        canSubmit={open}
        onOpenChange={setOpen}
      />
    </>
  )
}

function useBranchLifecycleMutation() {
  const client = useQueryClient()
  const router = useRouter()
  return async (branch: Branch, active: boolean) => {
    await branchesApi.setActive(branch.uuid, {
      active,
      version: branch.version,
    })
    await client.invalidateQueries({
      queryKey: ['branch', organizationCacheScope()],
    })
    // Re-run the slug boundary so the verified route context reflects the new
    // name/active state instead of the value captured at navigation time.
    await router.invalidate()
  }
}

function DeactivateBranchAction({ branch }: { branch: Branch }) {
  const [open, setOpen] = useState(false)
  const apply = useBranchLifecycleMutation()
  const mutation = useMutation({
    mutationFn: () => apply(branch, false),
    onSuccess: () => {
      toast.success(t('catalog:branches.deactivatedToast'))
      setOpen(false)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
  return (
    <>
      <Button type='button' variant='destructive' onClick={() => setOpen(true)}>
        {t('catalog:branches.deactivate')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        destructive
        isLoading={mutation.isPending}
        title={t('catalog:branches.deactivateTitle', { name: branch.name })}
        desc={t('catalog:branches.deactivateDescription')}
        confirmText={t('catalog:branches.deactivateConfirm')}
        handleConfirm={() => mutation.mutate()}
      />
    </>
  )
}

function ActivateBranchAction({ branch }: { branch: Branch }) {
  const apply = useBranchLifecycleMutation()
  const mutation = useMutation({
    mutationFn: () => apply(branch, true),
    onSuccess: () => toast.success(t('catalog:branches.activatedToast')),
    onError: (error) => toast.error(errorMessage(error)),
  })
  return (
    <Button
      type='button'
      variant='outline'
      disabled={mutation.isPending}
      onClick={() => mutation.mutate()}
    >
      {mutation.isPending
        ? t('catalog:branches.activating')
        : t('catalog:branches.activate')}
    </Button>
  )
}
