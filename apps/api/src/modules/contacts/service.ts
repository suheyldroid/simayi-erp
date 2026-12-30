import { Prisma } from "../../../prisma/generated/prisma/client";
import createError from "http-errors";
import { CatalogService } from "@/lib/catalog";
import { prisma } from "@/lib/prisma";
import { ContactsFormatter } from "./formatter";
import { contactColumns, type ContactsModel } from "./model";

type Database = Prisma.TransactionClient | typeof prisma;

const staleVersion =
  "The contact was updated by someone else. Reload and try again.";

/** Optional contact text is stored trimmed; an empty value stays `""`. */
function text(value: string | undefined): string | undefined {
  return value === undefined ? undefined : value.trim();
}

/**
 * Global contact identities. They belong to no organization and are managed
 * only by platform administrators; organizations consume them through ledger
 * and supplier links instead of owning or editing them. Contacts are never
 * deleted: deactivation preserves every historical financial reference.
 */
export abstract class ContactsService {
  /**
   * Internal lookup by public UUID for modules that link a contact (supplier
   * identity, current-account ledger ownership). Inactive contacts stay
   * resolvable so historical links keep working.
   */
  static async resolve(
    db: Database,
    uuid: string,
  ): Promise<{
    id: number;
    uuid: string;
    displayName: string;
    kind: string | null;
    active: boolean;
  }> {
    const row = await db.contact.findUnique({
      where: { uuid },
      select: {
        id: true,
        uuid: true,
        displayName: true,
        kind: true,
        active: true,
      },
    });
    if (!row) throw new createError.NotFound("Contact was not found");
    return row;
  }

  static async index(
    query: ContactsModel["query"],
  ): Promise<ContactsModel["list"]> {
    const search = query.search?.trim();
    const where: Prisma.ContactWhereInput = search
      ? {
          OR: [
            { displayName: { contains: search, mode: "insensitive" } },
            { legalName: { contains: search, mode: "insensitive" } },
            { taxId: { contains: search, mode: "insensitive" } },
            { phone: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
          ],
        }
      : {};
    const [rows, total] = await prisma.$transaction([
      prisma.contact.findMany({
        where,
        select: contactColumns,
        orderBy: [{ displayName: "asc" }, { id: "asc" }],
        take: query.limit,
        skip: query.offset,
      }),
      prisma.contact.count({ where }),
    ]);
    return {
      items: rows.map((row) => ContactsFormatter.toContact(row)),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  static async show(uuid: string): Promise<ContactsModel["contact"]> {
    const row = await prisma.contact.findUnique({
      where: { uuid },
      select: contactColumns,
    });
    if (!row) throw new createError.NotFound("Contact was not found");
    return ContactsFormatter.toContact(row);
  }

  static async store(
    body: ContactsModel["body"],
  ): Promise<ContactsModel["contact"]> {
    const row = await prisma.contact.create({
      data: {
        kind: body.kind,
        displayName: CatalogService.required(body.displayName),
        legalName: text(body.legalName) ?? "",
        taxId: text(body.taxId) ?? "",
        phone: text(body.phone) ?? "",
        email: text(body.email) ?? "",
      },
      select: contactColumns,
    });
    return ContactsFormatter.toContact(row);
  }

  static async update(
    uuid: string,
    body: ContactsModel["patch"],
  ): Promise<ContactsModel["contact"]> {
    return prisma.$transaction(async (db) => {
      const existing = await db.contact.findUnique({
        where: { uuid },
        select: { id: true, version: true },
      });
      if (!existing) throw new createError.NotFound("Contact was not found");
      if (body.version !== existing.version)
        throw new createError.Conflict(staleVersion);
      const displayName =
        body.displayName === undefined
          ? undefined
          : CatalogService.required(body.displayName);
      const saved = await db.contact.updateMany({
        where: { id: existing.id, version: existing.version },
        data: {
          ...(body.kind === undefined ? {} : { kind: body.kind }),
          ...(displayName === undefined ? {} : { displayName }),
          ...(body.legalName === undefined
            ? {}
            : { legalName: body.legalName.trim() }),
          ...(body.taxId === undefined ? {} : { taxId: body.taxId.trim() }),
          ...(body.phone === undefined ? {} : { phone: body.phone.trim() }),
          ...(body.email === undefined ? {} : { email: body.email.trim() }),
          ...(body.active === undefined ? {} : { active: body.active }),
          version: { increment: 1 },
        },
      });
      if (saved.count !== 1) throw new createError.Conflict(staleVersion);
      const row = await db.contact.findUnique({
        where: { id: existing.id },
        select: contactColumns,
      });
      if (!row) throw new createError.NotFound("Contact was not found");
      return ContactsFormatter.toContact(row);
    });
  }
}
