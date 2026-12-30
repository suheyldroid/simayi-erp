import type { QueryClient } from '@tanstack/react-query'
import type { CapturedBranchScope } from '@/lib/branch-scope'
import { invalidateFinanceEntryCaches } from '@/features/finance/cache'

/**
 * Refresh every cache a purchase order write can change. Order views and the
 * supplier ledger are organization-scoped; finance summary/history stay
 * company-wide while ledger caches only refresh the captured branch and the
 * same-company aggregate.
 */
export async function invalidatePurchaseMutationCaches(
  client: QueryClient,
  captured: CapturedBranchScope
): Promise<void> {
  const organizationScope = captured.organizationScope
  await Promise.all([
    client.invalidateQueries({ queryKey: ['purchasing', organizationScope] }),
    client.invalidateQueries({
      queryKey: ['supplier-ledger', organizationScope],
    }),
    invalidateFinanceEntryCaches(client, captured),
  ])
}
