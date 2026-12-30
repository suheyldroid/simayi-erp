import { useId, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { CheckIcon } from '@animateicons/react/lucide/check-icon'
import { ChevronsUpDownIcon } from '@animateicons/react/lucide/chevrons-up-down-icon'
import { t } from '@/lib/i18n'
import { organizationCacheScope } from '@/lib/tenant'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { errorMessage, personnelApi } from '../api'
import type { PersonnelContact } from '../model'

const PAGE_SIZE = 20

/**
 * Searchable selector over the company-scoped personnel candidate endpoint. It
 * lists only active individual contacts already accessible to this
 * organization and never falls back to the global contact directory.
 */
export function PersonnelContactSelect({
  value,
  onChange,
  disabled = false,
}: {
  value: PersonnelContact | null
  onChange: (next: PersonnelContact) => void
  disabled?: boolean
}) {
  const triggerId = useId()
  const scope = organizationCacheScope()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const options = useQuery({
    queryKey: ['personnel', scope, 'contacts', page, PAGE_SIZE, search],
    queryFn: () => personnelApi.contacts({ page, search, pageSize: PAGE_SIZE }),
    enabled: open,
    placeholderData: keepPreviousData,
  })
  const contacts = options.data?.items ?? []
  const total = options.data?.total ?? 0
  const hasNext = (page + 1) * PAGE_SIZE < total

  return (
    <div className='min-w-0 space-y-2'>
      <Label htmlFor={triggerId}>
        {t('operations:personnel.form.contact')}
      </Label>
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (disabled) return
          if (next) setPage(0)
          setOpen(next)
        }}
      >
        <PopoverTrigger asChild>
          <Button
            id={triggerId}
            type='button'
            variant='outline'
            role='combobox'
            disabled={disabled}
            title={value?.displayName}
            className='relative w-full min-w-0 justify-start pe-9 ps-3'
          >
            <span
              className={cn(
                'min-w-0 flex-1 truncate text-start',
                value === null && 'text-muted-foreground'
              )}
            >
              {value?.displayName ??
                t('operations:personnel.form.selectContact')}
            </span>
            <span
              aria-hidden='true'
              className='pointer-events-none absolute top-1/2 end-3 flex size-4 -translate-y-1/2 items-center justify-center opacity-50'
            >
              <ChevronsUpDownIcon size={16} />
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align='start'
          className='w-(--radix-popover-trigger-width) p-0'
        >
          <Command shouldFilter={false} loop>
            <CommandInput
              aria-label={t('operations:personnel.form.contactSearchLabel')}
              placeholder={t(
                'operations:personnel.form.contactSearchPlaceholder'
              )}
              value={search}
              onValueChange={(next) => {
                setSearch(next)
                setPage(0)
              }}
              maxLength={100}
              disabled={disabled}
            />
            <CommandList>
              {options.isLoading ? (
                <p role='status' className='p-3 text-sm text-muted-foreground'>
                  {t('operations:personnel.form.contactLoading')}
                </p>
              ) : options.isError ? (
                <div
                  role='alert'
                  className='space-y-2 p-3 text-sm text-destructive'
                >
                  <p>{errorMessage(options.error)}</p>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    disabled={disabled}
                    onClick={() => void options.refetch()}
                  >
                    {t('operations:common.retry')}
                  </Button>
                </div>
              ) : contacts.length === 0 ? (
                <p className='p-3 text-sm text-muted-foreground'>
                  {t('operations:personnel.form.contactEmpty')}
                </p>
              ) : (
                <CommandGroup>
                  {contacts.map((contact) => (
                    <CommandItem
                      key={contact.uuid}
                      value={contact.uuid}
                      disabled={disabled}
                      onSelect={() => {
                        onChange(contact)
                        setOpen(false)
                      }}
                    >
                      <CheckIcon
                        size={16}
                        className={cn(
                          value?.uuid === contact.uuid
                            ? 'opacity-100'
                            : 'opacity-0'
                        )}
                      />
                      <span className='min-w-0 flex-1 truncate'>
                        {contact.displayName}
                      </span>
                      {(contact.phone || contact.email) && (
                        <span className='min-w-0 truncate text-xs text-muted-foreground'>
                          {contact.phone || contact.email}
                        </span>
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </CommandList>
            <div className='flex items-center justify-between gap-2 border-t border-border px-2 py-2'>
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={page === 0 || options.isFetching || disabled}
                onClick={() => setPage((current) => Math.max(0, current - 1))}
              >
                {t('catalog:common.previous')}
              </Button>
              {total > 0 && (
                <span className='text-xs text-muted-foreground'>
                  {t('catalog:common.range', {
                    from: page * PAGE_SIZE + 1,
                    to: Math.min((page + 1) * PAGE_SIZE, total),
                    total,
                  })}
                </span>
              )}
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={!hasNext || options.isFetching || disabled}
                onClick={() => setPage((current) => current + 1)}
              >
                {t('catalog:common.next')}
              </Button>
            </div>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  )
}
