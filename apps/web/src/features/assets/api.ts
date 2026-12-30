import type { QueryClient } from '@tanstack/react-query'
import { errorMessage } from '@/lib/api-error'
import { api, branchApi } from '@/lib/auth'
import {
  branchCacheScopeFor,
  organizationScopePrefix,
} from '@/lib/branch-scope'
import { AssetModel } from './model'

export { errorMessage }

const PAGE_SIZE = 20

function pageParams(page: number, pageSize = PAGE_SIZE) {
  return { limit: pageSize, offset: page * pageSize }
}

function scopedGet<T>(
  branchUuid: string | null,
  url: string,
  params: Record<string, unknown>
) {
  return branchUuid === null
    ? api.get<T>(url, { params })
    : branchApi.get<T>(url, { branchUuid, params })
}

/**
 * Asset catalog is company-wide and shared by both scopes. Operational reads
 * (stock, assignments, movements) are narrowed by the selected branch when a
 * branch is active and read the company aggregate in company scope. Every
 * branch write always carries its explicitly captured active branch UUID.
 */
export const assetApi = {
  async list(input: { page: number; pageSize?: number; search?: string }) {
    return AssetModel.catalogList.parse(
      (
        await api.get<unknown>('/assets/', {
          params: {
            ...pageParams(input.page, input.pageSize),
            search: input.search || undefined,
          },
        })
      ).data
    )
  },
  async get(uuid: string) {
    return AssetModel.asset.parse(
      (await api.get<unknown>(`/assets/${uuid}`)).data
    )
  },
  async create(body: unknown) {
    return AssetModel.asset.parse(
      (await api.post<unknown>('/assets/', AssetModel.catalogInput.parse(body)))
        .data
    )
  },
  async update(uuid: string, body: unknown) {
    return AssetModel.asset.parse(
      (
        await api.patch<unknown>(
          `/assets/${uuid}`,
          AssetModel.catalogPatch.parse(body)
        )
      ).data
    )
  },
  async stock(
    assetUuid: string,
    input: { branchUuid: string | null; page: number; pageSize?: number }
  ) {
    return AssetModel.stockList.parse(
      (
        await scopedGet<unknown>(
          input.branchUuid,
          `/assets/${assetUuid}/stock`,
          pageParams(input.page, input.pageSize)
        )
      ).data
    )
  },
  async intake(assetUuid: string, branchUuid: string, body: unknown) {
    return AssetModel.mutationRef.parse(
      (
        await branchApi.post<unknown>(
          `/assets/${assetUuid}/intake`,
          AssetModel.intakeInput.parse(body),
          { branchUuid }
        )
      ).data
    )
  },
  async issue(assetUuid: string, branchUuid: string, body: unknown) {
    return AssetModel.mutationRef.parse(
      (
        await branchApi.post<unknown>(
          `/assets/${assetUuid}/issue`,
          AssetModel.issueInput.parse(body),
          { branchUuid }
        )
      ).data
    )
  },
  async assignments(input: {
    branchUuid: string | null
    assetUuid?: string
    personnelUuid?: string
    page: number
    pageSize?: number
  }) {
    return AssetModel.assignmentsList.parse(
      (
        await scopedGet<unknown>(input.branchUuid, '/assets/assignments', {
          assetUuid: input.assetUuid || undefined,
          personnelUuid: input.personnelUuid || undefined,
          ...pageParams(input.page, input.pageSize),
        })
      ).data
    )
  },
  async close(
    assignmentUuid: string,
    branchUuid: string | null,
    body: unknown
  ) {
    const parsed = AssetModel.closeInput.parse(body)
    return AssetModel.mutationRef.parse(
      (
        await (branchUuid === null
          ? api.post<unknown>(
              `/assets/assignments/${assignmentUuid}/close`,
              parsed
            )
          : branchApi.post<unknown>(
              `/assets/assignments/${assignmentUuid}/close`,
              parsed,
              { branchUuid }
            ))
      ).data
    )
  },
  async movements(
    assetUuid: string,
    input: { branchUuid: string | null; page: number; pageSize?: number }
  ) {
    return AssetModel.movementsList.parse(
      (
        await scopedGet<unknown>(
          input.branchUuid,
          `/assets/${assetUuid}/movements`,
          pageParams(input.page, input.pageSize)
        )
      ).data
    )
  },
}

/**
 * Cache identities. Catalog is company-shared (organization scope only);
 * operational reads include the branch/company cache scope, which already
 * embeds the organization scope.
 */
export const assetKeys = {
  catalog: (organizationScope: string) =>
    ['assets', organizationScope, 'catalog'] as const,
  catalogList: (
    organizationScope: string,
    page: number,
    pageSize: number,
    search: string
  ) =>
    [
      'assets',
      organizationScope,
      'catalog',
      'list',
      page,
      pageSize,
      search,
    ] as const,
  catalogDetail: (organizationScope: string, uuid: string | null) =>
    ['assets', organizationScope, 'catalog', 'detail', uuid] as const,
  stock: (
    scope: string,
    branchUuid: string | null,
    assetUuid: string,
    page: number,
    pageSize: number
  ) =>
    ['assets', scope, 'stock', branchUuid, assetUuid, page, pageSize] as const,
  assignments: (
    scope: string,
    branchUuid: string | null,
    assetUuid: string | undefined,
    personnelUuid: string | undefined,
    page: number,
    pageSize: number
  ) =>
    [
      'assets',
      scope,
      'assignments',
      branchUuid,
      assetUuid ?? '',
      personnelUuid ?? '',
      page,
      pageSize,
    ] as const,
  movements: (
    scope: string,
    branchUuid: string | null,
    assetUuid: string,
    page: number,
    pageSize: number
  ) =>
    [
      'assets',
      scope,
      'movements',
      branchUuid,
      assetUuid,
      page,
      pageSize,
    ] as const,
}

/**
 * Invalidate every asset view of one organization (all branches + company),
 * without touching another organization's cache. Used after catalog edits and
 * personnel lifecycle changes that affect assignment/personnel projections.
 */
export async function invalidateAssetOrganizationCaches(
  client: QueryClient,
  organizationScope: string
) {
  await client.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey
      if (key[0] !== 'assets') return false
      const scope = key[1]
      return (
        typeof scope === 'string' &&
        (scope === organizationScope ||
          scope.startsWith(organizationScopePrefix(organizationScope)))
      )
    },
  })
}

/**
 * Invalidate the affected branch scope, the company aggregate and the shared
 * catalog (`hasStock` changes on first intake), using the captured mutation
 * organization scope rather than the live selector.
 */
export async function invalidateAssetOperationalCaches(
  client: QueryClient,
  input: { organizationScope: string; branchUuid: string }
) {
  const branchScope = branchCacheScopeFor(
    input.organizationScope,
    input.branchUuid
  )
  const companyScope = branchCacheScopeFor(input.organizationScope, null)
  await Promise.all([
    client.invalidateQueries({ queryKey: ['assets', branchScope] }),
    client.invalidateQueries({ queryKey: ['assets', companyScope] }),
    client.invalidateQueries({
      queryKey: assetKeys.catalog(input.organizationScope),
    }),
  ])
}
