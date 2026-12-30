import { errorMessage } from '@/lib/api-error'
import { api, branchApi } from '@/lib/auth'
import { SalesPageModel, type SaleReceiptInput } from './model'

export { errorMessage }

/** Page size shared by the branch and company sales lists. */
const PAGE_SIZE = 20

/**
 * Sales lists use the company client in Company context, so the backend
 * aggregates every branch of the verified organization without inventing a
 * default branch. A branch path filters exactly its own captured branch.
 */
export const salesApi = {
  async list(
    branchUuid: string | null,
    input: { page: number; search: string; pageSize?: number }
  ) {
    const pageSize = input.pageSize ?? PAGE_SIZE
    const params = {
      limit: pageSize,
      offset: input.page * pageSize,
      search: input.search || undefined,
    }
    return SalesPageModel.list.parse(
      (
        await (branchUuid === null
          ? api.get<unknown>('/sales/', { params })
          : branchApi.get<unknown>('/sales/', { branchUuid, params }))
      ).data
    )
  },
  async get(branchUuid: string | null, uuid: string) {
    return SalesPageModel.sale.parse(
      (
        await (branchUuid === null
          ? api.get<unknown>(`/sales/${uuid}`)
          : branchApi.get<unknown>(`/sales/${uuid}`, { branchUuid }))
      ).data
    )
  },
  async receipt(branchUuid: string, uuid: string, body: SaleReceiptInput) {
    return SalesPageModel.sale.parse(
      (
        await branchApi.post<unknown>(`/sales/${uuid}/receipts/`, body, {
          branchUuid,
        })
      ).data
    )
  },
}

/**
 * Sales channels stay company-shared metadata, so they use the company client
 * and never send a branch header.
 */
export const salesChannelApi = {
  async list(input?: { search?: string }) {
    return SalesPageModel.channelList.parse(
      (
        await api.get<unknown>('/sales/channels/', {
          params: {
            limit: 100,
            offset: 0,
            search: input?.search?.trim() || undefined,
          },
        })
      ).data
    )
  },
  async create(name: string) {
    return SalesPageModel.channel.parse(
      (await api.post<unknown>('/sales/channels/', { name })).data
    )
  },
  async update(uuid: string, body: { name?: string; active?: boolean }) {
    return SalesPageModel.channel.parse(
      (await api.patch<unknown>(`/sales/channels/${uuid}`, body)).data
    )
  },
}
