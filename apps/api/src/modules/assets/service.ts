import { createHash } from "node:crypto";
import { Prisma } from "../../../prisma/generated/prisma/client";
import createError from "http-errors";
import { CatalogService } from "@/lib/catalog";
import { prisma } from "@/lib/prisma";
import type { TenantActor } from "@/lib/tenant";
import { BranchesService } from "../branches/service";
import { AssetsFormatter } from "./formatter";
import {
  assetColumns,
  assignmentColumns,
  movementColumns,
  stockColumns,
  type AssetsModel,
  type AssignmentRecord,
} from "./model";

const MAX_FIELDS = 8;
const MAX_KEY_LENGTH = 40;
const MAX_LABEL_LENGTH = 120;
const MAX_VALUE_LENGTH = 100;
const MAX_OPTION_LENGTH = 100;
const MAX_NOTE_LENGTH = 500;
const MAX_INT = 2147483647;

const FIELD_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const DECIMAL = /^-?\d+(?:\.\d+)?$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const staleMessage =
  "The asset was updated by someone else. Reload and try again.";

type AssetField = AssetsModel["fieldDefinition"];
type AssetValues = AssetsModel["values"];

function isUnique(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

function invalidField(message: string, field: string) {
  return Object.assign(new createError.UnprocessableEntity(message), {
    apiCode: "ASSET_FIELD_INVALID",
    details: { field },
  });
}

/**
 * Company asset catalog plus branch-scoped inventory, custody assignments and
 * movement history. Catalog writes serialize on the organization advisory
 * lock; operational writes first take the shared branch lifecycle lock and
 * then the organization asset lock, so closing a branch and asset writes never
 * race. An asset row itself is shared by every branch of the company.
 */
export abstract class AssetsService {
  /** Serializes every asset write inside the organization namespace 814210. */
  static async lock(
    db: Prisma.TransactionClient,
    organizationId: string,
  ): Promise<void> {
    // pg_advisory_xact_lock returns void; execute it without a result row.
    await db.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(814210::int, hashtext(${organizationId}))`,
    );
  }

  static async index(
    actor: TenantActor,
    query: AssetsModel["catalogQuery"],
  ): Promise<AssetsModel["list"]> {
    const organizationId = actor.organizationId;
    const search = query.search?.trim();
    const where: Prisma.AssetWhereInput = {
      organizationId,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { description: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.asset.findMany({
        where,
        select: assetColumns,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: query.limit,
        skip: query.offset,
      }),
      prisma.asset.count({ where }),
    ]);
    return {
      items: rows.map((row) => AssetsFormatter.toAsset(row)),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  static async show(
    actor: TenantActor,
    uuid: string,
  ): Promise<AssetsModel["asset"]> {
    const row = await prisma.asset.findFirst({
      where: { organizationId: actor.organizationId, uuid },
      select: assetColumns,
    });
    if (!row) throw new createError.NotFound("Asset was not found");
    return AssetsFormatter.toAsset(row);
  }

  static async store(
    actor: TenantActor,
    body: AssetsModel["storeBody"],
  ): Promise<AssetsModel["asset"]> {
    const name = AssetsService.requiredName(body.name);
    const description = AssetsService.description(body.description ?? "");
    const fields = AssetsService.validateFields(body.fields ?? [], null, false);
    return prisma.$transaction(
      async (db) => {
        await AssetsService.lock(db, actor.organizationId);
        const row = await db.asset.create({
          data: {
            organizationId: actor.organizationId,
            name,
            description,
            fields: fields as unknown as Prisma.InputJsonValue,
            version: 0,
          },
          select: assetColumns,
        });
        return AssetsFormatter.toAsset(row);
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        timeout: 20000,
      },
    );
  }

  static async update(
    actor: TenantActor,
    uuid: string,
    body: AssetsModel["updateBody"],
  ): Promise<AssetsModel["asset"]> {
    if (
      body.name === undefined &&
      body.description === undefined &&
      body.fields === undefined
    )
      throw new createError.UnprocessableEntity("No asset change supplied");
    return prisma.$transaction(
      async (db) => {
        await AssetsService.lock(db, actor.organizationId);
        const existing = await db.asset.findFirst({
          where: { organizationId: actor.organizationId, uuid },
          select: assetColumns,
        });
        if (!existing) throw new createError.NotFound("Asset was not found");
        if (existing.version !== body.version)
          throw new createError.Conflict(staleMessage);
        const hasStock = existing._count.stocks > 0;
        const existingFields = AssetsService.parseFields(existing.fields);
        const name =
          body.name === undefined
            ? existing.name
            : AssetsService.requiredName(body.name);
        const description =
          body.description === undefined
            ? existing.description
            : AssetsService.description(body.description);
        const fields =
          body.fields === undefined
            ? existingFields
            : AssetsService.validateFields(
                body.fields,
                existingFields,
                hasStock,
              );
        const saved = await db.asset.updateMany({
          where: {
            id: existing.id,
            organizationId: actor.organizationId,
            version: body.version,
          },
          data: {
            name,
            description,
            fields: fields as unknown as Prisma.InputJsonValue,
            version: { increment: 1 },
          },
        });
        if (saved.count !== 1) throw new createError.Conflict(staleMessage);
        const row = await db.asset.findFirst({
          where: { id: existing.id, organizationId: actor.organizationId },
          select: assetColumns,
        });
        if (!row)
          throw new createError.InternalServerError(
            "Asset disappeared during update",
          );
        return AssetsFormatter.toAsset(row);
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        timeout: 20000,
      },
    );
  }

  static async stockIndex(
    actor: TenantActor,
    uuid: string,
    query: AssetsModel["stockQuery"],
  ): Promise<AssetsModel["stockList"]> {
    const organizationId = actor.organizationId;
    const asset = await prisma.asset.findFirst({
      where: { organizationId, uuid },
      select: { id: true },
    });
    if (!asset) throw new createError.NotFound("Asset was not found");
    const where: Prisma.AssetStockWhereInput = {
      organizationId,
      assetId: asset.id,
      ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.assetStock.findMany({
        where,
        select: stockColumns,
        orderBy: [{ branch: { name: "asc" } }, { id: "asc" }],
        take: query.limit,
        skip: query.offset,
      }),
      prisma.assetStock.count({ where }),
    ]);
    return {
      items: rows.map((row) => AssetsFormatter.toStock(row)),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  static async intake(
    actor: TenantActor,
    uuid: string,
    body: AssetsModel["intakeBody"],
  ): Promise<AssetsModel["mutation"]> {
    const quantity = AssetsService.positiveQuantity(body.quantity);
    const note = AssetsService.note(body.note, false);
    const organizationId = actor.organizationId;
    return prisma.$transaction(
      async (db) => {
        const branch = await BranchesService.requireActor(db, actor, {
          active: true,
        });
        await AssetsService.lock(db, organizationId);
        const asset = await db.asset.findFirst({
          where: { organizationId, uuid },
          select: { id: true, fields: true },
        });
        if (!asset) throw new createError.NotFound("Asset was not found");
        const fields = AssetsService.parseFields(asset.fields);
        const normalized = AssetsService.normalizeValues(fields, body.values);
        const hasIdentity = normalized.identities.length > 0;
        if (hasIdentity && quantity !== 1)
          throw new createError.UnprocessableEntity(
            "Assets with identity fields are received one unit at a time",
          );
        const variantKey = AssetsService.variantKey(normalized.values);
        const stock = hasIdentity
          ? await AssetsService.receiveIdentity(
              db,
              organizationId,
              asset.id,
              branch.branchId,
              normalized.identities,
              normalized.values,
              variantKey,
            )
          : await AssetsService.receiveVariant(
              db,
              organizationId,
              asset.id,
              branch.branchId,
              normalized.values,
              variantKey,
              quantity,
            );
        await db.assetMovement.create({
          data: {
            organizationId,
            branchId: branch.branchId,
            stockId: stock.id,
            kind: "intake",
            quantity,
            note,
            createdById: actor.userId,
          },
        });
        return { uuid: stock.uuid };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        timeout: 20000,
      },
    );
  }

  static async issue(
    actor: TenantActor,
    uuid: string,
    body: AssetsModel["issueBody"],
  ): Promise<AssetsModel["mutation"]> {
    const quantity = AssetsService.positiveQuantity(body.quantity);
    const note = AssetsService.note(body.note, false);
    const organizationId = actor.organizationId;
    return prisma.$transaction(
      async (db) => {
        const branch = await BranchesService.requireActor(db, actor, {
          active: true,
        });
        await AssetsService.lock(db, organizationId);
        const asset = await db.asset.findFirst({
          where: { organizationId, uuid },
          select: { id: true },
        });
        if (!asset) throw new createError.NotFound("Asset was not found");
        const stock = await db.assetStock.findFirst({
          where: {
            organizationId,
            assetId: asset.id,
            branchId: branch.branchId,
            uuid: body.stockUuid,
          },
          select: { id: true, available: true },
        });
        if (!stock)
          throw new createError.NotFound(
            "Asset stock was not found in the selected branch",
          );
        // Shared row lock serializes against personnel deactivation without
        // coupling asset writes to the personnel service.
        const personnelRows = await db.$queryRaw<
          Array<{ id: number; active: boolean }>
        >(Prisma.sql`
          SELECT "id", "active"
          FROM "personnel"
          WHERE "organization_id" = ${organizationId}
            AND "branch_id" = ${branch.branchId}
            AND "uuid" = CAST(${body.personnelUuid} AS uuid)
          FOR SHARE
        `);
        const personnel = personnelRows[0];
        if (!personnel)
          throw new createError.NotFound(
            "Personnel was not found in the selected branch",
          );
        if (!personnel.active)
          throw new createError.UnprocessableEntity(
            "Inactive personnel cannot receive assets",
          );
        if (stock.available < quantity)
          throw new createError.UnprocessableEntity(
            "Insufficient available stock",
          );
        const changed = await db.assetStock.updateMany({
          where: {
            id: stock.id,
            organizationId,
            branchId: branch.branchId,
            available: { gte: quantity },
          },
          data: { available: { decrement: quantity } },
        });
        if (changed.count !== 1)
          throw new createError.UnprocessableEntity(
            "Insufficient available stock",
          );
        const assignment = await db.assetAssignment.create({
          data: {
            organizationId,
            branchId: branch.branchId,
            stockId: stock.id,
            personnelId: personnel.id,
            quantity,
            remaining: quantity,
          },
          select: { id: true, uuid: true },
        });
        await db.assetMovement.create({
          data: {
            organizationId,
            branchId: branch.branchId,
            stockId: stock.id,
            assignmentId: assignment.id,
            kind: "issue",
            quantity,
            note,
            createdById: actor.userId,
          },
        });
        return { uuid: assignment.uuid };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        timeout: 20000,
      },
    );
  }

  static async assignmentIndex(
    actor: TenantActor,
    query: AssetsModel["assignmentsQuery"],
  ): Promise<AssetsModel["assignmentList"]> {
    const organizationId = actor.organizationId;
    const where: Prisma.AssetAssignmentWhereInput = {
      organizationId,
      ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
      ...(query.assetUuid === undefined
        ? {}
        : {
            stock: {
              organizationId,
              asset: { organizationId, uuid: query.assetUuid },
            },
          }),
      ...(query.personnelUuid === undefined
        ? {}
        : {
            personnel: {
              organizationId,
              uuid: query.personnelUuid,
            },
          }),
    };
    const openWhere: Prisma.AssetAssignmentWhereInput = {
      ...where,
      remaining: { gt: 0 },
    };
    const closedWhere: Prisma.AssetAssignmentWhereInput = {
      ...where,
      remaining: 0,
    };
    return prisma.$transaction(
      async (db) => {
        const [total, openTotal] = await Promise.all([
          db.assetAssignment.count({ where }),
          db.assetAssignment.count({ where: openWhere }),
        ]);
        const page = (
          filter: Prisma.AssetAssignmentWhereInput,
          take: number,
          skip: number,
        ) =>
          db.assetAssignment.findMany({
            where: filter,
            select: assignmentColumns,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take,
            skip,
          });
        const rows: AssignmentRecord[] =
          query.offset < openTotal
            ? await page(openWhere, query.limit, query.offset)
            : [];
        if (rows.length < query.limit && query.offset + rows.length < total)
          rows.push(
            ...(await page(
              closedWhere,
              query.limit - rows.length,
              Math.max(0, query.offset - openTotal),
            )),
          );
        return {
          items: rows.map(AssetsFormatter.toAssignment),
          total,
          limit: query.limit,
          offset: query.offset,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  static async close(
    actor: TenantActor,
    uuid: string,
    body: AssetsModel["closeBody"],
  ): Promise<AssetsModel["mutation"]> {
    const quantity = AssetsService.positiveQuantity(body.quantity);
    const note = AssetsService.note(
      body.note,
      body.kind === "lost" || body.kind === "damaged",
    );
    const organizationId = actor.organizationId;
    return prisma.$transaction(
      async (db) => {
        let branchId: number;
        if (actor.branchId === null) {
          // Company context closes custody across branches; the assignment's
          // original custody branch is resolved and locked first.
          const located = await db.assetAssignment.findFirst({
            where: { organizationId, uuid },
            select: { branch: { select: { uuid: true } } },
          });
          if (!located)
            throw new createError.NotFound("Asset assignment was not found");
          const branch = await BranchesService.requireByUuid(
            db,
            organizationId,
            located.branch.uuid,
            { active: true, lock: "shared" },
          );
          branchId = branch.id;
        } else {
          const branch = await BranchesService.requireActor(db, actor, {
            active: true,
          });
          branchId = branch.branchId;
        }
        await AssetsService.lock(db, organizationId);
        const assignment = await db.assetAssignment.findFirst({
          where: {
            organizationId,
            branchId,
            uuid,
          },
          select: {
            id: true,
            uuid: true,
            stockId: true,
            remaining: true,
          },
        });
        if (!assignment)
          throw new createError.NotFound(
            actor.branchId === null
              ? "Asset assignment was not found"
              : "Asset assignment was not found in the selected branch",
          );
        if (assignment.remaining <= 0)
          throw new createError.UnprocessableEntity(
            "This asset assignment is already closed",
          );
        if (quantity > assignment.remaining)
          throw new createError.UnprocessableEntity(
            "Quantity exceeds the outstanding assigned quantity",
          );
        const changed = await db.assetAssignment.updateMany({
          where: {
            id: assignment.id,
            organizationId,
            branchId,
            remaining: { gte: quantity },
          },
          data: { remaining: { decrement: quantity } },
        });
        if (changed.count !== 1)
          throw new createError.Conflict(
            "The asset assignment changed concurrently. Reload and try again.",
          );
        if (body.kind === "return")
          await db.assetStock.update({
            where: {
              organizationId_branchId_id: {
                organizationId,
                branchId,
                id: assignment.stockId,
              },
            },
            data: { available: { increment: quantity } },
          });
        await db.assetMovement.create({
          data: {
            organizationId,
            branchId,
            stockId: assignment.stockId,
            assignmentId: assignment.id,
            kind: body.kind,
            quantity,
            note,
            createdById: actor.userId,
          },
        });
        return { uuid: assignment.uuid };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        timeout: 20000,
      },
    );
  }

  static async movementIndex(
    actor: TenantActor,
    uuid: string,
    query: AssetsModel["movementsQuery"],
  ): Promise<AssetsModel["movementList"]> {
    const organizationId = actor.organizationId;
    const asset = await prisma.asset.findFirst({
      where: { organizationId, uuid },
      select: { id: true },
    });
    if (!asset) throw new createError.NotFound("Asset was not found");
    const where: Prisma.AssetMovementWhereInput = {
      organizationId,
      stock: { organizationId, assetId: asset.id },
      ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.assetMovement.findMany({
        where,
        select: movementColumns,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: query.limit,
        skip: query.offset,
      }),
      prisma.assetMovement.count({ where }),
    ]);
    const authorIds = [...new Set(rows.map((row) => row.createdById))];
    const authors =
      authorIds.length === 0
        ? []
        : await prisma.user.findMany({
            where: {
              id: { in: authorIds },
              members: { some: { organizationId } },
            },
            select: { id: true, name: true },
          });
    const authorNames = new Map(authors.map(({ id, name }) => [id, name]));
    return {
      items: rows.map((row) =>
        AssetsFormatter.toMovement(
          row,
          authorNames.get(row.createdById) ?? null,
        ),
      ),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  private static requiredName(value: string): string {
    const name = CatalogService.required(value);
    if (name.length > 120)
      throw new createError.UnprocessableEntity(
        "Asset name cannot exceed 120 characters",
      );
    return name;
  }

  private static description(value: string): string {
    const description = value.trim();
    if (description.length > 500)
      throw new createError.UnprocessableEntity(
        "Asset description cannot exceed 500 characters",
      );
    return description;
  }

  private static positiveQuantity(value: number): number {
    if (!Number.isInteger(value) || value < 1 || value > MAX_INT)
      throw new createError.UnprocessableEntity(
        "Quantity must be a positive integer",
      );
    return value;
  }

  private static note(value: string | undefined, required: boolean): string {
    const note = (value ?? "").trim();
    if (note.length > MAX_NOTE_LENGTH)
      throw new createError.UnprocessableEntity(
        "Note cannot exceed 500 characters",
      );
    if (required && note === "")
      throw new createError.UnprocessableEntity(
        "A note is required when an asset is lost or damaged",
      );
    return note;
  }

  private static parseFields(value: Prisma.JsonValue): AssetField[] {
    if (!Array.isArray(value))
      throw new createError.InternalServerError("Invalid asset fields");
    return value as unknown as AssetField[];
  }

  private static readValues(value: Prisma.JsonValue): AssetValues {
    if (value === null || typeof value !== "object" || Array.isArray(value))
      throw new createError.InternalServerError("Invalid asset values");
    const result: AssetValues = {};
    for (const [key, item] of Object.entries(value)) {
      if (typeof item !== "string")
        throw new createError.InternalServerError("Invalid asset values");
      result[key] = item;
    }
    return result;
  }

  private static normalizeOptions(
    type: AssetField["type"],
    options: string[],
  ): string[] {
    if (type !== "select") return [];
    const seen = new Set<string>();
    const normalized: string[] = [];
    for (const raw of options) {
      const option = raw.trim();
      if (option === "")
        throw new createError.UnprocessableEntity(
          "Select options cannot be empty",
        );
      if (option.length > MAX_OPTION_LENGTH)
        throw new createError.UnprocessableEntity(
          "Select options cannot exceed 100 characters",
        );
      if (seen.has(option)) continue;
      seen.add(option);
      normalized.push(option);
    }
    if (normalized.length === 0)
      throw new createError.UnprocessableEntity(
        "A select field needs at least one option",
      );
    return normalized;
  }

  private static mergeOptions(existing: string[], added: string[]): string[] {
    const merged = [...existing];
    const seen = new Set(existing);
    for (const option of added) {
      if (seen.has(option)) continue;
      seen.add(option);
      merged.push(option);
    }
    return merged;
  }

  private static validateFields(
    input: AssetField[],
    existing: AssetField[] | null,
    hasStock: boolean,
  ): AssetField[] {
    if (input.length > MAX_FIELDS)
      throw new createError.UnprocessableEntity(
        "An asset can define at most 8 fields",
      );
    const seen = new Set<string>();
    const normalized: AssetField[] = [];
    for (const field of input) {
      const key = field.key.trim();
      if (key.length > MAX_KEY_LENGTH || !FIELD_KEY.test(key))
        throw new createError.UnprocessableEntity(
          "Field key must be an ASCII slug of at most 40 characters",
        );
      if (seen.has(key))
        throw new createError.UnprocessableEntity("Field keys must be unique");
      seen.add(key);
      const label = CatalogService.required(field.label);
      if (label.length > MAX_LABEL_LENGTH)
        throw new createError.UnprocessableEntity(
          "Field label cannot exceed 120 characters",
        );
      const options = AssetsService.normalizeOptions(
        field.type,
        field.options ?? [],
      );
      if (field.mode === "identity" && (!field.required || !field.active))
        throw new createError.UnprocessableEntity(
          "Identity fields must be active and required",
        );
      normalized.push({
        key,
        label,
        type: field.type,
        mode: field.mode,
        required: field.required,
        options,
        active: field.active,
      });
    }
    if (existing === null) return normalized;
    const oldByKey = new Map(existing.map((field) => [field.key, field]));
    if (!hasStock) {
      return normalized.map((field) => {
        const old = oldByKey.get(field.key);
        if (old && old.type === "select" && field.type === "select")
          return {
            ...field,
            options: AssetsService.mergeOptions(
              old.options ?? [],
              field.options,
            ),
          };
        return field;
      });
    }
    for (const old of existing) {
      if (!seen.has(old.key))
        throw new createError.UnprocessableEntity(
          "Existing fields cannot be removed after stock has been received",
        );
    }
    return normalized.map((field) => {
      const old = oldByKey.get(field.key);
      if (!old) {
        if (field.mode === "identity")
          throw new createError.UnprocessableEntity(
            "Identity fields cannot be added after stock has been received",
          );
        if (field.required)
          throw new createError.UnprocessableEntity(
            "Required fields cannot be added after stock has been received",
          );
        return field;
      }
      if (
        field.type !== old.type ||
        field.mode !== old.mode ||
        field.required !== old.required
      )
        throw new createError.UnprocessableEntity(
          "Field type, mode and required cannot change after stock has been received",
        );
      if (old.mode === "identity" && field.active !== old.active)
        throw new createError.UnprocessableEntity(
          "Identity field activation cannot change after stock has been received",
        );
      return {
        ...field,
        options:
          field.type === "select"
            ? AssetsService.mergeOptions(old.options ?? [], field.options)
            : [],
      };
    });
  }

  private static normalizeValues(
    fields: AssetField[],
    raw: AssetValues,
  ): {
    values: AssetValues;
    identities: Array<{ fieldKey: string; value: string }>;
  } {
    const byKey = new Map(fields.map((field) => [field.key, field]));
    const normalized: AssetValues = Object.create(null) as AssetValues;
    for (const [key, rawValue] of Object.entries(raw)) {
      const field = byKey.get(key);
      if (!field) throw invalidField("Unknown asset field", key);
      if (!field.active)
        throw invalidField("Asset field is inactive", field.label);
      let value = rawValue.trim();
      if (value === "") continue;
      if (value.length > MAX_VALUE_LENGTH)
        throw invalidField(
          "Asset field cannot exceed 100 characters",
          field.label,
        );
      if (field.type === "number") {
        value = value.replace(",", ".");
        if (!DECIMAL.test(value))
          throw invalidField(
            "Asset field must be a decimal number",
            field.label,
          );
        const negative = value.startsWith("-");
        const [whole = "0", fractional = ""] = (
          negative ? value.slice(1) : value
        ).split(".");
        const integer = whole.replace(/^0+(?=\d)/, "");
        const fraction = fractional.replace(/0+$/, "");
        value = `${negative && (integer !== "0" || fraction) ? "-" : ""}${integer}${fraction ? `.${fraction}` : ""}`;
      }
      if (field.type === "date" && !isIsoDate(value))
        throw invalidField(
          "Asset field must be an ISO date (YYYY-MM-DD)",
          field.label,
        );
      if (field.type === "select" && !field.options.includes(value))
        throw invalidField(
          "Asset field must be one of its configured options",
          field.label,
        );
      normalized[key] = value;
    }
    const identities: Array<{ fieldKey: string; value: string }> = [];
    for (const field of fields) {
      if (!field.active) continue;
      const value = normalized[field.key];
      if (value === undefined) {
        if (field.required || field.mode === "identity")
          throw invalidField("Asset field is required", field.label);
        continue;
      }
      if (field.mode === "identity")
        identities.push({ fieldKey: field.key, value });
    }
    return { values: normalized, identities };
  }

  private static canonicalValues(values: AssetValues): string {
    const sorted: AssetValues = {};
    for (const key of Object.keys(values).sort())
      sorted[key] = values[key] ?? "";
    return JSON.stringify(sorted);
  }

  private static variantKey(values: AssetValues): string {
    return createHash("sha256")
      .update(AssetsService.canonicalValues(values), "utf8")
      .digest("hex");
  }

  private static async receiveIdentity(
    db: Prisma.TransactionClient,
    organizationId: string,
    assetId: number,
    branchId: number,
    identities: Array<{ fieldKey: string; value: string }>,
    values: AssetValues,
    variantKey: string,
  ): Promise<{ id: number; uuid: string }> {
    const duplicate = await db.assetStockIdentity.findFirst({
      where: {
        organizationId,
        assetId,
        OR: identities.map((identity) => ({
          fieldKey: identity.fieldKey,
          value: identity.value,
        })),
      },
      select: { id: true },
    });
    if (duplicate)
      throw new createError.Conflict(
        "An asset with this identity value already exists",
      );
    const existingVariant = await db.assetStock.findUnique({
      where: {
        organizationId_branchId_assetId_variantKey: {
          organizationId,
          branchId,
          assetId,
          variantKey,
        },
      },
      select: { id: true },
    });
    if (existingVariant)
      throw new createError.Conflict(
        "This serialized asset has already been received",
      );
    try {
      const created = await db.assetStock.create({
        data: {
          organizationId,
          assetId,
          branchId,
          values: values as unknown as Prisma.InputJsonValue,
          variantKey,
          available: 1,
        },
        select: { id: true, uuid: true },
      });
      await db.assetStockIdentity.createMany({
        data: identities.map((identity) => ({
          organizationId,
          assetId,
          stockId: created.id,
          fieldKey: identity.fieldKey,
          value: identity.value,
        })),
      });
      return created;
    } catch (error) {
      if (isUnique(error))
        throw new createError.Conflict(
          "An asset with this identity value already exists",
        );
      throw error;
    }
  }

  private static async receiveVariant(
    db: Prisma.TransactionClient,
    organizationId: string,
    assetId: number,
    branchId: number,
    values: AssetValues,
    variantKey: string,
    quantity: number,
  ): Promise<{ id: number; uuid: string }> {
    const existing = await db.assetStock.findUnique({
      where: {
        organizationId_branchId_assetId_variantKey: {
          organizationId,
          branchId,
          assetId,
          variantKey,
        },
      },
      select: { id: true, uuid: true, values: true, available: true },
    });
    if (existing) {
      const stored = AssetsService.readValues(existing.values);
      if (
        AssetsService.canonicalValues(stored) !==
        AssetsService.canonicalValues(values)
      )
        throw new createError.Conflict(
          "Asset stock variant conflict; reload and retry",
        );
      const open = await db.assetAssignment.aggregate({
        where: {
          organizationId,
          branchId,
          stockId: existing.id,
          remaining: { gt: 0 },
        },
        _sum: { remaining: true },
      });
      const outstanding = open._sum.remaining ?? 0;
      if (existing.available + outstanding + quantity > MAX_INT)
        throw new createError.UnprocessableEntity(
          "Asset stock quantity exceeds the supported maximum",
        );
      const updated = await db.assetStock.update({
        where: {
          organizationId_branchId_assetId_variantKey: {
            organizationId,
            branchId,
            assetId,
            variantKey,
          },
        },
        data: { available: { increment: quantity } },
        select: { id: true, uuid: true },
      });
      return updated;
    }
    if (quantity > MAX_INT)
      throw new createError.UnprocessableEntity(
        "Asset stock quantity exceeds the supported maximum",
      );
    try {
      return await db.assetStock.create({
        data: {
          organizationId,
          assetId,
          branchId,
          values: values as unknown as Prisma.InputJsonValue,
          variantKey,
          available: quantity,
        },
        select: { id: true, uuid: true },
      });
    } catch (error) {
      if (isUnique(error))
        throw new createError.Conflict(
          "Asset stock changed concurrently; reload and retry",
        );
      throw error;
    }
  }
}
