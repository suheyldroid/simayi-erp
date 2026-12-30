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
import { assetApi, assetKeys, errorMessage } from '../api'
import { stockValuesText } from '../format'
import type { AssetField, AssetStock } from '../model'

const PAGE_SIZE = 20

/**
 * Selector over available stock rows of one branch. The endpoint is paginated
 * and has no search parameter, so the selector pages through the branch stock
 * and keeps only rows with availability; the server still validates the exact
 * stock UUID when issuing.
 */
export function AssetStockSelect({
  assetUuid,
  fields,
  branchUuid,
  value,
  onChange,
  disabled = false,
}: {
  assetUuid: string
  fields: AssetField[]
  branchUuid: string | null
  value: AssetStock | null
  onChange: (next: AssetStock | null) => void
  disabled?: boolean
}) {
  const triggerId = useId()
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(0)
  const scope = branchCacheScope(branchUuid)
  const stock = useQuery({
    queryKey: assetKeys.stock(scope, branchUuid, assetUuid, page, PAGE_SIZE),
    queryFn: () =>
      assetApi.stock(assetUuid, { branchUuid, page, pageSize: PAGE_SIZE }),
    enabled: open && branchUuid !== null,
    placeholderData: keepPreviousData,
  })
  const rows = (stock.data?.items ?? []).filter((row) => row.available > 0)
  const total = stock.data?.total ?? 0
  const hasNext = (page + 1) * PAGE_SIZE < total
  const isDisabled = disabled || branchUuid === null

  const triggerLabel =
    value === null
      ? t('operations:assets.issue.stockPlaceholder')
      : `${stockValuesText(value.values, fields)} · ${t(
          'operations:assets.stock.availableInline',
          { count: value.available }
        )}`

  return (
    <div className='min-w-0 space-y-2'>
      <Label htmlFor={triggerId}>{t('operations:assets.issue.stock')}</Label>
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (isDisabled) return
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
            disabled={isDisabled}
            className='relative w-full min-w-0 justify-start ps-3 pe-9'
          >
            <span
              className={cn(
                'min-w-0 flex-1 truncate text-start',
                value === null && 'text-muted-foreground'
              )}
            >
              {triggerLabel}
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
          <Command loop>
            <CommandInput
              aria-label={t('operations:assets.issue.stockSearchLabel')}
              placeholder={t('operations:assets.issue.stockSearchPlaceholder')}
              maxLength={100}
              disabled={isDisabled}
            />
            <CommandList>
              {stock.isPending ? (
                <p role='status' className='p-3 text-sm text-muted-foreground'>
                  {t('operations:assets.issue.stockLoading')}
                </p>
              ) : stock.isError ? (
                <div
                  role='alert'
                  className='space-y-2 p-3 text-sm text-destructive'
                >
                  <p>{errorMessage(stock.error)}</p>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    disabled={isDisabled}
                    onClick={() => void stock.refetch()}
                  >
                    {t('operations:common.retry')}
                  </Button>
                </div>
              ) : rows.length === 0 ? (
                <p className='p-3 text-sm text-muted-foreground'>
                  {total > 0
                    ? t('operations:assets.issue.stockNoAvailable')
                    : t('operations:assets.issue.stockEmpty')}
                </p>
              ) : (
                <CommandGroup>
                  {rows.map((row) => {
                    const label = stockValuesText(row.values, fields)
                    return (
                      <CommandItem
                        key={row.uuid}
                        value={`${label} ${row.uuid}`}
                        disabled={isDisabled}
                        onSelect={() => {
                          onChange(row)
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
                        <span className='min-w-0 flex-1 truncate'>{label}</span>
                        <span className='text-xs text-muted-foreground tabular-nums'>
                          {t('operations:assets.stock.availableInline', {
                            count: row.available,
                          })}
                        </span>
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
                disabled={page === 0 || stock.isFetching || isDisabled}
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
                disabled={!hasNext || stock.isFetching || isDisabled}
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
