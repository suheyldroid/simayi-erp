import { Prisma } from "../../../../prisma/generated/prisma/client";
import createError from "http-errors";
import { prisma } from "@/lib/prisma";
import { ContactsService } from "../../contacts/service";
import { FinanceFormatter } from "../formatter";
import { adminLedgerSelect, ledgerKind } from "../model";
import { FinanceService } from "../service";
import type { AdminBranch, AdminFinanceModel, AdminSupplier } from "./model";

const staleVersion =
  "The account was updated by someone else. Reload and try again.";

/** Maximum characters a contact display name may contribute to a ledger name. */
const LEDGER_NAME_LENGTH = 100;

/** A ledger name is display text only; the contact identity stays untouched. */
function ledgerName(displayName: string): string {
  const characters = Array.from(displayName);
  return characters.length > LEDGER_NAME_LENGTH
    ? characters.slice(0, LEDGER_NAME_LENGTH).join("")
    : displayName;
}

const supplierSelect = {
  uuid: true,
  name: true,
  active: true,
  organizationId: true,
  organization: { select: { name: true } },
  contactIdentity: { select: { uuid: true, displayName: true } },
  currentLedger: { select: { uuid: true, name: true } },
} satisfies Prisma.SupplierSelect;

type SupplierRecord = Prisma.SupplierGetPayload<{
  select: typeof supplierSelect;
}>;

/**
 * Platform-administrator finance administration: global contact identities,
 * ledger metadata and company links. It never reads balances, transaction
 * history or another company's financial data.
 */
export abstract class AdminFinanceService {
  private static presentSupplier(row: SupplierRecord): AdminSupplier {
    return {
      uuid: row.uuid,
      name: row.name,
      active: row.active,
      organizationId: row.organizationId,
      organizationName: row.organization.name,
      contactUuid: row.contactIdentity?.uuid ?? null,
      contactName: row.contactIdentity?.displayName ?? null,
      currentLedgerUuid: row.currentLedger?.uuid ?? null,
      currentLedgerName: row.currentLedger?.name ?? null,
    };
  }

