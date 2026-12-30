import { errorMessage } from '@/lib/api-error'
import { api, branchApi, globalApi } from '@/lib/auth'
import {
  FinanceAdminModel,
  type AdminLedgerCreate,
  type AdminLedgerPatch,
} from './admin-model'
import {
  FinancePageModel,
  type DraftTransactionPatch,
  type ManualTransactionInput,
  type MoneyInput,
} from './model'

export { errorMessage }

type PageQuery = {
  page: number
  search?: string
  pageSize?: number
  branchUuid?: string | null
}

function pageParams(input: PageQuery) {
  const pageSize = input.pageSize ?? 20
  return {
    limit: pageSize,
    offset: input.page * pageSize,
    search: input.search || undefined,
  }
}

export const financeApi = {
  async summary() {
    return FinancePageModel.summary.parse(
      (await api.get<unknown>('/finance/')).data
    )
  },
  async ledgers(input: PageQuery) {
    const params = pageParams(input)
    const branchUuid = input.branchUuid ?? null
    return FinancePageModel.ledgerList.parse(
      (
        await (branchUuid === null
          ? api.get<unknown>('/finance/ledgers/', { params })
          : branchApi.get<unknown>('/finance/ledgers/', { branchUuid, params }))
      ).data
    )
  },
  async ledger(uuid: string, branchUuid: string | null = null) {
    return FinancePageModel.ledger.parse(
      (
        await (branchUuid === null
          ? api.get<unknown>(`/finance/ledgers/${uuid}`)
          : branchApi.get<unknown>(`/finance/ledgers/${uuid}`, { branchUuid }))
      ).data
    )
  },
  async ledgerTransactions(uuid: string, input: PageQuery) {
    const params = pageParams(input)
    const branchUuid = input.branchUuid ?? null
    return FinancePageModel.transactionList.parse(
      (
        await (branchUuid === null
          ? api.get<unknown>(`/finance/ledgers/${uuid}/transactions/`, {
              params,
            })
          : branchApi.get<unknown>(`/finance/ledgers/${uuid}/transactions/`, {
              branchUuid,
              params,
            }))
      ).data
    )
  },
  async transactions(input: PageQuery) {
    return FinancePageModel.transactionList.parse(
      (
        await api.get<unknown>('/finance/transactions/', {
          params: pageParams(input),
        })
      ).data
    )
  },
  async transaction(uuid: string) {
    return FinancePageModel.transaction.parse(
      (await api.get<unknown>(`/finance/transactions/${uuid}`)).data
    )
  },
  async createTransaction(
    body: ManualTransactionInput,
    branchUuid: string | null = null
  ) {
    const payload = FinancePageModel.manualCreate.parse(body)
    return FinancePageModel.transaction.parse(
      (
        await (branchUuid === null
          ? api.post<unknown>('/finance/transactions/', payload)
          : branchApi.post<unknown>('/finance/transactions/', payload, {
              branchUuid,
            }))
      ).data
    )
  },
  async patchDraft(
    uuid: string,
    body: DraftTransactionPatch,
    branchUuid: string | null = null
  ) {
    const payload = FinancePageModel.draftPatch.parse(body)
    return FinancePageModel.transaction.parse(
      (
        await (branchUuid === null
          ? api.patch<unknown>(`/finance/transactions/${uuid}`, payload)
          : branchApi.patch<unknown>(`/finance/transactions/${uuid}`, payload, {
              branchUuid,
            }))
      ).data
    )
  },
  async postDraft(
    uuid: string,
    version: number,
    branchUuid: string | null = null
  ) {
    const payload = FinancePageModel.versionBody.parse({ version })
    return FinancePageModel.transaction.parse(
      (
        await (branchUuid === null
          ? api.post<unknown>(`/finance/transactions/${uuid}/post`, payload)
          : branchApi.post<unknown>(
              `/finance/transactions/${uuid}/post`,
              payload,
              { branchUuid }
            ))
      ).data
    )
  },
  async cancelDraft(uuid: string, version: number) {
    return FinancePageModel.transaction.parse(
      (
        await api.post<unknown>(
          `/finance/transactions/${uuid}/cancel`,
          FinancePageModel.versionBody.parse({ version })
        )
      ).data
    )
  },
  async income(body: MoneyInput, branchUuid: string | null = null) {
    const payload = FinancePageModel.moneyInput.parse(body)
    return FinancePageModel.transaction.parse(
      (
        await (branchUuid === null
          ? api.post<unknown>('/finance/income/', payload)
          : branchApi.post<unknown>('/finance/income/', payload, {
              branchUuid,
            }))
      ).data
    )
  },
  async expense(body: MoneyInput, branchUuid: string | null = null) {
    const payload = FinancePageModel.moneyInput.parse(body)
    return FinancePageModel.transaction.parse(
      (
        await (branchUuid === null
          ? api.post<unknown>('/finance/expense/', payload)
          : branchApi.post<unknown>('/finance/expense/', payload, {
              branchUuid,
            }))
      ).data
    )
  },
}

