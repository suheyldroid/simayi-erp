import { createFileRoute } from '@tanstack/react-router'
import { Assets } from '@/features/assets'

export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/b/$branchUuid/_workspace/assets/'
)({
  component: Assets,
})
