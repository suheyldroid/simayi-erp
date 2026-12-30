import { errorMessage } from '@/lib/api-error'
import { globalApi } from '@/lib/auth'
import {
  ContactsModel,
  type ContactCreate,
  type ContactPatch,
} from './model'

export { errorMessage }

export const contactsApi = {
  async list(input: { page: number; search: string; pageSize?: number }) {
    const pageSize = input.pageSize ?? 20
    return ContactsModel.list.parse(
      (
        await globalApi.get<unknown>('/contacts/', {
          params: {
            limit: pageSize,
            offset: input.page * pageSize,
            search: input.search || undefined,
          },
        })
      ).data
    )
  },
  async get(uuid: string) {
    return ContactsModel.contact.parse(
      (await globalApi.get<unknown>(`/contacts/${uuid}`)).data
    )
  },
  async create(body: ContactCreate) {
    return ContactsModel.contact.parse(
      (
        await globalApi.post<unknown>(
          '/contacts/',
          ContactsModel.create.parse(body)
        )
      ).data
    )
  },
  async patch(uuid: string, body: ContactPatch) {
    return ContactsModel.contact.parse(
      (
        await globalApi.patch<unknown>(
          `/contacts/${uuid}`,
          ContactsModel.patch.parse(body)
        )
      ).data
    )
  },
}
