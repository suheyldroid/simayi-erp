import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate, useRouter } from '@tanstack/react-router'
import { useOptionalBranch } from '@/lib/branch-boundary'
import { locale, t } from '@/lib/i18n'
import { organizationLocation } from '@/lib/organization-navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { branchesListQueryOptions } from '@/features/branches/api'
import { useOrganizationMemberships } from '@/features/organization/membership-query'
import type { OrganizationRecord } from '@/features/organization/model'
import type { SettingsCategory } from '../settings-category'

const BRANCH_PAGE_SIZE = 6

function organizationName(organization: OrganizationRecord) {
  return organization.name || organization.slug || organization.id
}

function SelectedIdentity({ label, name }: { label: string; name: string }) {
  return (
    <div className='min-w-0'>
      <p className='text-xs font-medium tracking-wide text-muted-foreground uppercase'>
        {label}
      </p>
      <p className='truncate font-medium'>{name}</p>
    </div>
  )
}

/**
 * Company chooser. It is a visible, searchable list over the global native
 * membership array, never a select and never a tenant read. Choosing a company
 * navigates to the verified company path; the source of truth stays the URL.
 */
function CompanyChooser({
  intent,
  selectedSlug,
  onCancel,
}: {
  intent: 'company' | 'branch'
  selectedSlug: string | null
  onCancel?: () => void
}) {
  const navigate = useNavigate()
  const router = useRouter()
  const pathname = useLocation({ select: (location) => location.pathname })
  const memberships = useOrganizationMemberships()
  const [search, setSearch] = useState('')
  const all = (memberships.data ?? []).filter(
    (organization) => organization.slug.length > 0
  )
  const needle = search.trim().toLocaleLowerCase(locale)
  const slugNeedle = search.trim().toLowerCase()
  const filtered = needle
    ? all.filter(
        (organization) =>
          organizationName(organization)
            .toLocaleLowerCase(locale)
            .includes(needle) ||
          organization.slug.toLowerCase().includes(slugNeedle)
      )
    : all

  function choose(slug: string) {
    const target =
      intent === 'branch'
        ? organizationLocation(slug, null, '/settings/branch')
        : organizationLocation(slug, null, '/settings/manage')
    if (
      onCancel &&
      router.buildLocation(target).pathname.replace(/\/+$/, '') ===
        pathname.replace(/\/+$/, '')
    ) {
      onCancel()
      return
    }
    void navigate(target)
  }

  return (
    <div className='space-y-3'>
      <div className='flex flex-wrap items-start justify-between gap-2'>
        <div>
          <h2 className='text-sm font-medium'>
            {t('global:settings.nav.selectCompanyTitle')}
          </h2>
          <p className='text-sm text-muted-foreground'>
            {t('global:settings.nav.selectCompanyDescription')}
          </p>
        </div>
        {onCancel ? (
          <Button variant='ghost' size='sm' onClick={onCancel}>
            {t('global:settings.nav.cancel')}
          </Button>
        ) : null}
      </div>

      <div className='space-y-1'>
        <Label htmlFor='settings-company-search'>
          {t('global:settings.nav.companySearchLabel')}
        </Label>
        <Input
          id='settings-company-search'
          type='search'
          value={search}
          placeholder={t('global:settings.nav.companySearchPlaceholder')}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {memberships.isPending ? (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('global:settings.nav.companiesLoading')}
        </p>
      ) : null}
      {memberships.isError ? (
        <p role='alert' className='text-sm'>
          {t('global:settings.nav.companiesFailed')}{' '}
          <Button
            type='button'
            variant='link'
            size='sm'
            className='h-auto p-0'
            onClick={() => void memberships.refetch()}
          >
            {t('global:shared.retry')}
          </Button>
        </p>
      ) : null}
      {memberships.isSuccess && all.length === 0 ? (
        <p className='text-sm text-muted-foreground'>
          {t('global:settings.nav.noCompanies')}
        </p>
      ) : null}
      {memberships.isSuccess && all.length > 0 && filtered.length === 0 ? (
        <p className='text-sm text-muted-foreground'>
          {t('global:settings.nav.noCompanyMatches')}
        </p>
      ) : null}
      {filtered.length > 0 ? (
        <ul
          aria-label={t('global:settings.nav.companyListLabel')}
          className='max-h-64 space-y-1 overflow-y-auto pe-1'
        >
          {filtered.map((organization) => {
            const selected = organization.slug === selectedSlug
            return (
              <li key={organization.id}>
                <button
                  type='button'
                  onClick={() => choose(organization.slug)}
                  aria-current={selected ? 'true' : undefined}
                  className='flex w-full flex-col items-start gap-0.5 rounded-md border border-border px-3 py-2 text-start text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none aria-[current=true]:border-primary'
                >
                  <span className='font-medium'>
                    {organizationName(organization)}
                  </span>
                  <span className='text-xs text-muted-foreground'>
                    {organization.slug}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}

/**
 * Branch chooser. It reads the organization branch directory with real
 * search and pagination, so every branch stays reachable. It only mounts
 * inside the verified company boundary and navigating to a branch never
 * carries the previous record id.
 */
function BranchChooser({
  organizationSlug,
  selectedUuid,
  onCancel,
}: {
  organizationSlug: string
  selectedUuid: string | null
  onCancel?: () => void
}) {
  const navigate = useNavigate()
  const router = useRouter()
  const pathname = useLocation({ select: (location) => location.pathname })
  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const branches = useQuery({
    ...branchesListQueryOptions({
      page,
      search,
      limit: BRANCH_PAGE_SIZE,
    }),
    placeholderData: keepPreviousData,
  })
  const items = branches.data?.items ?? []
  const total = branches.data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / BRANCH_PAGE_SIZE))
  const canGoBack = page > 0
  const canGoForward = page + 1 < totalPages

  function choose(branchUuid: string) {
    const target = organizationLocation(
      organizationSlug,
      branchUuid,
      '/settings/recipes'
    )
    if (
      onCancel &&
      router.buildLocation(target).pathname.replace(/\/+$/, '') ===
        pathname.replace(/\/+$/, '')
    ) {
      onCancel()
      return
    }
    void navigate(target)
  }

  return (
    <div className='space-y-3'>
      <div className='flex flex-wrap items-start justify-between gap-2'>
        <div>
          <h2 className='text-sm font-medium'>
            {t('global:settings.nav.selectBranchTitle')}
          </h2>
          <p className='text-sm text-muted-foreground'>
            {t('global:settings.nav.selectBranchDescription')}
          </p>
        </div>
        {onCancel ? (
          <Button variant='ghost' size='sm' onClick={onCancel}>
            {t('global:settings.nav.cancel')}
          </Button>
        ) : null}
      </div>

      <div className='space-y-1'>
        <Label htmlFor='settings-branch-search'>
          {t('global:settings.nav.branchSearchLabel')}
        </Label>
        <Input
          id='settings-branch-search'
          type='search'
          value={search}
          placeholder={t('global:settings.nav.branchSearchPlaceholder')}
          onChange={(event) => {
            setSearch(event.target.value)
            setPage(0)
          }}
        />
      </div>

      {branches.isPending ? (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('global:settings.nav.branchesLoading')}
        </p>
      ) : null}
      {branches.isError ? (
        <p role='alert' className='text-sm'>
          {t('global:settings.nav.branchesFailed')}{' '}
          <Button
            type='button'
            variant='link'
            size='sm'
            className='h-auto p-0'
            onClick={() => void branches.refetch()}
          >
            {t('global:shared.retry')}
          </Button>
        </p>
      ) : null}
      {branches.isSuccess && items.length === 0 ? (
        <p className='text-sm text-muted-foreground'>
          {search.trim()
            ? t('global:settings.nav.noBranchMatches')
            : t('global:settings.nav.noBranches')}
        </p>
      ) : null}
      {items.length > 0 ? (
        <ul
          aria-label={t('global:settings.nav.branchListLabel')}
          aria-busy={branches.isFetching}
          className='max-h-64 space-y-1 overflow-y-auto pe-1'
        >
          {items.map((branch) => {
            const selected = branch.uuid === selectedUuid
            return (
              <li key={branch.uuid}>
                <button
                  type='button'
                  onClick={() => choose(branch.uuid)}
                  aria-current={selected ? 'true' : undefined}
                  className='flex w-full flex-col items-start gap-0.5 rounded-md border border-border px-3 py-2 text-start text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none aria-[current=true]:border-primary'
                >
                  <span className='font-medium'>
                    {branch.name}
                    {branch.active
                      ? ''
                      : t('global:settings.nav.branchInactive')}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}

      <div className='flex flex-wrap items-center justify-between gap-2'>
        <Button
          type='button'
          variant='outline'
          size='sm'
          disabled={!canGoBack || branches.isFetching}
          onClick={() => setPage((current) => Math.max(0, current - 1))}
        >
          {t('global:settings.nav.previousPage')}
        </Button>
        <p
          role='status'
          aria-live='polite'
          className='text-xs text-muted-foreground'
        >
          {t('global:settings.nav.pageStatus', {
            page: page + 1,
            total: totalPages,
          })}
        </p>
        <Button
          type='button'
          variant='outline'
          size='sm'
          disabled={!canGoForward || branches.isFetching}
          onClick={() => setPage((current) => current + 1)}
        >
          {t('global:settings.nav.nextPage')}
        </Button>
      </div>
    </div>
  )
}

function CompanyScope({
  organization,
  organizationSlug,
  intent,
}: {
  organization: OrganizationRecord | null
  organizationSlug: string | null
  intent: 'company' | 'branch'
}) {
  const [changing, setChanging] = useState(false)
  const showChooser = organizationSlug === null || changing

  return (
    <section
      aria-label={t('global:settings.nav.company')}
      className='space-y-3 rounded-md border border-border p-3'
    >
      {organizationSlug && organization ? (
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <SelectedIdentity
            label={t('global:settings.nav.selectedCompany')}
            name={organizationName(organization)}
          />
          {!changing ? (
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => setChanging(true)}
            >
              {t('global:settings.nav.changeCompany')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {showChooser ? (
        <CompanyChooser
          intent={intent}
          selectedSlug={organizationSlug}
          onCancel={changing ? () => setChanging(false) : undefined}
        />
      ) : null}
    </section>
  )
}

function BranchScope({
  organization,
  organizationSlug,
}: {
  organization: OrganizationRecord | null
  organizationSlug: string | null
}) {
  const branch = useOptionalBranch()
  const [changingCompany, setChangingCompany] = useState(false)
  const [changingBranch, setChangingBranch] = useState(false)

  if (!organizationSlug) {
    return (
      <section
        aria-label={t('global:settings.nav.branch')}
        className='rounded-md border border-border p-3'
      >
        <CompanyChooser intent='branch' selectedSlug={null} />
      </section>
    )
  }

  return (
    <section
      aria-label={t('global:settings.nav.branch')}
      className='space-y-3 rounded-md border border-border p-3'
    >
      {organization ? (
        <div className='flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3'>
          <SelectedIdentity
            label={t('global:settings.nav.selectedCompany')}
            name={organizationName(organization)}
          />
          {!changingCompany ? (
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => setChangingCompany(true)}
            >
              {t('global:settings.nav.changeCompany')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {changingCompany ? (
        <CompanyChooser
          intent='branch'
          selectedSlug={organizationSlug}
          onCancel={() => setChangingCompany(false)}
        />
      ) : null}

      <div className='space-y-3'>
        {branch ? (
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <SelectedIdentity
              label={t('global:settings.nav.selectedBranch')}
              name={branch.branch.name}
            />
            {!changingBranch ? (
              <Button
                type='button'
                variant='outline'
                size='sm'
                onClick={() => setChangingBranch(true)}
              >
                {t('global:settings.nav.changeBranch')}
              </Button>
            ) : null}
          </div>
        ) : null}
        {!branch || changingBranch ? (
          <BranchChooser
            organizationSlug={organizationSlug}
            selectedUuid={branch?.branchUuid ?? null}
            onCancel={
              changingBranch ? () => setChangingBranch(false) : undefined
            }
          />
        ) : null}
      </div>
    </section>
  )
}

/**
 * Scope selection for the active settings category. Company shows the selected
 * company with an explicit change action (or the global membership list when no
 * company is selected). Branch adds the company identity and the branch list.
 * The system category has no scope picker.
 */
export function SettingsScopeSelection({
  category,
  organization,
  organizationSlug,
}: {
  category: SettingsCategory
  organization: OrganizationRecord | null
  organizationSlug: string | null
}) {
  if (category === 'system') return null
  if (category === 'company') {
    return (
      <CompanyScope
        organization={organization}
        organizationSlug={organizationSlug}
        intent='company'
      />
    )
  }
  return (
    <BranchScope
      organization={organization}
      organizationSlug={organizationSlug}
    />
  )
}
