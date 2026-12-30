import { t } from '@/lib/i18n'
import { assetFieldLabel } from '../format'
import type { AssetField } from '../model'

/** Label/value pairs for stock or movement values using current field labels. */
export function AssetValues({
  values,
  fields,
  emptyLabel,
}: {
  values: Record<string, string>
  fields?: AssetField[]
  emptyLabel?: string
}) {
  const entries = Object.entries(values)
  if (entries.length === 0) {
    return (
      <span className='text-muted-foreground'>
        {emptyLabel ?? t('operations:assets.stock.noValues')}
      </span>
    )
  }
  return (
    <dl className='flex flex-wrap gap-x-3 gap-y-1 text-sm'>
      {entries.map(([key, value]) => (
        <div key={key} className='flex items-baseline gap-1.5'>
          <dt className='text-xs text-muted-foreground'>
            {assetFieldLabel(fields, key)}
          </dt>
          <dd className='font-medium tabular-nums'>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
