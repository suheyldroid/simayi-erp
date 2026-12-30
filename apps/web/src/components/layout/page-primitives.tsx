import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Spacious page title bar used across index, detail and overview pages.
 * Keeps location (optional back link), title + status badge, calm description
 * and primary/secondary actions in one predictable layout.
 */
export function PageHeader({
  as = 'h1',
  back,
  title,
  badge,
  description,
  actions,
  className,
}: {
  as?: 'h1' | 'h2'
  back?: ReactNode
  title: ReactNode
  badge?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  const Heading = as
  return (
    <div
      data-slot='page-header'
      className={cn(
        'flex flex-col gap-4 border-b border-border-subtle pb-6 sm:flex-row sm:items-end sm:justify-between',
        className
      )}
    >
      <div className='min-w-0 space-y-2'>
        {back ? <div className='text-sm'>{back}</div> : null}
        <div className='flex flex-wrap items-center gap-3'>
          <Heading
            className={cn(
              'font-semibold tracking-tight text-foreground',
              as === 'h1' ? 'text-2xl' : 'text-xl'
            )}
          >
            {title}
          </Heading>
          {badge}
        </div>
        {description ? (
          <p className='max-w-3xl text-sm leading-relaxed text-muted-foreground'>
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className='flex shrink-0 flex-wrap items-center gap-2'>
          {actions}
        </div>
      ) : null}
    </div>
  )
}

/**
 * Calm, spacious surface card for detail sections, summaries and sub-tables.
 */
export function SectionCard({
  title,
  description,
  actions,
  className,
  children,
}: {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section
      data-slot='section-card'
      className={cn(
        'space-y-5 border border-border-subtle bg-card p-6',
        className
      )}
    >
      {title || description || actions ? (
        <div className='flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between'>
          <div className='min-w-0 space-y-1'>
            {title ? (
              <h2 className='text-base font-semibold tracking-tight text-foreground'>
                {title}
              </h2>
            ) : null}
            {description ? (
              <p className='max-w-2xl text-sm leading-relaxed text-muted-foreground'>
                {description}
              </p>
            ) : null}
          </div>
          {actions ? (
            <div className='flex shrink-0 flex-wrap items-center gap-2'>
              {actions}
            </div>
          ) : null}
        </div>
      ) : null}
      {children}
    </section>
  )
}

/**
 * Responsive horizontal strip of spacious KPI/summary tiles.
 */
export function MetricStrip({
  columns = 4,
  className,
  children,
}: {
  columns?: 2 | 3 | 4
  className?: string
  children: ReactNode
}) {
  return (
    <div
      data-slot='metric-strip'
      className={cn(
        'grid gap-4',
        columns === 2 && 'sm:grid-cols-2',
        columns === 3 && 'sm:grid-cols-2 lg:grid-cols-3',
        columns === 4 && 'sm:grid-cols-2 xl:grid-cols-4',
        className
      )}
    >
      {children}
    </div>
  )
}

export function MetricTile({
  label,
  value,
  hint,
  emphasis = false,
  className,
}: {
  label: ReactNode
  value: ReactNode
  hint?: ReactNode
  emphasis?: boolean
  className?: string
}) {
  return (
    <div
      data-slot='metric-tile'
      className={cn(
        'flex flex-col justify-between gap-2 border border-border-subtle bg-card p-5',
        emphasis && 'border-primary/40',
        className
      )}
    >
      <span className='text-xs font-medium text-muted-foreground'>{label}</span>
      <span className='text-2xl font-semibold tracking-tight text-foreground tabular-nums'>
        {value}
      </span>
      {hint ? (
        <span className='text-xs text-muted-foreground'>{hint}</span>
      ) : null}
    </div>
  )
}

/**
 * Spacious key-value metadata grid for resource and document detail views.
 */
export function KeyValueGrid({
  columns = 2,
  className,
  children,
}: {
  columns?: 1 | 2 | 3
  className?: string
  children: ReactNode
}) {
  return (
    <dl
      data-slot='key-value-grid'
      className={cn(
        'grid gap-x-8 gap-y-5',
        columns === 1 && 'grid-cols-1',
        columns === 2 && 'sm:grid-cols-2',
        columns === 3 && 'sm:grid-cols-2 lg:grid-cols-3',
        className
      )}
    >
      {children}
    </dl>
  )
}

export function KeyValueItem({
  label,
  value,
  numeric = false,
  spanFull = false,
  className,
}: {
  label: ReactNode
  value: ReactNode
  numeric?: boolean
  spanFull?: boolean
  className?: string
}) {
  return (
    <div
      className={cn(
        'min-w-0 space-y-1',
        spanFull && 'sm:col-span-2 lg:col-span-full',
        className
      )}
    >
      <dt className='text-xs font-medium text-muted-foreground'>{label}</dt>
      <dd
        className={cn(
          'text-sm leading-relaxed text-foreground',
          numeric && 'tabular-nums'
        )}
      >
        {value}
      </dd>
    </div>
  )
}

/**
 * Inline alert box with optional retry button for failed queries.
 */
export function PageErrorState({
  message,
  retryLabel,
  onRetry,
  className,
}: {
  message: ReactNode
  retryLabel?: string
  onRetry?: () => void
  className?: string
}) {
  return (
    <div
      role='alert'
      className={cn(
        'flex flex-col gap-3 border border-destructive/40 bg-destructive/10 p-5 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between',
        className
      )}
    >
      <span>{message}</span>
      {onRetry && retryLabel ? (
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={onRetry}
          className='w-fit shrink-0'
        >
          {retryLabel}
        </Button>
      ) : null}
    </div>
  )
}

/**
 * Composed empty state with a short title, explanation and optional CTA.
 */
export function PageEmptyState({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      data-slot='empty-state'
      className={cn(
        'flex flex-col items-start gap-2 border border-border-subtle bg-card p-8 text-start',
        className
      )}
    >
      <p className='text-sm font-medium text-foreground'>{title}</p>
      {description ? (
        <p className='max-w-xl text-sm leading-relaxed text-muted-foreground'>
          {description}
        </p>
      ) : null}
      {action ? <div className='pt-2'>{action}</div> : null}
    </div>
  )
}

/**
 * Calm structural skeleton for detail pages while loading.
 */
export function DetailLoadingSkeleton({
  label,
  className,
}: {
  label: string
  className?: string
}) {
  return (
    <div
      role='status'
      aria-label={label}
      className={cn('space-y-6', className)}
    >
      <span className='sr-only'>{label}</span>
      <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-4'>
        <Skeleton className='h-24 w-full' />
        <Skeleton className='h-24 w-full' />
        <Skeleton className='h-24 w-full' />
        <Skeleton className='h-24 w-full' />
      </div>
      <div className='space-y-4 border border-border-subtle bg-card p-6'>
        <Skeleton className='h-5 w-44' />
        <div className='grid gap-5 sm:grid-cols-2'>
          <Skeleton className='h-12 w-full' />
          <Skeleton className='h-12 w-full' />
          <Skeleton className='h-12 w-full' />
          <Skeleton className='h-12 w-full' />
        </div>
      </div>
    </div>
  )
}
