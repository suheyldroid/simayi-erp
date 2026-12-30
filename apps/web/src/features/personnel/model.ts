import { z } from 'zod'
import { resourceUuid } from '@/lib/resource-uuid'

const paging = {
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
}

const contact = z.object({
  uuid: resourceUuid,
  displayName: z.string(),
  phone: z.string(),
  email: z.string(),
})

const branch = z.object({
  uuid: resourceUuid,
  name: z.string(),
  active: z.boolean(),
})

const ledger = z.object({
  uuid: resourceUuid,
  name: z.string(),
  active: z.boolean(),
  balance: z.string(),
})

const personnel = z.object({
  uuid: resourceUuid,
  active: z.boolean(),
  version: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
  contact,
  branch,
  ledger,
})

/**
 * Inline individual contact. Names are not identity: the backend never merges
 * by name, phone or e-mail, so the client never assumes an existing match.
 */
const newContact = z.strictObject({
  displayName: z.string().trim().min(1).max(200),
  phone: z.string().trim().max(50).optional(),
  email: z.string().trim().max(254).optional(),
})

/** Exactly one of an existing accessible contact or a new individual one. */
const create = z.union([
  z.strictObject({ contactUuid: resourceUuid }),
  z.strictObject({ contact: newContact }),
])

/** Assignment lifecycle only; branch moves use the separate transfer route. */
const patch = z.strictObject({
  version: z.number().int().nonnegative(),
  active: z.boolean(),
})

const transferDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

const transfer = z.object({
  uuid: resourceUuid,
  fromBranch: branch,
  toBranch: branch,
  date: transferDate,
  note: z.string().max(500),
  createdById: z.string().nullable(),
  createdByName: z
    .string()
    .nullish()
    .transform((value) => value ?? null),
})

const transferInput = z.strictObject({
  version: z.number().int().nonnegative(),
  toBranchUuid: resourceUuid,
  date: transferDate.optional(),
  note: z.string().trim().max(500).optional(),
})

export const PersonnelModel = {
  personnel,
  list: z.object({ items: z.array(personnel), ...paging }),
  contactOptions: z.object({ items: z.array(contact), ...paging }),
  newContact,
  create,
  patch,
  transfer,
  transferList: z.object({ items: z.array(transfer), ...paging }),
  transferInput,
}

export type Personnel = z.infer<typeof personnel>
export type PersonnelContact = z.infer<typeof contact>
export type PersonnelLedger = z.infer<typeof ledger>
export type PersonnelCreate = z.infer<typeof create>
export type PersonnelNewContact = z.infer<typeof newContact>
export type PersonnelPatch = z.infer<typeof patch>
export type PersonnelTransfer = z.infer<typeof transfer>
export type PersonnelTransferInput = z.infer<typeof transferInput>
export type PersonnelTransferList = z.infer<typeof PersonnelModel.transferList>
