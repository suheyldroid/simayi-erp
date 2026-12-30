import { useState } from 'react'
import axios from 'axios'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
import { t } from '@/lib/i18n'
import { parseResourceUuid } from '@/lib/resource-uuid'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  DetailLoadingSkeleton,
  KeyValueGrid,
  KeyValueItem,
  PageErrorState,
  PageHeader,
  SectionCard,
} from '@/components/layout/page-primitives'
import { errorMessage, financeAdminApi } from '@/features/finance/api'
import { ledgerKindLabel } from '@/features/finance/model'
import { AdminLedgerForm } from './components/ledger-form'

const routeApi = getRouteApi(
  '/_authenticated/_system/settings/system/ledgers/$ledgerId'
)

export function SystemLedgerDetail() {
  const { ledgerId } = routeApi.useParams()
  const uuid = parseResourceUuid(ledgerId)
  const [editing, setEditing] = useState(false)
  const ledger = useQuery({
    queryKey: ['finance-admin', 'ledgers', 'detail', uuid],
    queryFn: () => {
      if (uuid === null) throw new Error(t('common:validation.uuid'))
      return financeAdminApi.ledger(uuid)
    },
    enabled: uuid !== null,
  })
  const organizations = useQuery({
    queryKey: ['finance-admin', 'organizations', 'names'],
    queryFn: () => financeAdminApi.organizations({ page: 0, pageSize: 100 }),
  })
  const detailStatus =
    ledger.error && axios.isAxiosError(ledger.error)
      ? ledger.error.response?.status
      : undefined
  const record = ledger.data
  const organizationName = (id: string) =>
    organizations.data?.items.find((org) => org.id === id)?.name ?? id
  const backLink = (
    <Link
      to='/settings/system/ledgers'
      className='inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
    >
      <ArrowLeftIcon size={14} aria-hidden='true' />
      <span>{t('global:ledgers.back')}</span>
    </Link>
  )

  return (
    <section className='space-y-6'>
      <PageHeader
        as='h2'
        back={backLink}
        title={
          record && !ledger.isError
            ? record.name
            : t('global:ledgers.detailTitle')
        }
        badge={
          record && !ledger.isError ? (
            <StatusBadge tone={record.active ? 'positive' : 'neutral'}>
              {record.active
                ? t('catalog:common.active')
                : t('catalog:common.inactive')}
            </StatusBadge>
          ) : undefined
        }
        description={
          record && !ledger.isError
            ? ledgerKindLabel(record.kind)
            : undefined
        }
        actions={
          record && !ledger.isError ? (
            <Button
              type='button'
              variant='outline'
              onClick={() => setEditing(true)}
            >
              {t('catalog:common.edit')}
            </Button>
          ) : undefined
        }
      />
      {uuid === null && (
        <PageErrorState message={t('global:ledgers.notFound')} />
      )}
      {uuid !== null && ledger.isPending && (
        <DetailLoadingSkeleton label={t('global:ledgers.detailLoading')} />
      )}
      {uuid !== null && ledger.isError && detailStatus === 404 && (
        <PageErrorState message={t('global:ledgers.notFound')} />
      )}
      {uuid !== null && ledger.isError && detailStatus !== 404 && (
        <PageErrorState
          message={errorMessage(ledger.error)}
          retryLabel={t('catalog:common.retry')}
          onRetry={() => void ledger.refetch()}
        />
      )}
      {record && !ledger.isError && (
        <>
          <SectionCard title={t('global:ledgers.detailTitle')}>
            <KeyValueGrid columns={2}>
              <KeyValueItem
                label={t('global:ledgers.fields.kind')}
                value={ledgerKindLabel(record.kind)}
              />
              {record.kind === 'current' ? (
                <>
                  <KeyValueItem
                    label={t('global:ledgers.fields.contact')}
                    value={
                      record.contactUuid ? (
                        <Link
                          to='/settings/system/contacts/$contactId'
                          params={{ contactId: record.contactUuid }}
                          className='text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
                        >
                          {record.contactName ?? record.contactUuid}
                        </Link>
                      ) : (
                        '—'
                      )
                    }
                  />
                  <KeyValueItem
                    label={t('global:ledgers.fields.organizations')}
                    value={
                      record.organizationIds.length === 0
                        ? '—'
                        : record.organizationIds
                            .map((id) => organizationName(id))
                            .join(', ')
                    }
                  />
                </>
              ) : (
                <>
                  <KeyValueItem
                    label={t('global:ledgers.fields.ownerOrganization')}
                    value={
                      record.ownerOrganizationId
                        ? organizationName(record.ownerOrganizationId)
                        : '—'
                    }
                  />
                  <KeyValueItem
                    label={t('global:ledgers.fields.ownerBranch')}
                    value={
                      record.ownerBranchName ??
                      record.ownerBranchUuid ??
                      t('global:ledgers.ownership.noBranch')
                    }
                  />
                </>
              )}
              <KeyValueItem
                label={t('global:ledgers.fields.status')}
                value={
                  <StatusBadge tone={record.active ? 'positive' : 'neutral'}>
                    {record.active
                      ? t('catalog:common.active')
                      : t('catalog:common.inactive')}
                  </StatusBadge>
                }
              />
            </KeyValueGrid>
            <p className='border-t border-border-subtle pt-4 text-sm text-muted-foreground'>
              {t('global:ledgers.adminHint')}
            </p>
          </SectionCard>
          <AdminLedgerForm
            draft={editing ? { mode: 'edit', ledger: record } : null}
            onOpenChange={setEditing}
            onSaved={() => {
              void ledger.refetch()
            }}
          />
        </>
      )}
    </section>
  )
}
