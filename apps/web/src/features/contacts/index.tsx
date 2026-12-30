import { useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { t } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { contactsApi, errorMessage } from './api'
import { ContactForm } from './components/contact-form'
import { contactKindLabel, type Contact } from './model'

const PAGE_SIZE = 20

export function ContactsPage() {
  return <ContactDirectory />
}

function CreateContactAction() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type='button' onClick={() => setOpen(true)}>
        {t('global:contacts.new')}
      </Button>
      <ContactForm
        draft={open ? { mode: 'create' } : null}
        onOpenChange={setOpen}
        onSaved={(saved) => {
          void navigate({
            to: '/settings/system/contacts/$contactId',
            params: { contactId: saved.uuid },
          })
        }}
      />
    </>
  )
}

function ContactDirectory() {
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [search, setSearch] = useState('')
  const contacts = useQuery({
    queryKey: ['contacts', 'list', page, pageSize, search],
    queryFn: () => contactsApi.list({ page, search, pageSize }),
    placeholderData: keepPreviousData,
  })
  const columns = useMemo<SortableColumn<Contact>[]>(
    () => [
      {
        id: 'displayName',
        header: t('global:contacts.fields.displayName'),
        accessorFn: (row) => row.displayName,
        cell: ({ getValue }) => (
          <span className='font-medium text-foreground'>
            {String(getValue() ?? '')}
          </span>
        ),
      },
      {
        id: 'kind',
        header: t('global:contacts.fields.kind'),
        accessorFn: (row) => contactKindLabel(row.kind),
        cell: ({ row }) => contactKindLabel(row.original.kind),
      },
      {
        id: 'email',
        header: t('global:contacts.fields.email'),
        accessorFn: (row) => row.email,
        cell: ({ getValue }) => String(getValue() ?? '') || '—',
      },
      {
        id: 'status',
        header: t('global:contacts.fields.status'),
        accessorFn: (row) =>
          row.active
            ? t('catalog:common.active')
            : t('catalog:common.inactive'),
        cell: ({ row }) => (
          <StatusBadge tone={row.original.active ? 'positive' : 'neutral'}>
            {row.original.active
              ? t('catalog:common.active')
              : t('catalog:common.inactive')}
          </StatusBadge>
        ),
      },
      {
        id: 'actions',
        header: t('catalog:common.actions'),
        enableSorting: false,
        meta: { label: t('catalog:common.actions'), width: 72 },
        cell: ({ row }) => (
          <Button asChild size='icon' variant='ghost'>
            <Link
              to='/settings/system/contacts/$contactId'
              params={{ contactId: row.original.uuid }}
              aria-label={t('global:contacts.viewDetails', {
                name: row.original.displayName,
              })}
              title={t('catalog:common.details')}
            >
              <ArrowRightIcon size={16} aria-hidden='true' />
            </Link>
          </Button>
        ),
      },
    ],
    []
  )

  return (
    <section className='space-y-6'>
      <PageHeader
        as='h2'
        title={t('global:contacts.title')}
        description={t('global:contacts.description')}
        actions={<CreateContactAction />}
      />
      {contacts.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('global:contacts.loading')}
        </p>
      )}
      {contacts.isError && (
        <PageErrorState
          message={errorMessage(contacts.error)}
          retryLabel={t('catalog:common.retry')}
          onRetry={() => void contacts.refetch()}
        />
      )}
      <SortableDataTable
        data={contacts.data?.items ?? []}
        columns={columns}
        getRowId={(row) => row.uuid}
        caption={t('global:contacts.caption')}
        emptyMessage={
          search ? t('global:contacts.emptySearch') : t('global:contacts.empty')
        }
        search={{
          label: t('global:contacts.searchLabel'),
          placeholder: t('global:contacts.searchPlaceholder'),
          value: search,
          onChange: (value) => {
            setSearch(value)
            setPage(0)
          },
        }}
        pagination={{
          pageIndex: page,
          pageSize,
          total: contacts.data?.total ?? 0,
          loading: contacts.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
    </section>
  )
}