export const supplierLedgerApi = {
  async ledger(supplierUuid: string, input: PageQuery) {
    return FinancePageModel.supplierLedger.parse(
      (
        await api.get<unknown>(`/supplier/${supplierUuid}/ledger/`, {
          params: pageParams({ ...input, pageSize: input.pageSize ?? 10 }),
        })
      ).data
    )
  },
  async payment(
    supplierUuid: string,
    body: MoneyInput,
    branchUuid: string | null = null
  ) {
    const payload = FinancePageModel.moneyInput.parse(body)
    return FinancePageModel.supplierEntry.parse(
      (
        await (branchUuid === null
          ? api.post<unknown>(`/supplier/${supplierUuid}/payments/`, payload)
          : branchApi.post<unknown>(
              `/supplier/${supplierUuid}/payments/`,
              payload,
              { branchUuid }
            ))
      ).data
    )
  },
}

export const financeAdminApi = {
  async ledgers(input: PageQuery) {
    return FinanceAdminModel.ledgerList.parse(
      (
        await globalApi.get<unknown>('/finance/admin/ledgers/', {
          params: pageParams(input),
        })
      ).data
    )
  },
  async ledger(uuid: string) {
    return FinanceAdminModel.ledger.parse(
      (await globalApi.get<unknown>(`/finance/admin/ledgers/${uuid}`)).data
    )
  },
  async createLedger(body: AdminLedgerCreate) {
    return FinanceAdminModel.ledger.parse(
      (
        await globalApi.post<unknown>(
          '/finance/admin/ledgers/',
          FinanceAdminModel.createLedger.parse(body)
        )
      ).data
    )
  },
  async patchLedger(uuid: string, body: AdminLedgerPatch) {
    return FinanceAdminModel.ledger.parse(
      (
        await globalApi.patch<unknown>(
          `/finance/admin/ledgers/${uuid}`,
          FinanceAdminModel.patchLedger.parse(body)
        )
      ).data
    )
  },
  async organizations(input: PageQuery & { organizationId?: string }) {
    return FinanceAdminModel.organizationList.parse(
      (
        await globalApi.get<unknown>('/finance/admin/organizations/', {
          params: {
            ...pageParams(input),
            organizationId: input.organizationId,
          },
        })
      ).data
    )
  },
  async branches(input: PageQuery & { organizationId?: string }) {
    return FinanceAdminModel.branchList.parse(
      (
        await globalApi.get<unknown>('/finance/admin/branches/', {
          params: {
            ...pageParams(input),
            organizationId: input.organizationId,
          },
        })
      ).data
    )
  },
  async suppliers(input: PageQuery & { organizationId?: string }) {
    return FinanceAdminModel.supplierList.parse(
      (
        await globalApi.get<unknown>('/finance/admin/suppliers/', {
          params: {
            ...pageParams(input),
            organizationId: input.organizationId,
          },
        })
      ).data
    )
  },
  async linkSupplier(uuid: string, contactUuid: string) {
    return FinanceAdminModel.supplier.parse(
      (
        await globalApi.patch<unknown>(
          `/finance/admin/suppliers/${uuid}`,
          FinanceAdminModel.linkSupplier.parse({ contactUuid })
        )
      ).data
    )
  },
}
