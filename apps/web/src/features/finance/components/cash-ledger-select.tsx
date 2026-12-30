import { useQuery } from '@tanstack/react-query'
import { branchCacheScope } from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
import { useOrganizationScope } from '@/lib/organization-navigation'
import { organizationCacheScope } from '@/lib/tenant'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { errorMessage, financeApi } from '../api'
import { ledgerKindLabel, type FinanceLedger } from '../model'

/** New money never routes into the migrated legacy cash account. */
function isCashOrBank(ledger: FinanceLedger) {
  return ledger.active && (ledger.kind === 'cash' || ledger.kind === 'bank')
}

export function CashLedgerSelect({
  value,
  onChange,
  disabled,
  id,
}: {
  value: string | null
  onChange: (uuid: string | null) => void
  disabled?: boolean
  id?: string
}) {
  const { branchUuid } = useOrganizationScope()
  const scope = organizationCacheScope()
  const branchScope = branchCacheScope(branchUuid)
  const ledgers = useQuery({
    queryKey: [
      'finance',
      scope,
      'ledgers',
      'cash-select',
      branchScope,
      branchUuid,
    ],
    queryFn: async () => {
      const page = await financeApi.ledgers({
        page: 0,
        pageSize: 100,
        branchUuid,
      })
      return page.items.filter(isCashOrBank)
    },
  })

  if (ledgers.isPending) {
    return (
      <p role='status' className='text-sm text-muted-foreground'>
        {t('operations:finance.form.cashLedgerLoading')}
      </p>
    )
  }

  if (ledgers.isError) {
    return (
      <p role='alert' className='text-sm text-destructive'>
        {errorMessage(ledgers.error)}
      </p>
    )
  }

  const items = ledgers.data ?? []
  if (items.length === 0) {
    return (
      <p role='status' className='text-sm text-muted-foreground'>
        {t('operations:finance.form.cashLedgerEmpty')}
      </p>
    )
  }

  return (
    <Select
      value={value ?? undefined}
      onValueChange={(next) => onChange(next)}
      disabled={disabled}
    >
      <SelectTrigger id={id} className='w-full'>
        <SelectValue
          placeholder={t('operations:finance.form.cashLedgerPlaceholder')}
        />
      </SelectTrigger>
      <SelectContent>
        {items.map((ledger) => (
          <SelectItem key={ledger.uuid} value={ledger.uuid}>
            {ledger.name} ({ledgerKindLabel(ledger.kind)})
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