  private static async organizationIds(
    db: Prisma.TransactionClient,
    ids: readonly string[],
  ): Promise<{ id: string }[]> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    const rows = await db.organization.findMany({
      where: { id: { in: unique } },
      select: { id: true },
    });
    if (rows.length !== unique.length)
      throw new createError.UnprocessableEntity(
        "One or more organizations were not found",
      );
    return unique.map((id) => ({ id }));
  }

  static async index(
    query: AdminFinanceModel["query"],
  ): Promise<AdminFinanceModel["ledgerList"]> {
    const search = query.search?.trim();
    const where: Prisma.LedgerWhereInput = search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            {
              ownerContact: {
                displayName: { contains: search, mode: "insensitive" },
              },
            },
            {
              ownerBranch: {
                is: { name: { contains: search, mode: "insensitive" } },
              },
            },
          ],
        }
      : {};
    const [rows, total] = await prisma.$transaction([
      prisma.ledger.findMany({
        where,
        select: adminLedgerSelect,
        orderBy: [{ kind: "asc" }, { name: "asc" }, { id: "asc" }],
        take: query.limit,
        skip: query.offset,
      }),
      prisma.ledger.count({ where }),
    ]);
    return {
      items: rows.map((row) => FinanceFormatter.toAdminLedger(row)),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  static async show(uuid: string): Promise<AdminFinanceModel["ledger"]> {
    const row = await prisma.ledger.findUnique({
      where: { uuid },
      select: adminLedgerSelect,
    });
    if (!row) throw new createError.NotFound("Ledger was not found");
    return FinanceFormatter.toAdminLedger(row);
  }

  /**
   * Creates one ledger. A current account belongs to one global contact and may
   * be shared with companies; a cash or bank account belongs to exactly one
   * company or branch and is never shared.
   */
  static async store(
    body: AdminFinanceModel["createBody"],
  ): Promise<AdminFinanceModel["ledger"]> {
    return FinanceService.write(async (db) => {
      let ownerContactId: number | null = null;
      let ownerOrganizationId: string | null = null;
      let ownerBranchId: number | null = null;
      let organizations: { id: string }[] = [];
      if (body.kind === ledgerKind.current) {
        if (body.contactUuid === undefined)
          throw new createError.UnprocessableEntity(
            "A current account must belong to a contact",
          );
        if (
          body.ownerOrganizationId !== undefined ||
          body.ownerBranchUuid !== undefined
        )
          throw new createError.UnprocessableEntity(
            "A contact current account cannot also belong to a company or branch",
          );
        const contact = await ContactsService.resolve(db, body.contactUuid);
        if (!contact.active)
          throw new createError.UnprocessableEntity(
            "An inactive contact cannot own a new current account",
          );
        ownerContactId = contact.id;
        const existing = await db.ledger.findFirst({
          where: {
            ownerContactId,
            kind: ledgerKind.current,
          },
          select: { uuid: true },
        });
        if (existing)
          throw new createError.Conflict(
            "This contact already has a current account",
          );
        organizations = await AdminFinanceService.organizationIds(
          db,
          body.organizationIds ?? [],
        );
      } else {
        if (body.contactUuid !== undefined)
          throw new createError.UnprocessableEntity(
            "A cash or bank account cannot belong to a contact",
          );
        if ((body.organizationIds?.length ?? 0) > 0)
          throw new createError.UnprocessableEntity(
            "Only contact current accounts can be shared with companies",
          );
        if (
          (body.ownerOrganizationId === undefined) ===
          (body.ownerBranchUuid === undefined)
        )
          throw new createError.UnprocessableEntity(
            "A cash or bank account must belong to exactly one company or branch",
          );
        if (body.ownerBranchUuid !== undefined) {
          const branch = await db.branch.findUnique({
            where: { uuid: body.ownerBranchUuid },
            select: { id: true, organizationId: true },
          });
          if (!branch)
            throw new createError.UnprocessableEntity("Branch was not found");
          ownerBranchId = branch.id;
        } else {
          const requestedOrganizationId = body.ownerOrganizationId;
          if (requestedOrganizationId === undefined)
            throw new createError.UnprocessableEntity(
              "A cash or bank account must belong to exactly one company or branch",
            );
          const organization = await db.organization.findUnique({
            where: { id: requestedOrganizationId },
            select: { id: true },
          });
          if (!organization)
            throw new createError.UnprocessableEntity(
              "Organization was not found",
            );
          ownerOrganizationId = organization.id;
        }
      }
      const created = await db.ledger.create({
        data: {
          name: body.name.trim(),
          kind: body.kind,
          ownerContactId,
          ownerOrganizationId,
          ownerBranchId,
          ...(organizations.length > 0
            ? { organizations: { connect: organizations } }
            : {}),
        },
        select: adminLedgerSelect,
      });
      return FinanceFormatter.toAdminLedger(created);
    });
  }

  /**
   * Updates metadata only. The owner is immutable once chosen, so
   * history can never be reclassified. Company links are additive: removing a
   * company would erase its historical read access, so deactivation is the
   * supported way to stop new use.
   */
  static async update(
    uuid: string,
    body: AdminFinanceModel["patchBody"],
  ): Promise<AdminFinanceModel["ledger"]> {
    return FinanceService.write(async (db) => {
      const existing = await db.ledger.findUnique({
        where: { uuid },
        select: adminLedgerSelect,
      });
      if (!existing) throw new createError.NotFound("Ledger was not found");
      if (existing.version !== body.version)
        throw new createError.Conflict(staleVersion);
      let organizations: { id: string }[] | null = null;
      if (body.organizationIds !== undefined) {
        if (
          existing.kind !== ledgerKind.current &&
          body.organizationIds.length > 0
        )
          throw new createError.UnprocessableEntity(
            "Only contact current accounts can be shared with companies",
          );
        organizations =
          existing.kind === ledgerKind.current
            ? await AdminFinanceService.organizationIds(
                db,
                body.organizationIds,
              )
            : [];
      }
      const updated = await db.ledger.update({
        where: { id: existing.id },
        data: {
          name: body.name === undefined ? undefined : body.name.trim(),
          active: body.active,
          version: { increment: 1 },
          ...(organizations !== null && organizations.length > 0
            ? { organizations: { connect: organizations } }
            : {}),
        },
        select: adminLedgerSelect,
      });
      return FinanceFormatter.toAdminLedger(updated);
    });
  }

  /** Native companies for assignment; never financial data. */
  static async organizations(
    query: AdminFinanceModel["query"],
  ): Promise<AdminFinanceModel["organizationList"]> {
    const search = query.search?.trim();
    const where: Prisma.OrganizationWhereInput = search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { slug: { contains: search, mode: "insensitive" } },
          ],
        }
      : {};
    const [rows, total] = await prisma.$transaction([
      prisma.organization.findMany({
        where,
        select: { id: true, name: true, slug: true },
        orderBy: { name: "asc" },
        take: query.limit,
        skip: query.offset,
      }),
      prisma.organization.count({ where }),
    ]);
    return { items: rows, total, limit: query.limit, offset: query.offset };
  }

  /** Supplier linking state for the administration selectors. */
  static async suppliers(
    query: AdminFinanceModel["supplierQuery"],
  ): Promise<AdminFinanceModel["supplierList"]> {
    const search = query.search?.trim();
    const where: Prisma.SupplierWhereInput = {
      ...(query.organizationId === undefined
        ? {}
        : { organizationId: query.organizationId }),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              {
                contactIdentity: {
                  is: {
                    displayName: { contains: search, mode: "insensitive" },
                  },
                },
              },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.supplier.findMany({
        where,
        select: supplierSelect,
        orderBy: { name: "asc" },
        take: query.limit,
        skip: query.offset,
      }),
      prisma.supplier.count({ where }),
    ]);
    return {
      items: rows.map((row) => AdminFinanceService.presentSupplier(row)),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  /** Branch choices for branch-owned ledgers; metadata only. */
  static async branches(
    query: AdminFinanceModel["branchQuery"],
  ): Promise<AdminFinanceModel["branchList"]> {
    const search = query.search?.trim();
    const where: Prisma.BranchWhereInput = {
      ...(query.organizationId === undefined
        ? {}
        : { organizationId: query.organizationId }),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              {
                organization: {
                  is: {
                    name: { contains: search, mode: "insensitive" },
                  },
                },
              },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.branch.findMany({
        where,
        select: {
          uuid: true,
          name: true,
          active: true,
          organizationId: true,
          organization: { select: { name: true } },
        },
        orderBy: [
          { organization: { name: "asc" } },
          { name: "asc" },
          { id: "asc" },
        ],
        take: query.limit,
        skip: query.offset,
      }),
      prisma.branch.count({ where }),
    ]);
    const items: AdminBranch[] = rows.map((row) => ({
      uuid: row.uuid,
      name: row.name,
      active: row.active,
      organizationId: row.organizationId,
      organizationName: row.organization.name,
    }));
    return { items, total, limit: query.limit, offset: query.offset };
  }

  /**
   * Links one supplier to a global contact and assigns the contact's current
   * account, creating it and sharing it with the supplier's company when needed.
   * Past transactions keep their supplier reference and are never rewritten.
   */
  static async updateSupplier(
    uuid: string,
    body: AdminFinanceModel["supplierPatch"],
  ): Promise<AdminSupplier> {
    return FinanceService.write(async (db) => {
      const supplier = await db.supplier.findFirst({
        where: { uuid },
        select: {
          id: true,
          organizationId: true,
          contactId: true,
          currentLedgerId: true,
        },
      });
      if (!supplier) throw new createError.NotFound("Supplier was not found");
      const contact = await ContactsService.resolve(db, body.contactUuid);
      if (!contact.active)
        throw new createError.UnprocessableEntity(
          "An inactive contact cannot be linked to a supplier",
        );
      // An order reservation or invoice draft can predate the first account
      // link. Only replacing an existing contact splits its financial history.
      if (supplier.contactId !== null && supplier.contactId !== contact.id) {
        const [transactions, reservations, invoices] = await Promise.all([
          db.transaction.count({
            where: {
              organizationId: supplier.organizationId,
              supplierId: supplier.id,
            },
          }),
          db.purchaseReservation.count({
            where: {
              organizationId: supplier.organizationId,
              supplierId: supplier.id,
            },
          }),
          db.invoice.count({
            where: {
              organizationId: supplier.organizationId,
              supplierId: supplier.id,
            },
          }),
        ]);
        if (transactions > 0 || reservations > 0 || invoices > 0)
          throw new createError.Conflict(
            "This supplier has finance history and cannot be relinked to another contact; keep the recorded contact current account",
          );
      }
      let ledger = await db.ledger.findFirst({
        where: {
          ownerContactId: contact.id,
          kind: ledgerKind.current,
        },
        select: { id: true, active: true },
      });
      if (ledger === null) {
        ledger = await db.ledger.create({
          data: {
            name: ledgerName(contact.displayName),
            kind: ledgerKind.current,
            ownerContactId: contact.id,
            organizations: { connect: { id: supplier.organizationId } },
          },
          select: { id: true, active: true },
        });
      } else {
        if (!ledger.active)
          throw new createError.UnprocessableEntity(
            "The contact current account is inactive; a platform administrator must reactivate it first",
          );
        await db.ledger.update({
          where: { id: ledger.id },
          data: { organizations: { connect: { id: supplier.organizationId } } },
        });
      }
      const updated = await db.supplier.update({
        where: {
          organizationId_id: {
            organizationId: supplier.organizationId,
            id: supplier.id,
          },
        },
        data: { contactId: contact.id, currentLedgerId: ledger.id },
        select: supplierSelect,
      });
      return AdminFinanceService.presentSupplier(updated);
    });
  }
}
