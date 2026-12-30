import { MetricTile } from '@/components/layout/page-primitives'
import { formatCount } from '../format'

/**
 * Compact count card. The value is always a real API aggregate; the caller
 * only renders it after a successful response.
 */
export function StatCard({
  label,
  value,
  description,
}: {
  label: string
  value: number
  description: string
}) {
  return (
    <MetricTile label={label} value={formatCount(value)} hint={description} />
  )
}
