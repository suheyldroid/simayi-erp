import { t, type UnwrapSchema } from "elysia";
import type { Prisma } from "../../../prisma/generated/prisma/client";
import { AssetPlain } from "../../../prisma/generated/typebox/Asset";
import { AssetAssignmentPlain } from "../../../prisma/generated/typebox/AssetAssignment";
import { AssetMovementPlain } from "../../../prisma/generated/typebox/AssetMovement";
import { AssetStockPlain } from "../../../prisma/generated/typebox/AssetStock";
import { BranchPlain } from "../../../prisma/generated/typebox/Branch";
import { ContactPlain } from "../../../prisma/generated/typebox/Contact";
import { PersonnelPlain } from "../../../prisma/generated/typebox/Personnel";
import { UserPlain } from "../../../prisma/generated/typebox/User";
import { pageQuery, resourceParams, resourceUuid } from "@/lib/dto";

const name = {
  ...AssetPlain.properties.name,
  minLength: 1,
  maxLength: 120,
  pattern: "\\S",
};

const description = {
  ...AssetPlain.properties.description,
  maxLength: 500,
};

const version = {
  ...AssetPlain.properties.version,
  minimum: 0,
};

const fieldKey = t.String({
  minLength: 1,
  maxLength: 40,
  pattern: "^[A-Za-z0-9][A-Za-z0-9_-]*$",
});

const fieldLabel = t.String({ maxLength: 120 });

const fieldType = t.Union([
  t.Literal("text"),
  t.Literal("number"),
  t.Literal("date"),
  t.Literal("select"),
]);

const fieldMode = t.Union([t.Literal("variant"), t.Literal("identity")]);

/** One configurable catalog field; identity fields are always required. */
const fieldDefinition = t.Object(
  {
    key: fieldKey,
    label: fieldLabel,
    type: fieldType,
    mode: fieldMode,
    required: t.Boolean(),
    options: t.Array(t.String({ maxLength: 100 })),
    active: t.Boolean(),
  },
  { additionalProperties: false },
);

const fields = t.Array(fieldDefinition, { maxItems: 8 });

const values = t.Record(t.String(), t.String({ maxLength: 100 }));

const quantity = t.Integer({ minimum: 1, maximum: 2147483647 });

const note = t.String({ maxLength: 500 });

const mutation = t.Object(
  { uuid: resourceUuid },
  { additionalProperties: false },
);

const asset = t.Object(
  {
    uuid: resourceUuid,
    name,
    description,
    fields,
    version,
    hasStock: t.Boolean(),
  },
  { additionalProperties: false },
);

const branchSummary = t.Object(
  {
    uuid: resourceUuid,
    name: { ...BranchPlain.properties.name, maxLength: 100 },
  },
  { additionalProperties: false },
);

const stock = t.Object(
  {
    uuid: resourceUuid,
    branch: branchSummary,
    values,
    available: AssetStockPlain.properties.available,
  },
  { additionalProperties: false },
);

const assetSummary = t.Object(
  {
    uuid: resourceUuid,
    name,
    fields,
  },
  { additionalProperties: false },
);

const stockSummary = t.Object(
  {
    uuid: resourceUuid,
    values,
  },
  { additionalProperties: false },
);

const personnelSummary = t.Object(
  {
    uuid: resourceUuid,
    name: {
      ...ContactPlain.properties.displayName,
      minLength: 1,
      maxLength: 200,
    },
    active: PersonnelPlain.properties.active,
  },
  { additionalProperties: false },
);

const assignment = t.Object(
  {
    uuid: resourceUuid,
    asset: assetSummary,
    stock: stockSummary,
    personnel: personnelSummary,
    branch: branchSummary,
    quantity: AssetAssignmentPlain.properties.quantity,
    remaining: AssetAssignmentPlain.properties.remaining,
    createdAt: AssetAssignmentPlain.properties.createdAt,
  },
  { additionalProperties: false },
);

const movementKind = t.Union([
  t.Literal("intake"),
  t.Literal("issue"),
  t.Literal("return"),
  t.Literal("lost"),
  t.Literal("damaged"),
]);

const movement = t.Object(
  {
    uuid: resourceUuid,
    kind: movementKind,
    stock: stockSummary,
    branch: branchSummary,
    personnel: t.Nullable(personnelSummary),
    quantity: AssetMovementPlain.properties.quantity,
    note: AssetMovementPlain.properties.note,
    createdById: AssetMovementPlain.properties.createdById,
    createdByName: t.Nullable(UserPlain.properties.name),
    createdAt: AssetMovementPlain.properties.createdAt,
  },
  { additionalProperties: false },
);

