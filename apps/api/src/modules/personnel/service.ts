import { Prisma } from "../../../prisma/generated/prisma/client";
import createError from "http-errors";
import { CatalogService } from "@/lib/catalog";
import { Decimal } from "@/lib/decimal";
import { prisma } from "@/lib/prisma";
import type { TenantActor } from "@/lib/tenant";
import { BranchesService } from "../branches/service";
import { ledgerKind } from "../finance/model";
import { FinanceService } from "../finance/service";
import { PersonnelFormatter } from "./formatter";
import { personnelColumns, type PersonnelModel } from "./model";

type Database = Prisma.TransactionClient | typeof prisma;

/** The contact a new assignment links to; only these fields are needed. */
type PersonnelContact = { id: number; displayName: string };

/** Maximum characters a contact display name may contribute to a ledger name. */
const LEDGER_NAME_LENGTH = 100;

const staleMessage =
  "The personnel assignment was updated by someone else. Reload and try again.";

/** A ledger name is display text only; the contact identity stays untouched. */
function ledgerName(displayName: string): string {
  const characters = Array.from(displayName);
  return characters.length > LEDGER_NAME_LENGTH
    ? characters.slice(0, LEDGER_NAME_LENGTH).join("")
    : displayName;
}

/**
 * Personnel assignments inside the verified company. A personnel record is
 * not an account and carries no HR/payroll data: it links one active branch to
 * an individual global contact and that contact's current account. The same
 * contact can be assigned in several branches or companies and keeps one
 * shared current account, whose balance is always read for the acting company
 * only. Reads never create contacts, ledgers or assignments; writes require an
 * active branch and reuse `FinanceService`'s advisory lock and balance helpers.
 */
