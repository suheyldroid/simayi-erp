import type { QueryClient } from '@tanstack/react-query'
import {
  organizationScopePrefix,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { invalidateFinanceEntryCaches } from '@/features/finance/cache'

type Client = Pick<QueryClient, 'invalidateQueries'>

/** Recipe and sales keys whose scope belongs to this company. */
function scopeBelongsToCompany(queryKey: readonly unknown[], prefix: string) {
  const scope = queryKey[1]
  return typeof scope === 'string' && scope.startsWith(prefix)
}

/**
 * Invalidate the caches a branch recipe mutation changes: the branch catalog
 * and detail, sale pickers, batch previews, the company aggregate index (which
 * lists every branch's local recipes) and the company finance projection.
 */
async function invalidateRecipeData(
  client: Client,
  captured: CapturedBranchScope
) {
  await Promise.all([
    client.invalidateQueries({ queryKey: ['recipe', captured.scope] }),
    client.invalidateQueries({ queryKey: ['recipe', captured.companyScope] }),
    client.invalidateQueries({ queryKey: ['sales', captured.scope] }),
    client.invalidateQueries({ queryKey: ['sales', captured.companyScope] }),
    invalidateFinanceEntryCaches(client, captured),
  ])
}

/**
 * A company template edit feeds every branch catalog, picker and batch preview
 * in the same company, so invalidate every scope of this company — never
 * another company's caches. Shared sales channels are company metadata and are
 * not affected.
 */
export async function invalidateCompanyRecipeData(
  client: Client,
  organizationScope: string
) {
  const prefix = organizationScopePrefix(organizationScope)
  await Promise.all([
    client.invalidateQueries({
      predicate: (query) =>
        query.queryKey[0] === 'recipe' &&
        scopeBelongsToCompany(query.queryKey, prefix),
    }),
    client.invalidateQueries({
      predicate: (query) =>
        query.queryKey[0] === 'sales' &&
        query.queryKey[2] !== 'channels' &&
        scopeBelongsToCompany(query.queryKey, prefix),
    }),
    client.invalidateQueries({ queryKey: ['finance', organizationScope] }),
  ])
}

/** Invalidate exactly the captured scope, whichever context ran the mutation. */
export async function invalidateCapturedRecipeData(
  client: Client,
  captured: CapturedBranchScope
) {
  if (captured.branchUuid === null)
    await invalidateCompanyRecipeData(client, captured.organizationScope)
  else await invalidateRecipeData(client, captured)
}
