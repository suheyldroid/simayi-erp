import { TelescopeIcon } from '@animateicons/react/lucide/telescope-icon'
import { t } from '@/lib/i18n'

export function ComingSoon() {
  return (
    <div className='h-svh'>
      <div className='m-auto flex h-full w-full flex-col items-center justify-center gap-2'>
        <TelescopeIcon size={72} />
        <h1 className='text-4xl leading-tight font-bold'>
          {t('common:comingSoon.title')}
        </h1>
        <p className='text-center text-muted-foreground'>
          {t('common:comingSoon.line1')} <br />
          {t('common:comingSoon.line2')}
        </p>
      </div>
    </div>
  )
}
