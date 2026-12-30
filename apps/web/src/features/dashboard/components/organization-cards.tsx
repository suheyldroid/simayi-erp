import { Link } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { t } from '@/lib/i18n'
import { imageUrl } from '@/lib/image-url'
import { organizationLocation } from '@/lib/organization-navigation'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  PageEmptyState,
  PageErrorState,
} from '@/components/layout/page-primitives'
import { organizationLogoPrefix } from '@/features/organization/logo-api'
import { useOrganizationMemberships } from '@/features/organization/membership-query'
import {
  organizationInitials,
  type OrganizationRecord,
} from '@/features/organization/model'
import { CreateOrganizationSheet } from '@/features/organization/organization-forms'
import { errorMessage } from '../api'

/**
 * Pure navigation card. The card itself only navigates to the organization
 * boundary where activation is handled; no tenant mutation runs here.
 */
function OrganizationCard({
  organization,
}: {
  organization: OrganizationRecord
}) {
  const name = organization.name || organization.slug
  return (
    <li>
      <Link
        {...organizationLocation(organization.slug, null, '')}
        aria-label={t('dashboard:organizations.openAria', { name })}
        className='group flex h-full items-center gap-3.5 border border-border-subtle bg-card p-5 text-card-foreground transition-colors outline-none hover:border-border hover:bg-accent/30 focus-visible:ring-2 focus-visible:ring-ring/50'
      >
        <Avatar className='size-10 shrink-0 border border-border-subtle'>
          {organization.logo ? (
            <AvatarImage
              src={imageUrl(organization.logo)}
              alt=''
              className='object-contain'
              crossOrigin={
                organization.logo.startsWith(organizationLogoPrefix)
                  ? 'use-credentials'
                  : undefined
              }
            />
          ) : null}
          <AvatarFallback className='text-xs font-medium'>
            {organizationInitials(organization)}
          </AvatarFallback>
        </Avatar>
        <span className='flex min-w-0 flex-1 flex-col gap-0.5 text-start'>
          <span className='font-medium break-words text-foreground'>
            {name}
          </span>
          <span className='text-xs break-all text-muted-foreground'>
            /{organization.slug}
          </span>
        </span>
        <ArrowRightIcon
          size={16}
          aria-hidden='true'
          className='shrink-0 text-muted-foreground transition-colors group-hover:text-foreground'
        />
      </Link>
    </li>
  )
}

/**
 * Native membership list for the personal dashboard. Shares the global
 * membership query with the directory and the switcher.
 */
export function OrganizationCards() {
  const organizations = useOrganizationMemberships()

  return (
    <section aria-labelledby='organizations-heading' className='space-y-5'>
      <div className='flex flex-wrap items-end justify-between gap-3'>
        <div className='space-y-1'>
          <h2
            id='organizations-heading'
            className='text-lg font-semibold tracking-tight text-foreground'
          >
            {t('dashboard:organizations.heading')}
          </h2>
          <p className='text-sm leading-relaxed text-muted-foreground'>
            {t('dashboard:organizations.description')}
          </p>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <Button variant='outline' asChild>
            <Link to='/organization'>
              {t('dashboard:organizations.directory')}
            </Link>
          </Button>
          <CreateOrganizationSheet />
        </div>
      </div>
      {organizations.isPending ? (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('dashboard:organizations.loading')}
        </p>
      ) : null}
      {organizations.isError ? (
        <PageErrorState
          message={`${t('dashboard:organizations.error')} ${errorMessage(organizations.error)}`}
          retryLabel={t('dashboard:common.retry')}
          onRetry={() => void organizations.refetch()}
        />
      ) : null}
      {organizations.isSuccess ? (
        organizations.data.length === 0 ? (
          <PageEmptyState title={t('dashboard:organizations.empty')} />
        ) : (
          <ul className='grid gap-4 sm:grid-cols-2 xl:grid-cols-3'>
            {organizations.data.map((organization) => (
              <OrganizationCard
                key={organization.id}
                organization={organization}
              />
            ))}
          </ul>
        )
      ) : null}
    </section>
  )
}
