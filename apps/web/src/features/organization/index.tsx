import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { sessionQuery } from '@/lib/auth'
import { locale, t } from '@/lib/i18n'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { MembershipOrganizationsTable } from './membership-list'
import { useOrganizationMemberships } from './membership-query'
import { CreateOrganizationSheet } from './organization-forms'

const PAGE_SIZE = 10

export function Organizations() {
  const session = useQuery(sessionQuery)
  const activeOrganizationId =
    session.data?.session.activeOrganizationId ?? null
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [search, setSearch] = useState('')
  const organizations = useOrganizationMemberships()
  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase(locale)
    // Slugs stay in their canonical ASCII form, so they match on the ASCII
    // needle only.
    const slugNeedle = search.trim().toLowerCase()
    if (!needle) return organizations.data ?? []
    return (organizations.data ?? []).filter(
      (organization) =>
        organization.name.toLocaleLowerCase(locale).includes(needle) ||
        organization.slug.toLowerCase().includes(slugNeedle)
    )
  }, [organizations.data, search])
  const pageRows = filtered.slice(page * pageSize, (page + 1) * pageSize)

  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <PageHeader
          title={t('global:organizations.title')}
          description={t('global:organizations.description')}
          actions={<CreateOrganizationSheet />}
        />
        <section className='space-y-4'>
          {organizations.isPending ? (
            <p role='status' className='text-sm text-muted-foreground'>
              {t('global:organizations.loading')}
            </p>
          ) : null}
          {organizations.isError ? (
            <PageErrorState
              message={t('global:organizations.loadFailed')}
              retryLabel={t('global:shared.retry')}
              onRetry={() => void organizations.refetch()}
            />
          ) : null}
          <p className='text-sm text-muted-foreground'>
            {t('global:organizations.detailsHint')}
          </p>
          <MembershipOrganizationsTable
            organizations={pageRows}
            activeOrganizationId={activeOrganizationId}
            caption={t('global:organizations.caption')}
            emptyMessage={
              organizations.data?.length === 0
                ? t('global:organizations.emptyNone')
                : t('global:organizations.emptyFiltered')
            }
            search={{
              label: t('global:organizations.searchLabel'),
              placeholder: t('global:organizations.searchPlaceholder'),
              value: search,
              onChange: (value) => {
                setSearch(value)
                setPage(0)
              },
            }}
            pagination={{
              pageIndex: page,
              pageSize,
              total: filtered.length,
              loading: false,
              onPageChange: setPage,
              onPageSizeChange: setPageSize,
            }}
          />
        </section>
      </Main>
    </>
  )
}
