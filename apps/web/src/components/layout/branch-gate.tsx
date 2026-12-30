import type { ReactNode } from 'react'
import { useOptionalBranch } from '@/lib/branch-boundary'
import { t } from '@/lib/i18n'

/**
 * Renders its children only when a verified branch is selected. In Company
 * context it renders the branch-required notice instead, so branch-only pages
 * never mount branch data or branch-required hooks without a branch.
 */
export function BranchRequired({
  children,
  description,
}: {
  children?: ReactNode
  description?: string
}) {
  const branch = useOptionalBranch()
  if (branch) return <>{children}</>
  return (
    <section className='space-y-2 border border-border-subtle bg-card p-6'>
      <h3 className='text-sm font-semibold text-foreground'>
        {t('common:states.selectBranch')}
      </h3>
      <p className='max-w-xl text-sm leading-relaxed text-muted-foreground'>
        {description ?? t('common:states.selectBranchDescription')}
      </p>
    </section>
  )
}

/**
 * Marks an inactive selected branch: history stays readable, writes are
 * blocked. Renders nothing for active branches or Company context.
 */
export function BranchInactiveNotice({ branchName }: { branchName?: string }) {
  const branch = useOptionalBranch()
  if (!branch || branch.branch.active) return null
  return (
    <p
      role='status'
      className='flex items-center gap-2.5 border border-status-warning/40 bg-status-warning/10 px-4 py-3 text-sm text-status-warning'
    >
      <span
        aria-hidden='true'
        className='size-1.5 shrink-0 rounded-full bg-status-warning'
      />
      <span>
        {t('common:states.branchInactive', {
          name: branchName ?? branch.branch.name,
        })}
      </span>
    </p>
  )
}
