import * as React from 'react'
import * as CheckboxPrimitive from '@radix-ui/react-checkbox'
import { CheckIcon } from '@animateicons/react/lucide/check-icon'
import { MinusIcon } from '@animateicons/react/lucide/minus-icon'
import { cn } from '@/lib/utils'

function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot='checkbox'
      className={cn(
        'peer inline-flex size-4.5 shrink-0 items-center justify-center rounded-none border border-input bg-background shadow-none transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 enabled:hover:border-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-[state=checked]:border-primary data-[state=checked]:bg-primary/15 data-[state=checked]:text-primary data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary/15 data-[state=indeterminate]:text-primary dark:aria-invalid:ring-destructive/40',
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot='checkbox-indicator'
        className='group/checkbox grid size-full place-items-center text-current transition-none'
      >
        <span
          aria-hidden='true'
          className='col-start-1 row-start-1 grid size-3.5 place-items-center group-data-[state=indeterminate]/checkbox:invisible'
        >
          <CheckIcon size={14} />
        </span>
        <span
          aria-hidden='true'
          className='col-start-1 row-start-1 grid size-3.5 place-items-center group-data-[state=checked]/checkbox:invisible'
        >
          <MinusIcon size={14} />
        </span>
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
