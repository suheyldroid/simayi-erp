import { createFileRoute } from '@tanstack/react-router'
import { SystemLedgerDetail } from '@/features/system-ledgers/show'

export const Route = createFileRoute(
  '/_authenticated/_system/settings/system/ledgers/$ledgerId'
)({
  component: SystemLedgerDetail,
})
