import { createFileRoute } from '@tanstack/react-router'
import { PosDeviceDetail } from '@/features/finance/pos-devices/show'

export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/b/$branchUuid/_workspace/finance/pos-devices/$deviceId/'
)({
  component: PosDeviceDetail,
})
