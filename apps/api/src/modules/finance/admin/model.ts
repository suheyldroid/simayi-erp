import { t, type UnwrapSchema } from "elysia";
import { LedgerPlain } from "../../../../prisma/generated/typebox/Ledger";
import { pageQuery, resourceParams, resourceUuid } from "@/lib/dto";
import { FinanceModel } from "../model";

const name = {
  ...LedgerPlain.properties.name,
  minLength: 1,
  maxLength: 100,
  pattern: "\\S",
};

/**
 * Administration manages global identities and ledger metadata only. It never
 * returns balances or transaction history.
 */
const organization = t.Object({
  id: t.String(),
  name: t.String(),
  slug: t.String(),
});

const supplier = t.Object({
  uuid: resourceUuid,
  name: t.String({ maxLength: 100 }),
  active: t.Boolean(),
  organizationId: t.String(),
  organizationName: t.String(),
  contactUuid: t.Nullable(resourceUuid),
  contactName: t.Nullable(t.String({ maxLength: 200 })),
  currentLedgerUuid: t.Nullable(resourceUuid),
  currentLedgerName: t.Nullable(t.String({ maxLength: 100 })),
});

export type AdminSupplier = UnwrapSchema<typeof supplier>;

const branch = t.Object({
  uuid: resourceUuid,
  name: t.String({ maxLength: 100 }),
  active: t.Boolean(),
  organizationId: t.String(),
  organizationName: t.String(),
});

export type AdminBranch = UnwrapSchema<typeof branch>;

export const AdminFinanceModel = {
  params: resourceParams,
  query: pageQuery,
  supplierQuery: t.Object({
    ...pageQuery.properties,
    organizationId: t.Optional(t.String({ maxLength: 64 })),
  }),
  branchQuery: t.Object({
    ...pageQuery.properties,
    organizationId: t.Optional(t.String({ maxLength: 64 })),
  }),
  ledger: FinanceModel.adminLedger,
  ledgerList: t.Object({
    items: t.Array(FinanceModel.adminLedger),
    total: t.Integer(),
    limit: t.Integer(),
    offset: t.Integer(),
  }),
  createBody: t.Object(
    {
      name,
      kind: t.Union([
        t.Literal("current"),
        t.Literal("cash"),
        t.Literal("bank"),
      ]),
      contactUuid: t.Optional(resourceUuid),
      ownerOrganizationId: t.Optional(t.String({ maxLength: 64 })),
      ownerBranchUuid: t.Optional(resourceUuid),
      /** Companies allowed to use a contact current account. */
      organizationIds: t.Optional(t.Array(t.String({ maxLength: 64 }))),
    },
    { additionalProperties: false },
  ),
  patchBody: t.Object(
    {
      version: t.Integer({ minimum: 0 }),
      name: t.Optional(name),
      active: t.Optional(LedgerPlain.properties.active),
      /** Additive: an existing company link is historical access, not revoked. */
      organizationIds: t.Optional(t.Array(t.String({ maxLength: 64 }))),
    },
    { additionalProperties: false },
  ),
  organization,
  organizationList: t.Object({
    items: t.Array(organization),
    total: t.Integer(),
    limit: t.Integer(),
    offset: t.Integer(),
  }),
  supplier,
  supplierList: t.Object({
    items: t.Array(supplier),
    total: t.Integer(),
    limit: t.Integer(),
    offset: t.Integer(),
  }),
  supplierPatch: t.Object(
    { contactUuid: resourceUuid },
    { additionalProperties: false },
  ),
  branch,
  branchList: t.Object({
    items: t.Array(branch),
    total: t.Integer(),
    limit: t.Integer(),
    offset: t.Integer(),
  }),
} as const;
export type AdminFinanceModel = {
  [K in keyof typeof AdminFinanceModel]: UnwrapSchema<
    (typeof AdminFinanceModel)[K]
  >;
};
