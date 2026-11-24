import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckIcon } from '@animateicons/react/lucide/check-icon'
import { ChevronsUpDownIcon } from '@animateicons/react/lucide/chevrons-up-down-icon'
import { t } from '@/lib/i18n'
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
import { branchesListQueryOptions, errorMessage, type Branch } from '../api'

const PAGE_SIZE = 20

/** The part of a branch a selector needs; a full `Branch` is assignable. */
export type BranchOption = Pick<Branch, 'uuid' | 'name' | 'active'>

/**
 * Searchable branch combobox over the paginated company branch endpoint. It
 * only lists active branches of the current organization and never selects one
 * automatically; server-side search and paging keep every branch reachable.
 *
 * `null` means "no branch": without `companyLabel` that is the empty selection
 * (nothing is preselected), with `companyLabel` it is the Company option and
 * that label also names the trigger while nothing is chosen.
 *
 * Selection is local state only: it never switches the route branch, the
 * session, or the sidebar. The chosen label stays visible while the search text
 * or page changes.
 */
export function BranchSelect({
  label,
  value,
  onChange,
  disabled = false,
  companyLabel,
}: {
  label: string
  value: BranchOption | null
  onChange: (next: BranchOption | null) => void
  disabled?: boolean
  /** When set, `null` is offered and displayed as this Company option. */
  companyLabel?: string
}) {
  const triggerId = useId()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const options = useQuery({
    ...branchesListQueryOptions({
      page,
      search,
      limit: PAGE_SIZE,
      active: true,
    }),
    enabled: open,
  })
  const branches = options.data?.items ?? []
  const total = options.data?.total ?? 0
  const hasNext = (page + 1) * PAGE_SIZE < total
  const triggerLabel =
    value === null
      ? (companyLabel ?? t('catalog:branches.select'))
      : value.active
        ? value.name
        : `${value.name}${t('catalog:branches.switcher.inactiveSuffix')}`

  return (
    <div className='min-w-0 space-y-2'>
      <Label htmlFor={triggerId}>{label}</Label>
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
            title={value === null ? companyLabel : value.name}
            className='relative w-full min-w-0 justify-start pe-9 ps-3'
          >
            <span
              className={cn(
                'min-w-0 flex-1 truncate text-start',
                value === null && companyLabel === undefined
                  ? 'text-muted-foreground'
                  : undefined
              )}
            >
              {triggerLabel}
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
              aria-label={t('catalog:branches.searchLabel')}
              placeholder={t('catalog:branches.searchPlaceholder')}
              value={search}
              onValueChange={(next) => {
                setSearch(next)
                setPage(0)
              }}
              maxLength={100}
              disabled={disabled}
            />
            <CommandList>
              {companyLabel !== undefined && (
                <CommandGroup>
                  <CommandItem
                    value='__company__'
                    disabled={disabled}
                    onSelect={() => {
                      onChange(null)
                      setOpen(false)
                    }}
                  >
                    <CheckIcon
                      size={16}
                      className={cn(
                        value === null ? 'opacity-100' : 'opacity-0'
                      )}
                    />
                    <span className='min-w-0 flex-1 truncate'>
                      {companyLabel}
                    </span>
                  </CommandItem>
                </CommandGroup>
              )}
              {options.isLoading ? (
                <p role='status' className='p-3 text-sm text-muted-foreground'>
                  {t('catalog:branches.loading')}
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
                    {t('catalog:common.retry')}
                  </Button>
                </div>
              ) : branches.length === 0 ? (
                <p className='p-3 text-sm text-muted-foreground'>
                  {t('catalog:branches.empty')}
                </p>
              ) : (
                <CommandGroup>
                  {branches.map((branch) => (
                    <CommandItem
                      key={branch.uuid}
                      value={branch.uuid}
                      disabled={disabled}
                      onSelect={() => {
                        onChange({
                          uuid: branch.uuid,
                          name: branch.name,
                          active: branch.active,
                        })
                        setOpen(false)
                      }}
                    >
                      <CheckIcon
                        size={16}
                        className={cn(
                          value?.uuid === branch.uuid
                            ? 'opacity-100'
                            : 'opacity-0'
                        )}
                      />
                      <span className='min-w-0 flex-1 truncate'>
                        {branch.name}
                      </span>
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
