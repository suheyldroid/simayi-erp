import { locale, t } from '@/lib/i18n'
import type { AssetField } from './model'

export function assetFieldLabel(
  fields: AssetField[] | undefined,
  key: string
): string {
  return fields?.find((field) => field.key === key)?.label || key
}

export function stockValuesText(
  values: Record<string, string>,
  fields?: AssetField[]
): string {
  const entries = Object.entries(values)
  if (entries.length === 0) return t('operations:assets.stock.noValues')
  return entries
    .map(([key, value]) => `${assetFieldLabel(fields, key)}: ${value}`)
    .join(' · ')
}

export function formatAssetDateTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(locale)
}
