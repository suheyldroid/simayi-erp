import { createFileRoute } from '@tanstack/react-router'
import { SystemLedgersPage } from '@/features/system-ledgers'

export const Route = createFileRoute(
  '/_authenticated/_system/settings/system/ledgers/'
)({
  component: SystemLedgersPage,
})
