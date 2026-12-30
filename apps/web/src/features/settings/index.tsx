import { useQuery } from '@tanstack/react-query'
import { Outlet, useLocation, useMatch } from '@tanstack/react-router'
import { isAdministrator, sessionQuery } from '@/lib/auth'
import { useOptionalBranch } from '@/lib/branch-boundary'
import { t } from '@/lib/i18n'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { Search } from '@/components/search'
import { SettingsScopeSelection } from './components/scope-selection'
import { SettingsCategoryNav } from './components/settings-category-nav'
import { SettingsTabs } from './components/settings-tabs'
import { settingsCategory } from './settings-category'

const ORGANIZATION_ROUTE_ID = '/_authenticated/o/$organizationSlug' as const

/**
 * Shared settings frame for the global system settings, company settings and
 * branch settings paths. It owns the one page heading, the horizontal
 * System/Company/Branch tabs, the active category navigation and the scope
 * selection. Profile is a separate global page, so no personal page is nested
 * here.
 *
 * The category and the actual company/branch selection come from the verified
 * path; no select or local tenant state exists. The frame never activates an
 * organization and reads only the global native membership list for the
 * company chooser.
 */
export function Settings({ children }: { children?: React.ReactNode }) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const branch = useOptionalBranch()
  const organizationMatch = useMatch({
    from: ORGANIZATION_ROUTE_ID,
    shouldThrow: false,
  })
  const session = useQuery(sessionQuery)
  const platformAdmin = session.isSuccess && isAdministrator(session.data?.user)
  const organization = organizationMatch?.context.organization ?? null
  const organizationSlug = organizationMatch?.context.organizationSlug ?? null
  const branchUuid = branch?.branchUuid ?? null
  const category = settingsCategory(pathname, branchUuid)

  return (
    <>
      <Header>
        <Search className='me-auto' />
        <ProfileDropdown />
      </Header>

      <Main fixed className='gap-6'>
        <div className='flex flex-col gap-4 border-b border-border-subtle pb-5 lg:flex-row lg:items-end lg:justify-between'>
          <div className='space-y-1'>
            <h1 className='text-2xl font-semibold tracking-tight text-foreground'>
              {t('global:settings.frame.title')}
            </h1>
            <p className='max-w-2xl text-sm leading-relaxed text-muted-foreground'>
              {t('global:settings.frame.description')}
            </p>
          </div>
          <SettingsTabs
            category={category}
            organizationSlug={organizationSlug}
            branchUuid={branchUuid}
            platformAdmin={platformAdmin}
          />
        </div>
        <div className='flex min-h-0 flex-1 flex-col gap-8 overflow-hidden lg:flex-row lg:gap-10'>
          <aside className='shrink-0 lg:sticky lg:top-6 lg:w-56 lg:self-start'>
            <div className='max-h-[45svh] overflow-y-auto pe-1 lg:max-h-[calc(100svh-14rem)]'>
              <SettingsCategoryNav
                category={category}
                organizationSlug={organizationSlug}
                branchUuid={branchUuid}
                platformAdmin={platformAdmin}
              />
            </div>
          </aside>
          <div className='flex min-h-0 min-w-0 flex-1 flex-col gap-6 overflow-y-auto pb-4'>
            <SettingsScopeSelection
              key={`${category}:${organizationSlug ?? 'none'}:${branchUuid ?? 'none'}`}
              category={category}
              organization={organization}
              organizationSlug={organizationSlug}
            />
            <div className='flex min-w-0 flex-1 flex-col'>
              {children ?? <Outlet />}
            </div>
          </div>
        </div>
      </Main>
    </>
  )
}
