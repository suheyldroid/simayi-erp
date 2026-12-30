import { useMemo } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { t } from '@/lib/i18n'
import { imageUrl } from '@/lib/image-url'
import { organizationLocation } from '@/lib/organization-navigation'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  SortableDataTable,
  type SortableColumn,
  type SortableTablePagination,
  type SortableTableSearch,
} from '@/components/data-table/sortable-data-table'
import { organizationLogoPrefix } from './logo-api'
import { organizationInitials, type OrganizationRecord } from './model'

function organizationName(organization: OrganizationRecord) {
  return (
    organization.name ||
    organization.slug ||
    organization.id ||
    t('global:organizations.unnamed')
  )
}

export function MembershipOrganizationsTable({
  organizations,
  activeOrganizationId,
  caption,
  emptyMessage,
  search,
  pagination,
}: {
  organizations: OrganizationRecord[]
  activeOrganizationId: string | null
  caption: string
  emptyMessage: string
  search?: SortableTableSearch
  pagination?: SortableTablePagination
}) {
  const columns = useMemo<SortableColumn<OrganizationRecord>[]>(
    () => [
      {
        id: 'logo',
        header: t('global:organizations.columns.logo'),
        enableSorting: false,
        meta: { label: t('global:organizations.columns.logo'), width: 56 },
        cell: ({ row }) => {
          const organization = row.original
          return (
            <Avatar className='size-8 border border-border-subtle'>
              {organization.logo ? (
                <AvatarImage
                  key={organization.logo}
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
              <AvatarFallback className='text-xs'>
                {organizationInitials(organization)}
              </AvatarFallback>
            </Avatar>
          )
        },
      },
      {
        id: 'name',
        header: t('global:organizations.columns.name'),
        accessorFn: (organization) => organizationName(organization),
        cell: ({ row }) => (
          <span className='font-medium text-foreground'>
            {organizationName(row.original)}
          </span>
        ),
      },
      {
        id: 'slug',
        header: t('global:organizations.columns.slug'),
        accessorFn: (organization) => organization.slug,
        cell: ({ getValue }) => (
          <span className='text-muted-foreground'>
            /{String(getValue() ?? '')}
          </span>
        ),
      },
      {
        id: 'status',
        header: t('global:organizations.columns.status'),
        accessorFn: (organization) =>
          organization.id === activeOrganizationId
            ? t('global:organizations.statusActive')
            : t('global:organizations.statusMember'),
        cell: ({ row }) => {
          const active = row.original.id === activeOrganizationId
          return (
            <StatusBadge tone={active ? 'info' : 'neutral'}>
              {active
                ? t('global:organizations.statusActive')
                : t('global:organizations.statusMember')}
            </StatusBadge>
          )
        },
      },
      {
        id: 'actions',
        header: t('global:organizations.columns.actions'),
        enableSorting: false,
        meta: { label: t('global:organizations.columns.actions'), width: 72 },
        cell: ({ row }) => {
          const organization = row.original
          const name = organizationName(organization)
          if (!organization.slug) return null
          return (
            <Button asChild size='icon' variant='ghost'>
              <Link
                {...organizationLocation(organization.slug, null, '')}
                aria-label={t('global:organizations.detailsLabel', { name })}
                title={t('global:organizations.details')}
              >
                <ArrowRightIcon size={16} aria-hidden='true' />
              </Link>
            </Button>
          )
        },
      },
    ],
    [activeOrganizationId]
  )

  return (
    <SortableDataTable
      data={organizations}
      columns={columns}
      getRowId={(organization) => organization.id}
      caption={caption}
      emptyMessage={emptyMessage}
      search={search}
      pagination={pagination}
    />
  )
}
