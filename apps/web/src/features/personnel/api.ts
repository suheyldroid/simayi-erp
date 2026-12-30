import { errorMessage } from '@/lib/api-error'
import { api, branchApi } from '@/lib/auth'
import {
  PersonnelModel,
  type PersonnelCreate,
  type PersonnelPatch,
  type PersonnelTransferInput,
} from './model'

export { errorMessage }

const PAGE_SIZE = 20

type PageQuery = { page: number; search?: string; pageSize?: number }

function pageParams(input: PageQuery) {
  const limit = input.pageSize ?? PAGE_SIZE
  return {
    limit,
    offset: input.page * limit,
    search: input.search || undefined,
  }
}

/**
 * Personnel assignments are branch-owned, while the linked current account is
 * company-scoped. Company context (`branchUuid: null`) reads every branch of
 * the organization and each row carries its owning branch; a branch path reads
 * exactly that branch. Writes always pass the explicitly captured active
 * branch to `branchApi`; the URL branch and the session never switch.
 */
export const personnelApi = {
  async list(input: {
    branchUuid: string | null
    page: number
    search: string
    pageSize?: number
    active?: boolean
  }) {
    const params = { ...pageParams(input), active: input.active }
    return PersonnelModel.list.parse(
      (
        await (input.branchUuid === null
          ? api.get<unknown>('/personnel/', { params })
          : branchApi.get<unknown>('/personnel/', {
              branchUuid: input.branchUuid,
              params,
            }))
      ).data
    )
  },
  async get(branchUuid: string | null, uuid: string) {
    return PersonnelModel.personnel.parse(
      (
        await (branchUuid === null
          ? api.get<unknown>(`/personnel/${uuid}`)
          : branchApi.get<unknown>(`/personnel/${uuid}`, { branchUuid }))
      ).data
    )
  },
  /**
   * Company-scoped candidates for assignment: only active individual contacts
   * whose current ledger is already shared with this organization. Never the
   * global contact directory.
   */
  async contacts(input: PageQuery) {
    return PersonnelModel.contactOptions.parse(
      (
        await api.get<unknown>('/personnel/contacts/', {
          params: pageParams(input),
        })
      ).data
    )
  },
  async create(branchUuid: string, body: PersonnelCreate) {
    return PersonnelModel.personnel.parse(
      (
        await branchApi.post<unknown>(
          '/personnel/',
          PersonnelModel.create.parse(body),
          {
            branchUuid,
          }
        )
      ).data
    )
  },
  async setActive(branchUuid: string, uuid: string, body: PersonnelPatch) {
    return PersonnelModel.personnel.parse(
      (
        await branchApi.patch<unknown>(
          `/personnel/${uuid}`,
          PersonnelModel.patch.parse(body),
          { branchUuid }
        )
      ).data
    )
  },
  /**
   * Branch move. Branch-context routes send their verified branch header and
   * the company context reads the organization directly; the backend keeps the
   * personnel UUID, ledger and transfer history.
   */
  async transfer(
    branchUuid: string | null,
    uuid: string,
    body: PersonnelTransferInput
  ) {
    const parsed = PersonnelModel.transferInput.parse(body)
    return PersonnelModel.personnel.parse(
      (
        await (branchUuid === null
          ? api.post<unknown>(`/personnel/${uuid}/transfer/`, parsed)
          : branchApi.post<unknown>(`/personnel/${uuid}/transfer/`, parsed, {
              branchUuid,
            }))
      ).data
    )
  },
  async transfers(
    branchUuid: string | null,
    uuid: string,
    input: { page: number; pageSize?: number }
  ) {
    const limit = input.pageSize ?? PAGE_SIZE
    const params = { limit, offset: input.page * limit }
    return PersonnelModel.transferList.parse(
      (
        await (branchUuid === null
          ? api.get<unknown>(`/personnel/${uuid}/transfers/`, { params })
          : branchApi.get<unknown>(`/personnel/${uuid}/transfers/`, {
              branchUuid,
              params,
            }))
      ).data
    )
  },
}
