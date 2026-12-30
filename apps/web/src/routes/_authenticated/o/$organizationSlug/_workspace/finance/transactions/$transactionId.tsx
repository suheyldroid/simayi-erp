import { createFileRoute } from '@tanstack/react-router'
import { FinanceTransactionDetail } from '@/features/finance/transactions/show'

export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/_workspace/finance/transactions/$transactionId'
)({
  component: FinanceTransactionDetail,
})
