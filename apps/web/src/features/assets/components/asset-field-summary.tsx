import { t } from '@/lib/i18n'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  assetFieldModeLabel,
  assetFieldTypeLabel,
  type AssetField,
} from '../model'

export function AssetFieldSummary({ fields }: { fields: AssetField[] }) {
  if (fields.length === 0) {
    return (
      <p className='text-sm text-muted-foreground'>
        {t('operations:assets.fields.none')}
      </p>
    )
  }
  return (
    <Table>
      <caption className='sr-only'>
        {t('operations:assets.fields.caption')}
      </caption>
      <TableHeader>
        <TableRow>
          <TableHead>{t('operations:assets.fields.columns.label')}</TableHead>
          <TableHead>{t('operations:assets.fields.columns.key')}</TableHead>
          <TableHead>{t('operations:assets.fields.columns.type')}</TableHead>
          <TableHead>{t('operations:assets.fields.columns.mode')}</TableHead>
          <TableHead>
            {t('operations:assets.fields.columns.required')}
          </TableHead>
          <TableHead>{t('operations:assets.fields.columns.state')}</TableHead>
          <TableHead>{t('operations:assets.fields.columns.options')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {fields.map((field) => (
          <TableRow key={field.key}>
            <TableCell className='font-medium'>{field.label}</TableCell>
            <TableCell>
              <code className='text-xs text-muted-foreground'>{field.key}</code>
            </TableCell>
            <TableCell>{assetFieldTypeLabel(field.type)}</TableCell>
            <TableCell>
              <StatusBadge
                tone={field.mode === 'identity' ? 'info' : 'neutral'}
              >
                {assetFieldModeLabel(field.mode)}
              </StatusBadge>
            </TableCell>
            <TableCell>
              {field.required
                ? t('operations:assets.fields.required')
                : t('operations:assets.fields.optional')}
            </TableCell>
            <TableCell>
              <StatusBadge tone={field.active ? 'positive' : 'neutral'}>
                {field.active
                  ? t('operations:assets.fields.active')
                  : t('operations:assets.fields.inactive')}
              </StatusBadge>
            </TableCell>
            <TableCell className='whitespace-normal'>
              {field.type === 'select' && field.options.length > 0
                ? field.options.join(', ')
                : t('operations:assets.fields.optionsEmpty')}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
