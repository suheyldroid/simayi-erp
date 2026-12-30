import { t, type UnwrapSchema } from "elysia";
import type { Prisma } from "../../../prisma/generated/prisma/client";
import { ContactPlain } from "../../../prisma/generated/typebox/Contact";
import { pageQuery, resourceParams, resourceUuid } from "@/lib/dto";

/**
 * A contact is a global identity, not a native account: it can be an
 * individual or a business. `null` is reserved for contacts migrated from
 * supplier history whose legal kind was never recorded; new contacts always
 * carry a known kind and no endpoint can set it back to `null`.
 */
export const contactKind = t.Union([
  t.Literal("individual"),
  t.Literal("business"),
]);

const displayName = {
  ...ContactPlain.properties.displayName,
  minLength: 1,
  maxLength: 200,
  pattern: "\\S",
};

const legalName = {
  ...ContactPlain.properties.legalName,
  maxLength: 200,
};

const taxId = {
  ...ContactPlain.properties.taxId,
  maxLength: 50,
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
  ...ContactPlain.properties.version,
  minimum: 0,
};

/** Presentation columns; the internal integer id never leaves the service. */
export const contactColumns = {
  uuid: true,
  kind: true,
  displayName: true,
  legalName: true,
  taxId: true,
  phone: true,
  email: true,
  active: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ContactSelect;

export type ContactRecord = Prisma.ContactGetPayload<{
  select: typeof contactColumns;
}>;

const contact = t.Object(
  {
    uuid: resourceUuid,
    kind: t.Nullable(contactKind),
    displayName,
    legalName,
    taxId,
    phone,
    email,
    active: ContactPlain.properties.active,
    version,
    createdAt: ContactPlain.properties.createdAt,
    updatedAt: ContactPlain.properties.updatedAt,
  },
  { additionalProperties: false },
);

export const ContactsModel = {
  params: resourceParams,
  query: pageQuery,
  body: t.Object(
    {
      kind: contactKind,
      displayName,
      legalName: t.Optional(legalName),
      taxId: t.Optional(taxId),
      phone: t.Optional(phone),
      email: t.Optional(email),
    },
    { additionalProperties: false },
  ),
  patch: t.Object(
    {
      version,
      kind: t.Optional(contactKind),
      displayName: t.Optional(displayName),
      legalName: t.Optional(legalName),
      taxId: t.Optional(taxId),
      phone: t.Optional(phone),
      email: t.Optional(email),
      active: t.Optional(ContactPlain.properties.active),
    },
    { additionalProperties: false },
  ),
  contact,
  list: t.Object({
    items: t.Array(contact),
    total: t.Integer({ minimum: 0 }),
    limit: t.Integer(),
    offset: t.Integer(),
  }),
} as const;
export type ContactsModel = {
  [K in keyof typeof ContactsModel]: UnwrapSchema<(typeof ContactsModel)[K]>;
};
