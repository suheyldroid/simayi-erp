import { createFileRoute } from '@tanstack/react-router'
import { FinanceLedgersPage } from '@/features/finance/ledgers'

export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/b/$branchUuid/_workspace/finance/ledgers/'
)({
  component: FinanceLedgersPage,
})
