import { createFileRoute } from '@tanstack/react-router'
import { FinanceTransactionsPage } from '@/features/finance/transactions'

export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/b/$branchUuid/_workspace/finance/transactions/'
)({
  component: FinanceTransactionsPage,
})
