import type { QueryClient } from '@tanstack/react-query'
import {
  organizationScopePrefix,
  type CapturedBranchScope,
} from '@/lib/branch-scope'

type Client = Pick<QueryClient, 'invalidateQueries'>

export function invalidateFinanceEntryCaches(
  client: Client,
  captured: CapturedBranchScope
) {
  return client.invalidateQueries({
    queryKey: ['finance', captured.organizationScope],
    // Summaries and transaction history are company-wide. Ledger views and
    // pickers also include the branch whose accounts they are allowed to see.
    predicate: ({ queryKey }) =>
      queryKey[2] !== 'ledgers' ||
      captured.branchUuid === null ||
      queryKey[4] === captured.scope ||
      queryKey[4] === captured.companyScope,
  })
}

export function invalidateFinancialProjections(
  client: Client,
  captured: CapturedBranchScope,
  resource: 'personnel' | 'sales'
) {
  const companyPrefix =
    captured.branchUuid === null
      ? organizationScopePrefix(captured.organizationScope)
      : null
  return client.invalidateQueries({
    queryKey: [resource],
    predicate: ({ queryKey }) => {
      const scope = queryKey[1]
      return (
        scope === captured.scope ||
        scope === captured.companyScope ||
        (companyPrefix !== null &&
          typeof scope === 'string' &&
          scope.startsWith(companyPrefix))
      )
    },
  })
}
