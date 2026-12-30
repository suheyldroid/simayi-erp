import { z } from 'zod'
import { resourceUuid } from '@/lib/resource-uuid'

const paging = {
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
}

const adminLedger = z.object({
  uuid: resourceUuid,
  name: z.string(),
  kind: z.enum([
    'current',
    'cash',
    'bank',
    'income',
    'expense',
    'purchase',
    'legacy',
    'deposit_paid',
    'deposit_held',
  ]),
  active: z.boolean(),
  version: z.number().int().nonnegative(),
  organizationIds: z.array(z.string()),
  ownerOrganizationId: z.string().nullable(),
  ownerBranchUuid: resourceUuid.nullable(),
  ownerBranchName: z.string().nullable(),
  contactUuid: resourceUuid.nullable(),
  contactName: z.string().nullable(),
})

const adminOrganization = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
})

const adminBranch = z.object({
  uuid: resourceUuid,
  name: z.string(),
  active: z.boolean(),
  organizationId: z.string(),
  organizationName: z.string(),
})

const adminSupplier = z.object({
  uuid: resourceUuid,
  name: z.string(),
  active: z.boolean(),
  organizationId: z.string(),
  organizationName: z.string(),
  contactUuid: resourceUuid.nullable(),
  contactName: z.string().nullable(),
  currentLedgerUuid: resourceUuid.nullable(),
  currentLedgerName: z.string().nullable(),
})

export const FinanceAdminModel = {
  ledger: adminLedger,
  ledgerList: z.object({ items: z.array(adminLedger), ...paging }),
  organizationList: z.object({
    items: z.array(adminOrganization),
    ...paging,
  }),
  branchList: z.object({ items: z.array(adminBranch), ...paging }),
  supplierList: z.object({ items: z.array(adminSupplier), ...paging }),
  supplier: adminSupplier,
  createLedger: z.object({
    name: z.string().trim().min(1).max(100),
    kind: z.enum(['current', 'cash', 'bank']),
    contactUuid: resourceUuid.optional(),
    ownerOrganizationId: z.string().max(64).optional(),
    ownerBranchUuid: resourceUuid.optional(),
    organizationIds: z.array(z.string().max(64)).optional(),
  }),
  patchLedger: z.object({
    version: z.number().int().nonnegative(),
    name: z.string().trim().min(1).max(100).optional(),
    active: z.boolean().optional(),
    organizationIds: z.array(z.string().max(64)).optional(),
  }),
  linkSupplier: z.object({
    contactUuid: resourceUuid,
  }),
}

export type AdminLedger = z.infer<typeof adminLedger>
export type AdminOrganization = z.infer<typeof adminOrganization>
export type AdminBranch = z.infer<typeof adminBranch>
export type AdminSupplier = z.infer<typeof adminSupplier>
export type AdminLedgerCreate = z.infer<typeof FinanceAdminModel.createLedger>
export type AdminLedgerPatch = z.infer<typeof FinanceAdminModel.patchLedger>
