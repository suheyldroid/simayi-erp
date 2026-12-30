import type { QueryClient } from '@tanstack/react-query'
import type { CapturedBranchScope } from '@/lib/branch-scope'

/**
 * Company catalog invalidation. Item identity, categories, unit references and
 * every item picker are company-scoped; balances and stock history are not
 * part of this scope. Callers pass the scope captured for their mutation, so
 * settlement never derives a different organization's cache.
 */
export async function invalidateItemStockCaches(
  client: Pick<QueryClient, 'invalidateQueries'>,
  scope: string
) {
  await Promise.all([
    client.invalidateQueries({ queryKey: ['item', 'items', scope] }),
    client.invalidateQueries({ queryKey: ['item', 'items', 'select', scope] }),
    client.invalidateQueries({
      queryKey: ['item', 'items', 'purchasing', scope],
    }),
  ])
}

/**
 * Branch balance/history invalidation. Always use the scope captured when the
 * draft or mutation was opened, never the current selector: a settlement that
 * lands after a branch switch must not touch the new branch's cache.
 *
 * A branch write also stale-proofs the same company's all-branches aggregate
 * (`captured.companyScope`). Otherwise a branch mutation followed by a return
 * to the company stock page would keep serving the pre-mutation aggregate
 * within its stale time.
 */
export async function invalidateBranchStockCaches(
  client: Pick<QueryClient, 'invalidateQueries'>,
  captured: CapturedBranchScope
) {
  await invalidateBranchStockCachesFor(client, [captured])
}

/**
 * Multi-destination invalidation (e.g. a receipt split across branches): every
 * destination branch is refreshed once and the same-company aggregate is
 * refreshed once per company, never once per destination row.
 */
export async function invalidateBranchStockCachesFor(
  client: Pick<QueryClient, 'invalidateQueries'>,
  captured: readonly CapturedBranchScope[]
) {
  const scopes = new Set<string>()
  for (const entry of captured) {
    scopes.add(entry.scope)
    scopes.add(entry.companyScope)
  }
  await Promise.all(
    Array.from(scopes, (scope) =>
      client.invalidateQueries({ queryKey: ['stock', scope] })
    )
  )
}
