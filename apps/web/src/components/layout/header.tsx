import { useMatch } from '@tanstack/react-router'
import { useOptionalBranch } from '@/lib/branch-boundary'
import { t } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { StatusBadge } from '@/components/ui/status-badge'

const ORGANIZATION_ROUTE_ID = '/_authenticated/o/$organizationSlug' as const

type HeaderProps = React.HTMLAttributes<HTMLElement> & {
  fixed?: boolean
  ref?: React.Ref<HTMLElement>
}

/**
 * Flat page header bar. Carries a calm scope indicator (company + active or
 * inactive branch) inside the organization boundary without issuing any extra
 * query; global pages render only their own children. No shadow or blur is
 * added on scroll so the Cursor Dark hairline geometry stays crisp.
 */
export function Header({ className, fixed, children, ...props }: HeaderProps) {
  const organizationMatch = useMatch({
    from: ORGANIZATION_ROUTE_ID,
    shouldThrow: false,
  })
  const branch = useOptionalBranch()
  const organization = organizationMatch?.context.organization ?? null

  return (
    <header
      className={cn(
        'z-40 h-14 border-b border-border-subtle bg-background',
        fixed && 'header-fixed peer/header sticky top-0 w-[inherit]',
        className
      )}
      {...props}
    >
      <div className='flex h-full items-center gap-3 px-5 sm:gap-4 sm:px-8 [&>*:last-child]:ms-auto'>
        {organization ? (
          <div
            aria-label={t('common:navigation.scope')}
            className='flex min-w-0 items-center gap-2.5 text-sm'
          >
            <span className='truncate font-medium text-foreground'>
              {organization.name}
            </span>
            <span
              aria-hidden='true'
              className='text-muted-foreground/60 select-none'
            >
              /
            </span>
            {branch ? (
              <StatusBadge
                tone={branch.branch.active ? 'info' : 'warning'}
                className='max-w-44 truncate'
              >
                <span className='truncate'>{branch.branch.name}</span>
              </StatusBadge>
            ) : (
              <StatusBadge tone='neutral' dot={false}>
                {t('operations:finance.companyWide')}
              </StatusBadge>
            )}
          </div>
        ) : null}
        {children}
      </div>
    </header>
  )
}
