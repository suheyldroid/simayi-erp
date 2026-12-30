import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const statusBadgeVariants = cva(
  'inline-flex items-center gap-1.5 border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
  {
    variants: {
      tone: {
        neutral: 'border-border-subtle bg-secondary/60 text-muted-foreground',
        positive:
          'border-status-positive/35 bg-status-positive/10 text-status-positive',
        warning:
          'border-status-warning/35 bg-status-warning/10 text-status-warning',
        info: 'border-status-info/35 bg-status-info/10 text-status-info',
        destructive: 'border-destructive/40 bg-destructive/10 text-destructive',
      },
    },
    defaultVariants: {
      tone: 'neutral',
    },
  }
)

const dotVariants = cva('size-1.5 shrink-0 rounded-full', {
  variants: {
    tone: {
      neutral: 'bg-muted-foreground',
      positive: 'bg-status-positive',
      warning: 'bg-status-warning',
      info: 'bg-status-info',
      destructive: 'bg-destructive',
    },
  },
  defaultVariants: {
    tone: 'neutral',
  },
})

export type StatusTone = NonNullable<
  VariantProps<typeof statusBadgeVariants>['tone']
>

export function StatusBadge({
  tone = 'neutral',
  dot = true,
  className,
  children,
  ...props
}: React.ComponentProps<'span'> &
  VariantProps<typeof statusBadgeVariants> & {
    dot?: boolean
  }) {
  return (
    <span
      data-slot='status-badge'
      className={cn(statusBadgeVariants({ tone }), className)}
      {...props}
    >
      {dot ? (
        <span aria-hidden='true' className={dotVariants({ tone })} />
      ) : null}
      {children}
    </span>
  )
}
