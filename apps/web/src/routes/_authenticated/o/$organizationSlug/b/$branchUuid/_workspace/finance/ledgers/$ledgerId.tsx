import { createFileRoute } from '@tanstack/react-router'
import { FinanceLedgerDetail } from '@/features/finance/ledgers/show'

export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/b/$branchUuid/_workspace/finance/ledgers/$ledgerId'
)({
  component: FinanceLedgerDetail,
})
