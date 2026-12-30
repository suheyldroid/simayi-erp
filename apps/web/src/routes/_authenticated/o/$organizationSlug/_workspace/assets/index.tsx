import { createFileRoute } from '@tanstack/react-router'
import { Assets } from '@/features/assets'

export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/_workspace/assets/'
)({
  component: Assets,
})
