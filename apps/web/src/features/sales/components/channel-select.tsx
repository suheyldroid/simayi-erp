import { useId } from 'react'
import { useQuery } from '@tanstack/react-query'
import { t } from '@/lib/i18n'
import { organizationCacheScope } from '@/lib/tenant'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { errorMessage, salesChannelApi } from '../api'
import type { SalesChannel } from '../model'

export function ChannelSelect({
  value,
  disabled = false,
  onChange,
}: {
  value: SalesChannel | null
  disabled?: boolean
  onChange: (next: SalesChannel | null) => void
}) {
  const labelId = useId()
  const scope = organizationCacheScope()
  const channels = useQuery({
    queryKey: ['sales', scope, 'channels', 'list'],
    queryFn: () => salesChannelApi.list(),
  })
  const items = (channels.data?.items ?? []).filter(
    (channel) => channel.active || channel.uuid === value?.uuid
  )
  return (
    <div className='space-y-2'>
      <Label id={labelId}>{t('operations:sales.channel.label')}</Label>
      <Select
        value={value?.uuid}
        disabled={disabled || channels.isPending}
        onValueChange={(uuid) => {
          onChange(items.find((channel) => channel.uuid === uuid) ?? null)
        }}
      >
        <SelectTrigger aria-labelledby={labelId} className='w-full'>
          <SelectValue
            placeholder={t('operations:sales.channel.placeholder')}
          />
        </SelectTrigger>
        <SelectContent>
          {items.map((channel) => (
            <SelectItem key={channel.uuid} value={channel.uuid}>
              {channel.name}
              {channel.active ? '' : t('operations:common.inactiveSuffix')}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {channels.isError && (
        <p role='alert' className='text-sm text-destructive'>
          {errorMessage(channels.error)}{' '}
          <Button
            type='button'
            variant='outline'
            onClick={() => void channels.refetch()}
          >
            {t('operations:common.retry')}
          </Button>
        </p>
      )}
      {channels.data && channels.data.total > items.length && (
        <p className='text-xs text-muted-foreground'>
          {t('operations:sales.channel.showing', {
            shown: items.length,
            total: channels.data.total,
          })}
        </p>
      )}
    </div>
  )
}
