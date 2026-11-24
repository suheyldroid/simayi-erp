import { errorMessage } from '@/lib/api-error'
import { api } from '@/lib/auth'
import { SupplierModel, type SupplierInput } from './model'

export { errorMessage }

const params = (
  page: number,
  search: string,
  active: boolean | undefined,
  pageSize: number
) => ({
  limit: pageSize,
  offset: page * pageSize,
  search,
  ...(active === undefined ? {} : { active }),
})

export const supplierApi = {
  async list(page = 0, search = '', active?: boolean, pageSize = 20) {
    return SupplierModel.suppliers.parse(
      (
        await api.get<unknown>('/supplier/', {
          params: params(page, search, active, pageSize),
        })
      ).data
    )
  },
  async get(uuid: string) {
    return SupplierModel.supplier.parse(
      (await api.get<unknown>(`/supplier/${uuid}`)).data
    )
  },
  async save(body: SupplierInput, uuid?: string) {
    return SupplierModel.supplier.parse(
      (uuid === undefined
        ? await api.post<unknown>('/supplier/', body)
        : await api.patch<unknown>(`/supplier/${uuid}`, body)
      ).data
    )
  },
  async remove(uuid: string) {
    return SupplierModel.success.parse(
      (await api.delete<unknown>(`/supplier/${uuid}`)).data
    )
  },
}
