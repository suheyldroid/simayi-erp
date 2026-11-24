import { Link } from '@tanstack/react-router'
import { t } from '@/lib/i18n'
import { organizationLocation } from '@/lib/organization-navigation'
import { cn } from '@/lib/utils'
import type { SettingsCategory } from '../settings-category'

function tabClassName(active: boolean) {
  return cn(
    'inline-flex h-full items-center justify-center rounded-md border border-transparent px-3 py-1 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
    active
      ? 'border-border bg-background text-foreground shadow-sm'
      : 'text-muted-foreground hover:text-foreground'
  )
}

/**
 * Horizontal settings categories. The tabs are real route links so back,
 * forward and direct links select the same category; active state comes from
 * the verified path, never from local selection state. System exists only for
 * platform administrators and points at the nested admin gate.
 */
export function SettingsTabs({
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
  return (
    <nav
      aria-label={t('global:settings.nav.ariaLabel')}
      className='w-full overflow-x-auto'
    >
      <ul className='inline-flex h-9 min-w-full items-center gap-1 rounded-lg bg-muted p-0.75 text-muted-foreground sm:w-fit sm:min-w-0'>
        {platformAdmin ? (
          <li className='flex h-full'>
            <Link
              to='/settings/system/users'
              aria-current={category === 'system' ? 'page' : undefined}
              className={tabClassName(category === 'system')}
            >
              {t('global:settings.nav.system')}
            </Link>
          </li>
        ) : null}
        <li className='flex h-full'>
          {organizationSlug ? (
            <Link
              {...organizationLocation(
                organizationSlug,
                null,
                '/settings/manage'
              )}
              aria-current={category === 'company' ? 'page' : undefined}
              className={tabClassName(category === 'company')}
            >
              {t('global:settings.nav.company')}
            </Link>
          ) : (
            <Link
              to='/settings/company'
              aria-current={category === 'company' ? 'page' : undefined}
              className={tabClassName(category === 'company')}
            >
              {t('global:settings.nav.company')}
            </Link>
          )}
        </li>
        <li className='flex h-full'>
          {organizationSlug ? (
            branchUuid ? (
              <Link
                {...organizationLocation(
                  organizationSlug,
                  branchUuid,
                  '/settings/recipes'
                )}
                aria-current={category === 'branch' ? 'page' : undefined}
                className={tabClassName(category === 'branch')}
              >
                {t('global:settings.nav.branch')}
              </Link>
            ) : (
              <Link
                {...organizationLocation(
                  organizationSlug,
                  null,
                  '/settings/branch'
                )}
                aria-current={category === 'branch' ? 'page' : undefined}
                className={tabClassName(category === 'branch')}
              >
                {t('global:settings.nav.branch')}
              </Link>
            )
          ) : (
            <Link
              to='/settings/branch'
              aria-current={category === 'branch' ? 'page' : undefined}
              className={tabClassName(category === 'branch')}
            >
              {t('global:settings.nav.branch')}
            </Link>
          )}
        </li>
      </ul>
    </nav>
  )
}
