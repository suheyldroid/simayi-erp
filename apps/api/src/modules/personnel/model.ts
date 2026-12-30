import { t, type UnwrapSchema } from "elysia";
import type { Prisma } from "../../../prisma/generated/prisma/client";
import { BranchPlain } from "../../../prisma/generated/typebox/Branch";
import { ContactPlain } from "../../../prisma/generated/typebox/Contact";
import { LedgerPlain } from "../../../prisma/generated/typebox/Ledger";
import { PersonnelPlain } from "../../../prisma/generated/typebox/Personnel";
import { PersonnelTransferPlain } from "../../../prisma/generated/typebox/PersonnelTransfer";
import { pageQuery, resourceParams, resourceUuid } from "@/lib/dto";

const displayName = {
  ...ContactPlain.properties.displayName,
  minLength: 1,
  maxLength: 200,
  pattern: "\\S",
};

const phone = {
  ...ContactPlain.properties.phone,
  maxLength: 50,
};

const email = {
  ...ContactPlain.properties.email,
  maxLength: 254,
};

const version = {
  ...PersonnelPlain.properties.version,
  minimum: 0,
};

/**
 * Presentation columns. `id` and `ledgerId` stay internal; the balance is not
 * stored and is always the company's posted signed total for the ledger.
 */
export const personnelColumns = {
  id: true,
  uuid: true,
  active: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  ledgerId: true,
  contact: {
    select: { uuid: true, displayName: true, phone: true, email: true },
  },
  branch: { select: { uuid: true, name: true, active: true } },
  ledger: {
    select: { uuid: true, name: true, active: true },
  },
} satisfies Prisma.PersonnelSelect;

export type PersonnelRecord = Prisma.PersonnelGetPayload<{
  select: typeof personnelColumns;
}>;

export const transferColumns = {
  uuid: true,
  date: true,
  note: true,
  createdById: true,
  fromBranch: { select: { uuid: true, name: true, active: true } },
  toBranch: { select: { uuid: true, name: true, active: true } },
  createdBy: { select: { name: true } },
} satisfies Prisma.PersonnelTransferSelect;

export type TransferRecord = Prisma.PersonnelTransferGetPayload<{
  select: typeof transferColumns;
}>;

const contact = t.Object(
  {
    uuid: resourceUuid,
    displayName,
    phone,
    email,
  },
  { additionalProperties: false },
);

const branch = t.Object(
  {
    uuid: resourceUuid,
    name: { ...BranchPlain.properties.name, maxLength: 100 },
    active: BranchPlain.properties.active,
  },
  { additionalProperties: false },
);

const ledger = t.Object(
  {
    uuid: resourceUuid,
    name: { ...LedgerPlain.properties.name, maxLength: 100 },
    active: LedgerPlain.properties.active,
    /** This company's posted debits minus credits on the shared account. */
    balance: t.String(),
  },
  { additionalProperties: false },
);

const transferDate = t.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" });

const transfer = t.Object(
  {
    uuid: resourceUuid,
    fromBranch: branch,
    toBranch: branch,
    date: transferDate,
    note: { ...PersonnelTransferPlain.properties.note, maxLength: 500 },
    createdById: PersonnelTransferPlain.properties.createdById,
    createdByName: t.Nullable(t.String()),
  },
  { additionalProperties: false },
);

const personnel = t.Object(
  {
    uuid: resourceUuid,
    active: PersonnelPlain.properties.active,
    version,
    createdAt: PersonnelPlain.properties.createdAt,
    updatedAt: PersonnelPlain.properties.updatedAt,
    contact,
    branch,
    ledger,
  },
  { additionalProperties: false },
);

/** One company-accessible individual contact the create sheet may select. */
const candidate = t.Object(
  {
    uuid: resourceUuid,
    displayName,
    phone,
    email,
  },
  { additionalProperties: false },
);

const newContact = t.Object(
  {
    displayName,
    phone: t.Optional(phone),
    email: t.Optional(email),
  },
  { additionalProperties: false },
);

export const PersonnelModel = {
  params: resourceParams,
  query: pageQuery,
  listQuery: t.Object({
    ...pageQuery.properties,
    active: t.Optional(
      t.Union([t.Boolean(), t.Literal("true"), t.Literal("false")]),
    ),
  }),
  personnel,
  candidate,
  /** Exactly one of an existing accessible contact or a new individual. */
  storeBody: t.Union([
    t.Object({ contactUuid: resourceUuid }, { additionalProperties: false }),
    t.Object({ contact: newContact }, { additionalProperties: false }),
  ]),
  patchBody: t.Object(
    {
      version,
      active: PersonnelPlain.properties.active,
    },
    { additionalProperties: false },
  ),
  transferBody: t.Object(
    {
      version,
      toBranchUuid: resourceUuid,
      date: t.Optional(transferDate),
      note: t.Optional(t.String({ maxLength: 500 })),
    },
    { additionalProperties: false },
  ),
  transfersQuery: t.Object({
    limit: pageQuery.properties.limit,
    offset: pageQuery.properties.offset,
  }),
  transfer,
  list: t.Object({
    items: t.Array(personnel),
    total: t.Integer(),
    limit: t.Integer(),
    offset: t.Integer(),
  }),
  transferList: t.Object({
    items: t.Array(transfer),
    total: t.Integer(),
    limit: t.Integer(),
    offset: t.Integer(),
  }),
  candidateList: t.Object({
    items: t.Array(candidate),
    total: t.Integer(),
    limit: t.Integer(),
    offset: t.Integer(),
  }),
} as const;
export type PersonnelModel = {
  [K in keyof typeof PersonnelModel]: UnwrapSchema<(typeof PersonnelModel)[K]>;
};
