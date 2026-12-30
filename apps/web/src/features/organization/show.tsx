import { locale, t } from '@/lib/i18n'
import { imageUrl } from '@/lib/image-url'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  KeyValueGrid,
  KeyValueItem,
  SectionCard,
} from '@/components/layout/page-primitives'
import { organizationLogoPrefix } from './logo-api'
import { useOrganizationSettingsAccess } from './settings-access'
import { OrganizationSettingsPage } from './settings-page'

/**
 * Organization details. The verified slug boundary and the shared settings gate
 * above always supply the organization id, never a route id param.
 */
export function OrganizationDetails() {
  return (
    <OrganizationSettingsPage>
      <DetailsContent />
    </OrganizationSettingsPage>
  )
}

function DetailsContent() {
  const { organization } = useOrganizationSettingsAccess()
  const logo = organization.logo ?? null
  const initials =
    organization.name.trim().slice(0, 2).toLocaleUpperCase(locale) || 'O'
  return (
    <SectionCard title={t('global:organizationDetails.heading')}>
      <div className='flex items-center gap-4'>
        <Avatar className='size-16 border border-border-subtle'>
          <AvatarImage
            src={logo ? imageUrl(logo) : undefined}
            alt={
              logo
                ? t('global:organizationDetails.logoAlt', {
                    name: organization.name,
                  })
                : ''
            }
            className='object-contain'
            crossOrigin={
              logo?.startsWith(organizationLogoPrefix)
                ? 'use-credentials'
                : undefined
            }
          />
          <AvatarFallback className='text-sm font-medium'>
            {initials}
          </AvatarFallback>
        </Avatar>
        <div className='space-y-1'>
          <p className='text-sm font-medium text-foreground'>
            {t('global:organizationDetails.logoLabel')}
          </p>
          <p className='text-sm text-muted-foreground'>
            {logo
              ? t('global:organizationDetails.logoPresent')
              : t('global:organizationDetails.logoMissing')}
          </p>
        </div>
      </div>
      <KeyValueGrid columns={2} className='border-t border-border-subtle pt-5'>
        <KeyValueItem
          label={t('global:organizationDetails.name')}
          value={organization.name}
        />
        <KeyValueItem
          label={t('global:organizationDetails.slug')}
          value={<span className='break-all'>/{organization.slug}</span>}
        />
      </KeyValueGrid>
    </SectionCard>
  )
}