const pagingProperties = {
  limit: pageQuery.properties.limit,
  offset: pageQuery.properties.offset,
};

const pagedQuery = t.Object(pagingProperties);

/** Presentation columns aligned with catalog responses and formatter. */
export const assetColumns = {
  id: true,
  uuid: true,
  name: true,
  description: true,
  fields: true,
  version: true,
  _count: { select: { stocks: true } },
} satisfies Prisma.AssetSelect;

export type AssetRecord = Prisma.AssetGetPayload<{
  select: typeof assetColumns;
}>;

export const stockColumns = {
  uuid: true,
  values: true,
  available: true,
  branch: { select: { uuid: true, name: true } },
} satisfies Prisma.AssetStockSelect;

export type StockRecord = Prisma.AssetStockGetPayload<{
  select: typeof stockColumns;
}>;

export const assignmentColumns = {
  uuid: true,
  quantity: true,
  remaining: true,
  createdAt: true,
  stock: {
    select: {
      uuid: true,
      values: true,
      asset: { select: { uuid: true, name: true, fields: true } },
    },
  },
  personnel: {
    select: {
      uuid: true,
      active: true,
      contact: { select: { displayName: true } },
    },
  },
  branch: { select: { uuid: true, name: true } },
} satisfies Prisma.AssetAssignmentSelect;

export type AssignmentRecord = Prisma.AssetAssignmentGetPayload<{
  select: typeof assignmentColumns;
}>;

export const movementColumns = {
  uuid: true,
  kind: true,
  quantity: true,
  note: true,
  createdById: true,
  createdAt: true,
  stock: { select: { uuid: true, values: true } },
  branch: { select: { uuid: true, name: true } },
  assignment: {
    select: {
      personnel: {
        select: {
          uuid: true,
          active: true,
          contact: { select: { displayName: true } },
        },
      },
    },
  },
} satisfies Prisma.AssetMovementSelect;

export type MovementRecord = Prisma.AssetMovementGetPayload<{
  select: typeof movementColumns;
}>;

export const AssetsModel = {
  params: resourceParams,
  fieldDefinition,
  values,
  catalogQuery: pageQuery,
  stockQuery: pagedQuery,
  assignmentsQuery: t.Object({
    ...pagingProperties,
    assetUuid: t.Optional(resourceUuid),
    personnelUuid: t.Optional(resourceUuid),
  }),
  movementsQuery: pagedQuery,
  asset,
  stock,
  assignment,
  movement,
  mutation,
  storeBody: t.Object(
    {
      name,
      description: t.Optional(description),
      fields: t.Optional(fields),
    },
    { additionalProperties: false },
  ),
  updateBody: t.Object(
    {
      name: t.Optional(name),
      description: t.Optional(description),
      fields: t.Optional(fields),
      version,
    },
    { additionalProperties: false },
  ),
  intakeBody: t.Object(
    {
      values,
      quantity,
      note: t.Optional(note),
    },
    { additionalProperties: false },
  ),
  issueBody: t.Object(
    {
      stockUuid: resourceUuid,
      personnelUuid: resourceUuid,
      quantity,
      note: t.Optional(note),
    },
    { additionalProperties: false },
  ),
  closeBody: t.Object(
    {
      quantity,
      kind: t.Union([
        t.Literal("return"),
        t.Literal("lost"),
        t.Literal("damaged"),
      ]),
      note: t.Optional(note),
    },
    { additionalProperties: false },
  ),
  list: t.Object({
    items: t.Array(asset),
    total: t.Integer(),
    limit: t.Integer(),
    offset: t.Integer(),
  }),
  stockList: t.Object({
    items: t.Array(stock),
    total: t.Integer(),
    limit: t.Integer(),
    offset: t.Integer(),
  }),
  assignmentList: t.Object({
    items: t.Array(assignment),
    total: t.Integer(),
    limit: t.Integer(),
    offset: t.Integer(),
  }),
  movementList: t.Object({
    items: t.Array(movement),
    total: t.Integer(),
    limit: t.Integer(),
    offset: t.Integer(),
  }),
} as const;

export type AssetsModel = {
  [K in keyof typeof AssetsModel]: UnwrapSchema<(typeof AssetsModel)[K]>;
};
