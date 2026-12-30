import { createFileRoute } from '@tanstack/react-router'
import { FinanceInvoiceDetail } from '@/features/finance/invoices/show'

export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/b/$branchUuid/_workspace/finance/invoices/$invoiceId'
)({
  component: FinanceInvoiceDetail,
})
