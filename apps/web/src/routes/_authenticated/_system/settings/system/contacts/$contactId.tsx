import { createFileRoute } from '@tanstack/react-router'
import { ContactDetail } from '@/features/contacts/show'

export const Route = createFileRoute(
  '/_authenticated/_system/settings/system/contacts/$contactId'
)({
  component: ContactDetail,
})
