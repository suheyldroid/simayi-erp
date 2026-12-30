import { createFileRoute } from '@tanstack/react-router'
import { PersonnelPage } from '@/features/personnel'

export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/b/$branchUuid/_workspace/personnel/'
)({
  component: PersonnelPage,
})
