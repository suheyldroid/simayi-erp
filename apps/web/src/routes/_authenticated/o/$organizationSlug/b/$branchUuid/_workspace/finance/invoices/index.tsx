import { createFileRoute } from '@tanstack/react-router'
import { FinanceInvoicesPage } from '@/features/finance/invoices'

export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/b/$branchUuid/_workspace/finance/invoices/'
)({
  component: FinanceInvoicesPage,
})
