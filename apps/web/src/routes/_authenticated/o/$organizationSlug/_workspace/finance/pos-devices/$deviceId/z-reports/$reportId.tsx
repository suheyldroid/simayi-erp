import { createFileRoute } from '@tanstack/react-router'
import { ZReportDetail } from '@/features/finance/pos-devices/z-reports/show'

export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/_workspace/finance/pos-devices/$deviceId/z-reports/$reportId'
)({
  component: ZReportDetail,
})
