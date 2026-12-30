import { useState } from 'react'
import axios from 'axios'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@animateicons/react/lucide/arrow-left-icon'
import { toast } from 'sonner'
import { locale, t } from '@/lib/i18n'
import { parseResourceUuid } from '@/lib/resource-uuid'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  DetailLoadingSkeleton,
  KeyValueGrid,
  KeyValueItem,
  PageErrorState,
  PageHeader,
  SectionCard,
} from '@/components/layout/page-primitives'
import {
  errorMessage as financeErrorMessage,
  financeAdminApi,
} from '@/features/finance/api'
import { contactsApi, errorMessage } from './api'
import { ContactForm } from './components/contact-form'
import { contactKindLabel } from './model'

const routeApi = getRouteApi(
  '/_authenticated/_system/settings/system/contacts/$contactId'
)

export function ContactDetail() {
  const { contactId } = routeApi.useParams()
  const uuid = parseResourceUuid(contactId)
  const client = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [supplierPage, setSupplierPage] = useState(0)
  const [linkSupplierUuid, setLinkSupplierUuid] = useState<string | null>(null)
  const contact = useQuery({
    queryKey: ['contacts', 'detail', uuid],
    queryFn: () => {
      if (uuid === null) throw new Error(t('common:validation.uuid'))
      return contactsApi.get(uuid)
    },
    enabled: uuid !== null,
  })
  const suppliers = useQuery({
    queryKey: ['finance-admin', 'suppliers', 'link', supplierPage],
    queryFn: () =>
      financeAdminApi.suppliers({ page: supplierPage, pageSize: 20 }),
    placeholderData: keepPreviousData,
  })
  const link = useMutation({
    mutationFn: (input: { supplierUuid: string; contactUuid: string }) =>
      financeAdminApi.linkSupplier(input.supplierUuid, input.contactUuid),
    onSuccess: async () => {
      setLinkSupplierUuid(null)
      await client.invalidateQueries({
        queryKey: ['finance-admin', 'suppliers'],
      })
      toast.success(t('global:contacts.link.saved'))
    },
    onError: (caught) => toast.error(financeErrorMessage(caught)),
  })
  const detailStatus =
    contact.error && axios.isAxiosError(contact.error)
      ? contact.error.response?.status
      : undefined
  const record = contact.data
  const backLink = (
    <Link
      to='/settings/system/contacts'
      className='inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
    >
      <ArrowLeftIcon size={14} aria-hidden='true' />
      <span>{t('global:contacts.back')}</span>
    </Link>
  )

  return (
    <section className='space-y-6'>
      <PageHeader
        as='h2'
        back={backLink}
        title={
          record && !contact.isError
            ? record.displayName
            : t('global:contacts.detailTitle')
        }
        badge={
          record && !contact.isError ? (
            <StatusBadge tone={record.active ? 'positive' : 'neutral'}>
              {record.active
                ? t('catalog:common.active')
                : t('catalog:common.inactive')}
            </StatusBadge>
          ) : undefined
        }
        description={
          record && !contact.isError ? contactKindLabel(record.kind) : undefined
        }
        actions={
          record && !contact.isError ? (
            <Button
              type='button'
              variant='outline'
              onClick={() => {
                setEditing(true)
              }}
            >
              {t('catalog:common.edit')}
            </Button>
          ) : undefined
        }
      />
      {uuid === null && (
        <PageErrorState message={t('global:contacts.notFound')} />
      )}
      {uuid !== null && contact.isPending && (
        <DetailLoadingSkeleton label={t('global:contacts.detailLoading')} />
      )}
      {uuid !== null && contact.isError && detailStatus === 404 && (
        <PageErrorState message={t('global:contacts.notFound')} />
      )}
      {uuid !== null && contact.isError && detailStatus !== 404 && (
        <PageErrorState
          message={errorMessage(contact.error)}
          retryLabel={t('catalog:common.retry')}
          onRetry={() => void contact.refetch()}
        />
      )}
      {record && !contact.isError && (
        <>
          <SectionCard title={t('global:contacts.detailTitle')}>
            <KeyValueGrid columns={3}>
              <KeyValueItem
                label={t('global:contacts.fields.kind')}
                value={contactKindLabel(record.kind)}
              />
              <KeyValueItem
                label={t('global:contacts.fields.displayName')}
                value={record.displayName}
              />
              <KeyValueItem
                label={t('global:contacts.fields.legalName')}
                value={record.legalName || '—'}
              />
              <KeyValueItem
                label={t('global:contacts.fields.taxId')}
                value={record.taxId || '—'}
                numeric
              />
              <KeyValueItem
                label={t('global:contacts.fields.phone')}
                value={record.phone || '—'}
                numeric
              />
              <KeyValueItem
                label={t('global:contacts.fields.email')}
                value={record.email || '—'}
              />
              <KeyValueItem
                label={t('global:contacts.fields.status')}
                value={
                  <StatusBadge tone={record.active ? 'positive' : 'neutral'}>
                    {record.active
                      ? t('catalog:common.active')
                      : t('catalog:common.inactive')}
                  </StatusBadge>
                }
              />
              <KeyValueItem
                label={t('global:contacts.fields.updated')}
                value={new Date(record.updatedAt).toLocaleString(locale)}
                numeric
              />
            </KeyValueGrid>
          </SectionCard>
          <SectionCard
            title={t('global:contacts.link.title')}
            description={t('global:contacts.link.description')}
          >
            {suppliers.isPending && (
              <p role='status' className='text-sm text-muted-foreground'>
                {t('global:contacts.link.loading')}
              </p>
            )}
            {suppliers.isError && (
              <PageErrorState
                message={financeErrorMessage(suppliers.error)}
                retryLabel={t('catalog:common.retry')}
                onRetry={() => void suppliers.refetch()}
              />
            )}
            {suppliers.data && (
              <div className='space-y-4'>
                <Select
                  value={linkSupplierUuid ?? undefined}
                  onValueChange={setLinkSupplierUuid}
                >
                  <SelectTrigger className='w-full max-w-md'>
                    <SelectValue
                      placeholder={t('global:contacts.link.placeholder')}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {suppliers.data.items.map((supplier) => (
                      <SelectItem key={supplier.uuid} value={supplier.uuid}>
                        {supplier.name} ({supplier.organizationName})
                        {supplier.contactUuid
                          ? ` — ${supplier.contactName ?? supplier.contactUuid}`
                          : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className='flex flex-wrap gap-2'>
                  <Button
                    type='button'
                    disabled={
                      linkSupplierUuid === null ||
                      link.isPending ||
                      uuid === null
                    }
                    onClick={() => {
                      if (linkSupplierUuid === null || uuid === null) return
                      link.mutate({
                        supplierUuid: linkSupplierUuid,
                        contactUuid: uuid,
                      })
                    }}
                  >
                    {t('global:contacts.link.submit')}
                  </Button>
                  <Button
                    type='button'
                    variant='outline'
                    disabled={supplierPage === 0}
                    onClick={() =>
                      setSupplierPage((page) => Math.max(0, page - 1))
                    }
                  >
                    {t('catalog:common.previous')}
                  </Button>
                  <Button
                    type='button'
                    variant='outline'
                    disabled={
                      (supplierPage + 1) * 20 >= (suppliers.data.total ?? 0)
                    }
                    onClick={() => setSupplierPage((page) => page + 1)}
                  >
                    {t('catalog:common.next')}
                  </Button>
                </div>
              </div>
            )}
          </SectionCard>
          <ContactForm
            draft={editing ? { mode: 'edit', contact: record } : null}
            onOpenChange={setEditing}
            onSaved={() => {
              void contact.refetch()
            }}
          />
        </>
      )}
    </section>
  )
}
