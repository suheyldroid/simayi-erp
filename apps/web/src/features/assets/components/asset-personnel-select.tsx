import { useId, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { CheckIcon } from '@animateicons/react/lucide/check-icon'
import { ChevronsUpDownIcon } from '@animateicons/react/lucide/chevrons-up-down-icon'
import { branchCacheScope } from '@/lib/branch-scope'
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
import { errorMessage, personnelApi } from '@/features/personnel/api'

const PAGE_SIZE = 20

export type AssetPersonnelOption = {
  uuid: string
  name: string
  active: boolean
}

/**
 * Combobox over the real branch personnel list, restricted server-side to
 * active assignments. Selection never changes the branch route; the issue
 * request carries the target branch explicitly.
 */
export function AssetPersonnelSelect({
  branchUuid,
  value,
  onChange,
  disabled = false,
}: {
  branchUuid: string | null
  value: AssetPersonnelOption | null
  onChange: (next: AssetPersonnelOption | null) => void
  disabled?: boolean
}) {
  const triggerId = useId()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const scope = branchCacheScope(branchUuid)
  const personnel = useQuery({
    queryKey: [
      'personnel',
      scope,
      branchUuid,
      'list',
      page,
      PAGE_SIZE,
      search,
      'active',
    ],
    queryFn: () =>
      personnelApi.list({
        branchUuid,
        page,
        search,
        pageSize: PAGE_SIZE,
        active: true,
      }),
    enabled: open && branchUuid !== null,
    placeholderData: keepPreviousData,
  })
  const rows = (personnel.data?.items ?? []).filter((row) => row.active)
  const total = personnel.data?.total ?? 0
  const hasNext = (page + 1) * PAGE_SIZE < total
  const isDisabled = disabled || branchUuid === null

  return (
    <div className='min-w-0 space-y-2'>
      <Label htmlFor={triggerId}>
        {t('operations:assets.issue.personnel')}
      </Label>
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (isDisabled) return
          if (next) {
            setSearch('')
            setPage(0)
          }
          setOpen(next)
        }}
      >
        <PopoverTrigger asChild>
          <Button
            id={triggerId}
            type='button'
            variant='outline'
            role='combobox'
            disabled={isDisabled}
            title={value?.name}
            className='relative w-full min-w-0 justify-start ps-3 pe-9'
          >
            <span
              className={cn(
                'min-w-0 flex-1 truncate text-start',
                value === null && 'text-muted-foreground'
              )}
            >
              {value?.name ?? t('operations:assets.issue.personnelPlaceholder')}
            </span>
            <span
              aria-hidden='true'
              className='pointer-events-none absolute end-3 top-1/2 flex size-4 -translate-y-1/2 items-center justify-center opacity-50'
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
              aria-label={t('operations:assets.issue.personnelSearchLabel')}
              placeholder={t(
                'operations:assets.issue.personnelSearchPlaceholder'
              )}
              value={search}
              onValueChange={(next) => {
                setSearch(next)
                setPage(0)
              }}
              maxLength={100}
              disabled={isDisabled}
            />
            <CommandList>
              {personnel.isPending ? (
                <p role='status' className='p-3 text-sm text-muted-foreground'>
                  {t('operations:assets.issue.personnelLoading')}
                </p>
              ) : personnel.isError ? (
                <div
                  role='alert'
                  className='space-y-2 p-3 text-sm text-destructive'
                >
                  <p>{errorMessage(personnel.error)}</p>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    disabled={isDisabled}
                    onClick={() => void personnel.refetch()}
                  >
                    {t('operations:common.retry')}
                  </Button>
                </div>
              ) : rows.length === 0 ? (
                <p className='p-3 text-sm text-muted-foreground'>
                  {t('operations:assets.issue.personnelEmpty')}
                </p>
              ) : (
                <CommandGroup>
                  {rows.map((row) => {
                    const name = row.contact.displayName
                    return (
                      <CommandItem
                        key={row.uuid}
                        value={row.uuid}
                        disabled={isDisabled}
                        onSelect={() => {
                          onChange({
                            uuid: row.uuid,
                            name,
                            active: row.active,
                          })
                          setOpen(false)
                        }}
                      >
                        <CheckIcon
                          size={16}
                          className={cn(
                            value?.uuid === row.uuid
                              ? 'opacity-100'
                              : 'opacity-0'
                          )}
                        />
                        <span className='min-w-0 flex-1 truncate'>{name}</span>
                        {row.contact.phone ? (
                          <span className='text-xs text-muted-foreground'>
                            {row.contact.phone}
                          </span>
                        ) : null}
                      </CommandItem>
                    )
                  })}
                </CommandGroup>
              )}
            </CommandList>
            <div className='flex items-center justify-between gap-2 border-t border-border px-2 py-2'>
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={page === 0 || personnel.isFetching || isDisabled}
                onClick={() => setPage((current) => Math.max(0, current - 1))}
              >
                {t('operations:assets.select.previous')}
              </Button>
              {total > 0 && (
                <span className='text-xs text-muted-foreground'>
                  {t('operations:assets.select.range', {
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
                disabled={!hasNext || personnel.isFetching || isDisabled}
                onClick={() => setPage((current) => current + 1)}
              >
                {t('operations:assets.select.next')}
              </Button>
            </div>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  )
}
