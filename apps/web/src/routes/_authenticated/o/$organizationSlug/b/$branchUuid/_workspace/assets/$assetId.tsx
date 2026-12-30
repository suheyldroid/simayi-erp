import { createFileRoute } from '@tanstack/react-router'
import { AssetDetail } from '@/features/assets/show'

export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/b/$branchUuid/_workspace/assets/$assetId'
)({
  component: AssetDetail,
})
