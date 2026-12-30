import { type ComponentType } from 'react'
import { Link, useLocation, useRouter } from '@tanstack/react-router'
import { BookOpenIcon } from '@animateicons/react/lucide/book-open-icon'
import { Building2Icon } from '@animateicons/react/lucide/building-2-icon'
import { RulerIcon } from '@animateicons/react/lucide/ruler-icon'
import { UsersIcon } from '@animateicons/react/lucide/users-icon'
import { UsersRoundIcon } from '@animateicons/react/lucide/users-round-icon'
import { WalletIcon } from '@animateicons/react/lucide/wallet-icon'
import { t } from '@/lib/i18n'
import { organizationLocation } from '@/lib/organization-navigation'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/components/ui/button'
import { organizationSettingsNavEntries } from '@/components/layout/data/sidebar-data'
import { ImportButton } from '@/features/imports/entry-button'
import type { SettingsCategory } from '../settings-category'

type StaticSettingsPath =
  | '/settings/system/users'
  | '/settings/system/units'
  | '/settings/system/contacts'
  | '/settings/system/ledgers'

const systemEntries: readonly {
  title: string
  to: StaticSettingsPath
  icon: ComponentType<{ size?: number; className?: string }>
  matchChildren?: boolean
}[] = [
  {
    title: t('global:settings.nav.users'),
    to: '/settings/system/users',
    icon: UsersIcon,
  },
  {
    title: t('global:settings.nav.units'),
    to: '/settings/system/units',
    icon: RulerIcon,
    matchChildren: true,
  },
  {
    title: t('global:settings.nav.contacts'),
    to: '/settings/system/contacts',
    icon: UsersRoundIcon,
    matchChildren: true,
  },
  {
    title: t('global:settings.nav.ledgers'),
    to: '/settings/system/ledgers',
    icon: WalletIcon,
    matchChildren: true,
  },
]

function isActivePath(pathname: string, href: string, matchChildren = false) {
  const current = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const rawTarget = href.split('?')[0] ?? href
  const target =
    rawTarget.length > 1 ? rawTarget.replace(/\/+$/, '') : rawTarget
  return (
    current === target || (matchChildren && current.startsWith(`${target}/`))
  )
}

function navLinkClassName(active: boolean) {
  return cn(
    buttonVariants({ variant: 'ghost', size: 'sm' }),
    'h-9 w-full justify-start gap-2.5 border-s-2 px-3 font-normal',
    active
      ? 'border-primary bg-card font-medium text-foreground hover:bg-card'
      : 'border-transparent text-muted-foreground hover:bg-accent/50 hover:text-foreground'
  )
}

function SystemSettingsNav({ pathname }: { pathname: string }) {
  return (
    <ul className='space-y-1'>
      {systemEntries.map((entry) => {
        const Icon = entry.icon
        const active = isActivePath(pathname, entry.to, entry.matchChildren)
        return (
          <li key={entry.to}>
            <Link
              to={entry.to}
              aria-current={active ? 'page' : undefined}
              className={navLinkClassName(active)}
            >
              <Icon aria-hidden='true' size={16} className='shrink-0' />
              {entry.title}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function CompanySettingsNav({
  organizationSlug,
  branchUuid,
}: {
  organizationSlug: string
  branchUuid: string | null
}) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const router = useRouter()
  // Shared company pages also exist under the branch mirror. Compare against
  // the company path so the matching company entry stays active, while the
  // import action disappears: it would otherwise import into the branch scope
  // hidden under a Company tab.
  const comparisonPathname = branchUuid
    ? pathname.replace(/\/b\/[^/]+(?=\/settings(?:\/|$))/, '')
    : pathname
  return (
    <ul className='space-y-1'>
      {organizationSettingsNavEntries.map((entry) => {
        const href = router.buildLocation(
          organizationLocation(organizationSlug, null, entry.target)
        ).href
        const active = isActivePath(
          comparisonPathname,
          href,
          entry.matchChildren
        )
        const Icon = entry.icon
        return (
          <li key={entry.target}>
            <Link
              to={href}
              aria-current={active ? 'page' : undefined}
              className={navLinkClassName(active)}
            >
              <Icon aria-hidden='true' size={16} className='shrink-0' />
              {entry.title}
            </Link>
          </li>
        )
      })}
      {branchUuid === null ? (
        <li>
          <ImportButton
            variant='ghost'
            size='sm'
            className='w-full justify-start'
            withIcon
          />
        </li>
      ) : null}
    </ul>
  )
}

function BranchSettingsNav({
  organizationSlug,
  branchUuid,
}: {
  organizationSlug: string
  branchUuid: string
}) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const router = useRouter()
  const recipesHref = router.buildLocation(
    organizationLocation(organizationSlug, branchUuid, '/settings/recipes')
  ).href
  const detailsHref = router.buildLocation(
    organizationLocation(
      organizationSlug,
      branchUuid,
      '/settings/branches/$branchId',
      { branchId: branchUuid }
    )
  ).href
  return (
    <ul className='space-y-1'>
      <li>
        <Link
          to={recipesHref}
          aria-current={
            isActivePath(pathname, recipesHref, true) ? 'page' : undefined
          }
          className={navLinkClassName(
            isActivePath(pathname, recipesHref, true)
          )}
        >
          <BookOpenIcon aria-hidden='true' size={16} className='shrink-0' />
          {t('common:navigation.recipes')}
        </Link>
      </li>
      <li>
        <Link
          to={detailsHref}
          aria-current={
            isActivePath(pathname, detailsHref) ? 'page' : undefined
          }
          className={navLinkClassName(isActivePath(pathname, detailsHref))}
        >
          <Building2Icon aria-hidden='true' size={16} className='shrink-0' />
          {t('global:settings.nav.branchDetails')}
        </Link>
      </li>
      <li>
        <ImportButton
          variant='ghost'
          size='sm'
          className='w-full justify-start'
          withIcon
        />
      </li>
    </ul>
  )
}

/**
 * Category navigation. Only the active category's links render, so a company
 * link can never appear under a branch tab and no branch-scoped page is
 * mounted for an unverified selection.
 */
export function SettingsCategoryNav({
  category,
  organizationSlug,
  branchUuid,
  platformAdmin,
}: {
  category: SettingsCategory
  organizationSlug: string | null
  branchUuid: string | null
  platformAdmin: boolean
}) {
  const pathname = useLocation({ select: (location) => location.pathname })

  if (category === 'system') {
    if (!platformAdmin) return null
    return (
      <nav aria-label={t('global:settings.nav.linksLabel')}>
        <SystemSettingsNav pathname={pathname} />
      </nav>
    )
  }

  if (!organizationSlug) {
    return (
      <p className='text-sm text-muted-foreground'>
        {category === 'branch'
          ? t('global:settings.nav.branchSelectCompany')
          : t('global:settings.nav.companySelectCompany')}
      </p>
    )
  }

  if (category === 'branch') {
    if (!branchUuid) {
      return (
        <p className='text-sm text-muted-foreground'>
          {t('global:settings.nav.branchSelectBranch')}
        </p>
      )
    }
    return (
      <nav aria-label={t('global:settings.nav.linksLabel')}>
        <BranchSettingsNav
          organizationSlug={organizationSlug}
          branchUuid={branchUuid}
        />
      </nav>
    )
  }

  return (
    <nav aria-label={t('global:settings.nav.linksLabel')}>
      <CompanySettingsNav
        organizationSlug={organizationSlug}
        branchUuid={branchUuid}
      />
    </nav>
  )
}
