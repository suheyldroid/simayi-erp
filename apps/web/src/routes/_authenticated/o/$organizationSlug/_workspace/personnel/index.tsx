import { createFileRoute } from '@tanstack/react-router'
import { PersonnelPage } from '@/features/personnel'

export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/_workspace/personnel/'
)({
  component: PersonnelPage,
})
