import { useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { Building2Icon } from '@animateicons/react/lucide/building-2-icon'
import { GitBranchIcon } from '@animateicons/react/lucide/git-branch-icon'
import { LoaderCircleIcon } from '@animateicons/react/lucide/loader-circle-icon'
import { TriangleAlertIcon } from '@animateicons/react/lucide/triangle-alert-icon'
import { useSidebar } from '@/stores/sidebar-store'
import { useOptionalBranch } from '@/lib/branch-boundary'
import { t } from '@/lib/i18n'
import {
  organizationLocation,
  organizationSectionTarget,
  useOrganizationScope,
} from '@/lib/organization-navigation'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { branchesListQueryOptions } from './api'

const COMPANY_VALUE = '__company__'

type BranchSwitcherProps = {
  id?: string
  /**
   * Let the control follow the surrounding sidebar: on the desktop icon rail it
   * becomes a centered icon-only trigger.
   */
  compact?: boolean
}

/**
 * Branch selection. It navigates between the two path scopes:
 * `/o/<slug>` is the company scope (all organization records) and
 * `/o/<slug>/b/<uuid>` is one verified branch. The company option is not an
 * organization selector: it returns to the company path of the same
 * organization.
 *
 * The destination keeps the current section (`organizationSectionTarget`), so a
 * branch switch never carries a record UUID of the previous branch: a detail
 * page moves to its list. Selection never touches the native session,
 * `activeTeamId` or the active organization.
 *
 * There is no visible label: the control names itself through its accessible
 * label and title, which also carry the current selection while only the icon is
 * rendered.
 *
 * Mounted in the workspace sidebar header (compact); only rendered inside the
 * verified organization boundary.
 */
export function BranchSwitcher({
  id = 'active-branch',
  compact = false,
}: BranchSwitcherProps) {
  const navigate = useNavigate()
  const pathname = useLocation({ select: (location) => location.pathname })
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const branch = useOptionalBranch()
  // The mobile drawer never uses the icon rail, even when the desktop sidebar
  // was collapsed before the viewport narrowed.
  const iconOnly = useSidebar(
    (state) => compact && !state.isMobile && state.state === 'collapsed'
  )
  const branches = useQuery(branchesListQueryOptions({ limit: 100 }))
  const items = branches.data?.items ?? []
  // The directory may be paged; keep the verified current branch selectable
  // even when it falls outside the first page.
  const options =
    branch && !items.some((item) => item.uuid === branch.branchUuid)
      ? [branch.branch, ...items]
      : items
  const selectedLabel = branchUuid
    ? (options.find((option) => option.uuid === branchUuid)?.name ?? branchUuid)
    : t('catalog:branches.switcher.company')

  function select(value: string) {
    const nextBranchUuid = value === COMPANY_VALUE ? null : value
    const target = organizationSectionTarget(pathname, organizationSlug)
    void navigate(
      organizationLocation(organizationSlug, nextBranchUuid, target)
    )
  }

  return (
    <div
      className={cn(
        'space-y-1',
        iconOnly ? 'flex flex-col items-center' : 'px-2'
      )}
    >
      {branches.isPending ? (
        <p role='status' className='text-xs text-muted-foreground'>
          {iconOnly ? (
            <>
              <span className='sr-only'>
                {t('catalog:branches.switcher.loading')}
              </span>
              <span className='flex size-8 items-center justify-center'>
                <LoaderCircleIcon
                  aria-hidden='true'
                  size={16}
                  className='animate-spin'
                />
              </span>
            </>
          ) : (
            t('catalog:branches.switcher.loading')
          )}
        </p>
      ) : null}
      {branches.isError ? (
        <p role='alert' className='text-sm'>
          {iconOnly ? (
            <Button
              type='button'
              variant='ghost'
              size='icon'
              className='size-8'
              title={t('catalog:branches.switcher.error')}
              aria-label={`${t('catalog:branches.switcher.error')} ${t(
                'catalog:common.retry'
              )}`}
              onClick={() => void branches.refetch()}
            >
              <TriangleAlertIcon aria-hidden='true' size={16} />
            </Button>
          ) : (
            <>
              {t('catalog:branches.switcher.error')}{' '}
              <Button
                type='button'
                variant='link'
                onClick={() => void branches.refetch()}
              >
                {t('catalog:common.retry')}
              </Button>
            </>
          )}
        </p>
      ) : null}
      {branches.isSuccess ? (
        <Select value={branchUuid ?? COMPANY_VALUE} onValueChange={select}>
          <SelectTrigger
            id={id}
            title={selectedLabel}
            aria-label={`${t('catalog:branches.switcher.label')}: ${selectedLabel}`}
            className={cn(
              'w-full min-w-0 *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:max-w-full *:data-[slot=select-value]:overflow-hidden',
              // The 3rem rail leaves ~2rem for the trigger: show the scope icon
              // only and drop the chevron, which the shared trigger appends.
              iconOnly &&
                'size-8! justify-center gap-0 p-0! [&>div]:hidden'
            )}
          >
            {iconOnly ? (
              <span className='flex items-center justify-center'>
                {branchUuid ? (
                  <GitBranchIcon aria-hidden='true' size={16} />
                ) : (
                  <Building2Icon aria-hidden='true' size={16} />
                )}
              </span>
            ) : (
              <SelectValue
                placeholder={t('catalog:branches.switcher.company')}
              />
            )}
          </SelectTrigger>
          <SelectContent className='max-w-[calc(100vw-1rem)] [&>div]:max-w-full'>
            <SelectItem
              value={COMPANY_VALUE}
              className='[&>span:last-child]:min-w-0 [&>span:last-child]:flex-1'
            >
              <span className='block w-full max-w-full min-w-0 truncate'>
                {t('catalog:branches.switcher.company')}
              </span>
            </SelectItem>
            {options.map((option) => (
              <SelectItem
                key={option.uuid}
                value={option.uuid}
                className='[&>span:last-child]:min-w-0 [&>span:last-child]:flex-1'
              >
                <span className='block w-full max-w-full min-w-0 truncate'>
                  {option.name}
                  {option.active
                    ? ''
                    : t('catalog:branches.switcher.inactiveSuffix')}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
    </div>
  )
}
