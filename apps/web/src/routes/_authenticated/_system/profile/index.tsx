import { createFileRoute } from '@tanstack/react-router'
import { ProfilePage } from '@/features/profile'

export const Route = createFileRoute('/_authenticated/_system/profile/')({
  component: ProfilePage,
})
