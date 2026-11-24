import { useState } from 'react'
import { UploadIcon } from '@animateicons/react/lucide/upload-icon'
import { t } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { ImportSheet } from './index'

/**
 * One entry point into the shared import sheet. Item and recipe lists, the
 * settings navigation and the workspace overview all mount this component, so
 * every entry point runs the exact same flow.
 */
export function ImportButton({
  variant = 'outline',
  size = 'default',
  className,
  withIcon = false,
}: {
  variant?: 'outline' | 'ghost'
  size?: 'default' | 'sm'
  className?: string
  withIcon?: boolean
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        type='button'
        variant={variant}
        size={size}
        className={className}
        onClick={() => setOpen(true)}
      >
        {withIcon ? (
          <UploadIcon aria-hidden='true' size={16} className='shrink-0' />
        ) : null}
        {t('common:navigation.imports')}
      </Button>
      {open ? (
        <ImportSheet
          open
          onOpenChange={(next) => {
            if (!next) setOpen(false)
          }}
        />
      ) : null}
    </>
  )
}
