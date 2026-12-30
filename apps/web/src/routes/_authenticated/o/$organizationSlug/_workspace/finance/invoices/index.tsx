import { createFileRoute } from '@tanstack/react-router'
import { FinanceInvoicesPage } from '@/features/finance/invoices'

export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/_workspace/finance/invoices/'
)({
  component: FinanceInvoicesPage,
})
