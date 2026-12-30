import { createFileRoute } from '@tanstack/react-router'
import { PersonnelDetail } from '@/features/personnel/show'

export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/b/$branchUuid/_workspace/personnel/$personnelId'
)({
  component: PersonnelDetail,
})
