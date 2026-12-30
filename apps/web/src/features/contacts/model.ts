import { z } from 'zod'
import { t } from '@/lib/i18n'
import { resourceUuid } from '@/lib/resource-uuid'

const paging = {
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
}

const contactKind = z.enum(['individual', 'business'])

const contact = z.object({
  uuid: resourceUuid,
  kind: contactKind.nullable(),
  displayName: z.string(),
  legalName: z.string(),
  taxId: z.string(),
  phone: z.string(),
  email: z.string(),
  active: z.boolean(),
  version: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const ContactsModel = {
  contact,
  list: z.object({ items: z.array(contact), ...paging }),
  create: z.object({
    kind: contactKind,
    displayName: z.string().trim().min(1).max(200),
    legalName: z.string().trim().max(200).optional(),
    taxId: z.string().trim().max(50).optional(),
    phone: z.string().trim().max(50).optional(),
    email: z.string().trim().max(254).optional(),
  }),
  patch: z.object({
    version: z.number().int().nonnegative(),
    kind: contactKind.optional(),
    displayName: z.string().trim().min(1).max(200).optional(),
    legalName: z.string().trim().max(200).optional(),
    taxId: z.string().trim().max(50).optional(),
    phone: z.string().trim().max(50).optional(),
    email: z.string().trim().max(254).optional(),
    active: z.boolean().optional(),
  }),
}

export type Contact = z.infer<typeof contact>
export type ContactKind = z.infer<typeof contactKind>
export type ContactCreate = z.infer<typeof ContactsModel.create>
export type ContactPatch = z.infer<typeof ContactsModel.patch>

export function contactKindLabel(kind: ContactKind | null): string {
  if (kind === null) return t('global:contacts.kind.unknown')
  return t(`global:contacts.kind.${kind}`)
}
