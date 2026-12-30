import type { Prisma } from "../../../prisma/generated/prisma/client";
import type {
  AssetRecord,
  AssetsModel,
  AssignmentRecord,
  MovementRecord,
  StockRecord,
} from "./model";

const movementKinds: Readonly<Record<string, true>> = {
  intake: true,
  issue: true,
  return: true,
  lost: true,
  damaged: true,
};

function toValues(value: Prisma.JsonValue): Record<string, string> {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid asset values");
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item !== "string") throw new Error("Invalid asset value");
    result[key] = item;
  }
  return result;
}

function toMovementKind(value: string): AssetsModel["movement"]["kind"] {
  if (movementKinds[value] !== true)
    throw new Error(`Unknown asset movement kind ${value}`);
  return value as AssetsModel["movement"]["kind"];
}

export abstract class AssetsFormatter {
  static toAsset(record: AssetRecord): AssetsModel["asset"] {
    return {
      uuid: record.uuid,
      name: record.name,
      description: record.description,
      fields: record.fields as unknown as AssetsModel["fieldDefinition"][],
      version: record.version,
      hasStock: record._count.stocks > 0,
    };
  }

  static toStock(record: StockRecord): AssetsModel["stock"] {
    return {
      uuid: record.uuid,
      branch: record.branch,
      values: toValues(record.values),
      available: record.available,
    };
  }

  static toAssignment(record: AssignmentRecord): AssetsModel["assignment"] {
    return {
      uuid: record.uuid,
      asset: {
        ...record.stock.asset,
        fields: record.stock.asset
          .fields as unknown as AssetsModel["fieldDefinition"][],
      },
      stock: {
        uuid: record.stock.uuid,
        values: toValues(record.stock.values),
      },
      personnel: {
        uuid: record.personnel.uuid,
        name: record.personnel.contact.displayName,
        active: record.personnel.active,
      },
      branch: record.branch,
      quantity: record.quantity,
      remaining: record.remaining,
      createdAt: record.createdAt.toISOString(),
    };
  }

  static toMovement(
    record: MovementRecord,
    createdByName: string | null,
  ): AssetsModel["movement"] {
    const personnel = record.assignment
      ? {
          uuid: record.assignment.personnel.uuid,
          name: record.assignment.personnel.contact.displayName,
          active: record.assignment.personnel.active,
        }
      : null;
    return {
      uuid: record.uuid,
      kind: toMovementKind(record.kind),
      stock: {
        uuid: record.stock.uuid,
        values: toValues(record.stock.values),
      },
      branch: record.branch,
      personnel,
      quantity: record.quantity,
      note: record.note,
      createdById: record.createdById,
      createdByName,
      createdAt: record.createdAt.toISOString(),
    };
  }
}