export abstract class PersonnelService {
  static async index(
    actor: TenantActor,
    query: PersonnelModel["listQuery"],
  ): Promise<PersonnelModel["list"]> {
    const organizationId = actor.organizationId;
    const search = query.search?.trim();
    const active = CatalogService.flag(query.active);
    const where: Prisma.PersonnelWhereInput = {
      organizationId,
      ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
      ...(active === undefined ? {} : { active }),
      ...(search
        ? {
            OR: [
              {
                contact: {
                  displayName: { contains: search, mode: "insensitive" },
                },
              },
              {
                branch: { name: { contains: search, mode: "insensitive" } },
              },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.personnel.findMany({
        where,
        select: personnelColumns,
        orderBy: [{ contact: { displayName: "asc" } }, { id: "asc" }],
        take: query.limit,
        skip: query.offset,
      }),
      prisma.personnel.count({ where }),
    ]);
    const balances = await FinanceService.balances(
      prisma,
      organizationId,
      rows.map((row) => row.ledgerId),
    );
    return {
      items: rows.map((row) =>
        PersonnelFormatter.toPersonnel(
          row,
          (balances.get(row.ledgerId) ?? new Decimal(0)).toString(),
        ),
      ),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  static async show(
    actor: TenantActor,
    uuid: string,
  ): Promise<PersonnelModel["personnel"]> {
    const row = await prisma.personnel.findFirst({
      where: {
        organizationId: actor.organizationId,
        uuid,
        ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
      },
      select: personnelColumns,
    });
    if (!row) throw new createError.NotFound("Personnel was not found");
    const balance = await FinanceService.balance(
      prisma,
      actor.organizationId,
      row.ledgerId,
    );
    return PersonnelFormatter.toPersonnel(row, balance.toString());
  }

  /**
   * Company-accessible individual contacts for the create sheet. The listing is
   * tenant-scoped and has no platform-administrator gate; inactive contacts and
   * contacts whose current account is not shared with this company stay out.
   */
  static async contactIndex(
    actor: TenantActor,
    query: PersonnelModel["query"],
  ): Promise<PersonnelModel["candidateList"]> {
    const search = query.search?.trim();
    const where: Prisma.ContactWhereInput = {
      active: true,
      kind: "individual",
      AND: [
        // The same company scope the create path enforces: a shared current
        // account or an existing assignment here, never a global lookup.
        {
          OR: [
            {
              currentLedgers: {
                some: {
                  kind: ledgerKind.current,
                  active: true,
                  organizations: { some: { id: actor.organizationId } },
                },
              },
            },
            { personnel: { some: { organizationId: actor.organizationId } } },
          ],
        },
        ...(search
          ? [
              {
                OR: [
                  {
                    displayName: { contains: search, mode: "insensitive" },
                  },
                  { phone: { contains: search, mode: "insensitive" } },
                  { email: { contains: search, mode: "insensitive" } },
                ],
              } satisfies Prisma.ContactWhereInput,
            ]
          : []),
      ],
    };
    const [rows, total] = await prisma.$transaction([
      prisma.contact.findMany({
        where,
        select: {
          uuid: true,
          displayName: true,
          phone: true,
          email: true,
        },
        orderBy: [{ displayName: "asc" }, { id: "asc" }],
        take: query.limit,
        skip: query.offset,
      }),
      prisma.contact.count({ where }),
    ]);
    return {
      items: rows,
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  /**
   * One assignment: active branch lifecycle guard first, then the finance
   * advisory lock, the contact and its current account, and finally the
   * personnel row. Every step is in the same transaction, so a rejected contact
   * or account leaves no contact, ledger share or assignment behind.
   */
  static async store(
    actor: TenantActor,
    body: PersonnelModel["storeBody"],
  ): Promise<PersonnelModel["personnel"]> {
    return prisma.$transaction(
      async (db) => {
        const branch = await BranchesService.requireActor(db, actor, {
          active: true,
        });
        await FinanceService.lock(db);
        const contact =
          "contactUuid" in body
            ? await PersonnelService.resolveContact(
                db,
                actor.organizationId,
                body.contactUuid,
              )
            : await PersonnelService.createContact(db, body.contact);
        const duplicate = await db.personnel.findFirst({
          where: {
            organizationId: actor.organizationId,
            branchId: branch.branchId,
            contactId: contact.id,
          },
          select: { uuid: true },
        });
        if (duplicate)
          throw new createError.Conflict(
            "This contact is already assigned to the selected branch",
          );
        const ledger = await PersonnelService.currentLedger(
          db,
          actor.organizationId,
          contact,
        );
        const row = await db.personnel.create({
          data: {
            organizationId: actor.organizationId,
            branchId: branch.branchId,
            contactId: contact.id,
            ledgerId: ledger.id,
          },
          select: personnelColumns,
        });
        const balance = await FinanceService.balance(
          db,
          actor.organizationId,
          row.ledgerId,
        );
        return PersonnelFormatter.toPersonnel(row, balance.toString());
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        timeout: 20000,
      },
    );
  }

  /**
   * Assignment activation only. The branch must be active and match the
   * record, `version` is the optimistic guard, and the shared contact and
   * ledger are never touched: deactivating an assignment keeps its history and
   * account usable by other assignments.
   */
  static async update(
    actor: TenantActor,
    uuid: string,
    body: PersonnelModel["patchBody"],
  ): Promise<PersonnelModel["personnel"]> {
    return prisma.$transaction(
      async (db) => {
        const branch = await BranchesService.requireActor(db, actor, {
          active: true,
        });
        const existing = await db.personnel.findFirst({
          where: {
            organizationId: actor.organizationId,
            branchId: branch.branchId,
            uuid,
          },
          select: personnelColumns,
        });
        if (!existing)
          throw new createError.NotFound("Personnel was not found");
        if (existing.version !== body.version)
          throw new createError.Conflict(staleMessage);
        const saved = await db.personnel.updateMany({
          where: { id: existing.id, version: body.version },
          data: { active: body.active, version: { increment: 1 } },
        });
        if (saved.count !== 1) throw new createError.Conflict(staleMessage);
        const row = await db.personnel.findFirst({
          where: { id: existing.id },
          select: personnelColumns,
        });
        if (!row) throw new createError.NotFound("Personnel was not found");
        const balance = await FinanceService.balance(
          db,
          actor.organizationId,
          row.ledgerId,
        );
        return PersonnelFormatter.toPersonnel(row, balance.toString());
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        timeout: 20000,
      },
    );
  }

  /**
   * An existing contact is resolvable only inside the company's accessible
   * scope. Unknown, foreign-company and unshared contacts share one 404; only
   * a visible contact is checked for the individual kind and active state.
   */
  private static async resolveContact(
    db: Database,
    organizationId: string,
    uuid: string,
  ): Promise<PersonnelContact> {
    const row = await db.contact.findFirst({
      where: {
        uuid,
        OR: [
          {
            currentLedgers: {
              some: {
                kind: ledgerKind.current,
                active: true,
                organizations: { some: { id: organizationId } },
              },
            },
          },
          { personnel: { some: { organizationId } } },
        ],
      },
      select: { id: true, displayName: true, kind: true, active: true },
    });
    if (!row) throw new createError.NotFound("Contact was not found");
    if (!row.active)
      throw new createError.UnprocessableEntity(
        "An inactive contact cannot be assigned as personnel",
      );
    if (row.kind !== "individual")
      throw new createError.UnprocessableEntity(
        "Personnel must be an individual contact",
      );
    return { id: row.id, displayName: row.displayName };
  }

  /**
   * Narrow personnel-only exception to global contact administration: the
   * create sheet may introduce one new individual identity. No name, phone or
   * email is ever matched against an existing contact, so two people with the
   * same details stay distinct unless the operator picks an existing contact.
   */
  private static async createContact(
    db: Prisma.TransactionClient,
    body: Extract<PersonnelModel["storeBody"], { contact: unknown }>["contact"],
  ): Promise<PersonnelContact> {
    return db.contact.create({
      data: {
        kind: "individual",
        displayName: CatalogService.required(body.displayName),
        phone: body.phone?.trim() ?? "",
        email: body.email?.trim() ?? "",
      },
      select: { id: true, displayName: true },
    });
  }

  /**
   * Reuses the contact's current account, sharing it with this company when
   * needed. A missing account is created once; an existing inactive one is
   * rejected instead of duplicated or silently reactivated. The finance
   * advisory lock and the unique current account index prevent a second
   * `current` ledger for the same contact.
   */
  private static async currentLedger(
    db: Prisma.TransactionClient,
    organizationId: string,
    contact: PersonnelContact,
  ): Promise<{ id: number }> {
    const existing = await db.ledger.findFirst({
      where: {
        ownerContactId: contact.id,
        kind: ledgerKind.current,
      },
      select: {
        id: true,
        active: true,
        organizations: { select: { id: true } },
      },
    });
    if (existing === null)
      return db.ledger.create({
        data: {
          name: ledgerName(contact.displayName),
          kind: ledgerKind.current,
          ownerContactId: contact.id,
          organizations: { connect: { id: organizationId } },
        },
        select: { id: true },
      });
    if (!existing.active)
      throw new createError.UnprocessableEntity(
        "The contact current account is inactive; a platform administrator must reactivate it before personnel can reuse it",
      );
    if (
      !existing.organizations.some(
        (organization) => organization.id === organizationId,
      )
    )
      await db.ledger.update({
        where: { id: existing.id },
        data: { organizations: { connect: { id: organizationId } } },
      });
    return { id: existing.id };
  }
}
