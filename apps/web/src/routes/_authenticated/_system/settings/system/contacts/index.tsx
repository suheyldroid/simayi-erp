import { createFileRoute } from '@tanstack/react-router'
import { ContactsPage } from '@/features/contacts'

export const Route = createFileRoute(
  '/_authenticated/_system/settings/system/contacts/'
)({
  component: ContactsPage,
})
