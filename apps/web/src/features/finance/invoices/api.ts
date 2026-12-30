import type { QueryClient } from '@tanstack/react-query'
import { errorMessage } from '@/lib/api-error'
import { api } from '@/lib/auth'
import {
  InvoiceModel,
  type InvoiceCreateInput,
  type InvoiceKind,
  type InvoicePatchInput,
  type InvoiceStatus,
} from './model'

export { errorMessage }

const base = '/finance/invoices'

export const invoicesApi = {
  async list(input: {
    page: number
    pageSize?: number
    search?: string
    kind?: InvoiceKind
    status?: InvoiceStatus
  }) {
    const pageSize = input.pageSize ?? 20
    return InvoiceModel.list.parse(
      (
        await api.get<unknown>(`${base}/`, {
          params: {
            limit: pageSize,
            offset: input.page * pageSize,
            search: input.search || undefined,
            kind: input.kind,
            status: input.status,
          },
        })
      ).data
    )
  },
  /** Invoices are company records; the branch mirror reads the same set. */
  async get(uuid: string) {
    return InvoiceModel.detail.parse(
      (await api.get<unknown>(`${base}/${uuid}`)).data
    )
  },
  /**
   * Draft creation never touches stock. The invoice is a company-level
   * document, so no branch header is sent.
   */
  async create(body: InvoiceCreateInput) {
    return InvoiceModel.detail.parse(
      (
        await api.post<unknown>(
          `${base}/`,
          InvoiceModel.createInput.parse(body)
        )
      ).data
    )
  },
  async update(uuid: string, body: InvoicePatchInput) {
    return InvoiceModel.detail.parse(
      (
        await api.patch<unknown>(
          `${base}/${uuid}`,
          InvoiceModel.patchInput.parse(body)
        )
      ).data
    )
  },
  async post(uuid: string, version: number) {
    return InvoiceModel.detail.parse(
      (await api.post<unknown>(`${base}/${uuid}/post`, { version })).data
    )
  },
  async cancel(uuid: string, version: number) {
    return InvoiceModel.detail.parse(
      (await api.post<unknown>(`${base}/${uuid}/cancel`, { version })).data
    )
  },
  async uploadDocument(file: File) {
    const body = new FormData()
    body.append('file', file)
    return InvoiceModel.document.parse(
      (await api.post<unknown>(`${base}/documents`, body)).data
    )
  },
  async downloadDocument(uuid: string) {
    return (
      await api.get<Blob>(`${base}/${uuid}/document`, { responseType: 'blob' })
    ).data
  },
}

/**
 * Invalidate company-scoped invoice and finance data using the scope
 * captured when the mutation started.
 */
export async function invalidateInvoiceCaches(
  client: QueryClient,
  organizationScope: string
) {
  const keys: string[][] = [
    ['invoices', organizationScope],
    ['finance', organizationScope],
    ['supplier', organizationScope],
    ['supplier-ledger', organizationScope],
  ]
  await Promise.all(
    keys.map((queryKey) => client.invalidateQueries({ queryKey }))
  )
}
