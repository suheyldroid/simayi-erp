import { createFileRoute } from '@tanstack/react-router'
import { PosDevicesPage } from '@/features/finance/pos-devices'

export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/b/$branchUuid/_workspace/finance/pos-devices/'
)({
  component: PosDevicesPage,
})
