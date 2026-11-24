import { Prisma } from "../../../prisma/generated/prisma/client";
import createError from "http-errors";
import { CatalogService } from "@/lib/catalog";
import { prisma } from "@/lib/prisma";
import type { TenantActor } from "@/lib/tenant";
import { BranchesService } from "../branches/service";
import { ItemCategoriesService } from "../item-categories/service";
import { ItemsService } from "../items/service";
import type { RecipesModel } from "../recipes/model";
import { RecipeService } from "../recipes/service";
import { assertWorkbookFile } from "../sales/batches/workbook";
import { SupplierService } from "../supplier/service";
import type { ImportsModel } from "./model";
import { parseWorkbook, type ImportIssue, type SheetReference } from "./parse";
import { buildTemplate, type TemplateReference } from "./template";
import {
  ImportSelectionError,
  resourceSheet,
  selectedResources,
  type ImportResource,
} from "./workbook";

const referenceRowLimit = 1000;

function referenceUuid(
  reference: SheetReference | null,
  local: ReadonlyMap<string, string>,
): string | null {
  if (reference === null) return null;
  if (reference.kind === "uuid") return reference.uuid;
  const uuid = local.get(reference.key);
  if (uuid === undefined)
    throw new createError.UnprocessableEntity(
      "The local key was not found in this workbook",
    );
  return uuid;
}

function targetUuid(
  reference: SheetReference,
  local: ReadonlyMap<string, string>,
): string {
  const uuid = referenceUuid(reference, local);
  if (uuid === null)
    throw new createError.UnprocessableEntity("A value is required");
  return uuid;
}

/**
 * Re-labels a row failure with its worksheet position. The original status and
 * stable API code are preserved; unknown failures keep flowing to the global
 * error plugin so a serialization conflict stays a concurrent-update response.
 */
async function withRow<T>(
  sheet: string,
  row: number,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!createError.isHttpError(error)) throw error;
    const wrapped = createError(error.status, error.message);
    const apiCode =
      "apiCode" in error && typeof error.apiCode === "string"
        ? error.apiCode
        : "IMPORT_ROW_FAILED";
    const details =
      "details" in error && typeof error.details === "object" && error.details
        ? error.details
        : {};
    const issue: ImportIssue = {
      sheet,
      row,
      column: null,
      message: error.message,
    };
    Object.assign(wrapped, {
      apiCode,
      details: { ...details, issues: [issue] },
    });
    throw wrapped;
  }
}

export abstract class ImportService {
  private static selection(raw: string): ImportResource[] {
    try {
      return selectedResources(raw);
    } catch (error) {
      if (error instanceof ImportSelectionError)
        throw new createError.UnprocessableEntity(error.message);
      throw error;
    }
  }

  /** Read-only lookup data bundled with the selected resource sheets. */
  private static async reference(
    actor: TenantActor,
    resources: readonly ImportResource[],
  ): Promise<TemplateReference> {
    const [units, categories, items, recipes] = await Promise.all([
      prisma.unit.findMany({
        where: { active: true },
        select: { uuid: true, code: true, name: true, divisible: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: referenceRowLimit,
      }),
      prisma.partCategory.findMany({
        where: { organizationId: actor.organizationId },
        select: { uuid: true, pathstring: true, structural: true },
        orderBy: [{ pathstring: "asc" }, { id: "asc" }],
        take: referenceRowLimit,
      }),
      prisma.part.findMany({
        where: { organizationId: actor.organizationId, active: true },
        select: {
          uuid: true,
          name: true,
          ipn: true,
          unit: { select: { code: true } },
        },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: referenceRowLimit,
      }),
      prisma.recipe.findMany({
        where: {
          organizationId: actor.organizationId,
          sourceRecipeId: null,
          ...(actor.branchId === null
            ? { branchId: null }
            : { OR: [{ branchId: null }, { branchId: actor.branchId }] }),
        },
        select: {
          uuid: true,
          name: true,
          code: true,
          branchId: true,
          active: true,
        },
        orderBy: [{ name: "asc" }, { uuid: "asc" }],
        take: referenceRowLimit,
      }),
    ]);
    const selected = new Set(resources);
    return {
      units:
        selected.has("items") || selected.has("recipes")
          ? units.map((unit) => [
              unit.uuid,
              unit.code,
              unit.name,
              unit.divisible ? "TRUE" : "FALSE",
            ])
          : [],
      categories:
        selected.has("itemCategories") || selected.has("items")
          ? categories.map((category) => [
              category.uuid,
              category.pathstring,
              category.structural ? "TRUE" : "FALSE",
            ])
          : [],
      items:
        selected.has("items") || selected.has("recipes")
          ? items.map((item) => [
              item.uuid,
              item.name,
              item.ipn ?? "",
              item.unit?.code ?? "",
              "TRUE",
            ])
          : [],
      recipes: selected.has("recipes")
        ? recipes.map((recipe) => [
            recipe.uuid,
            recipe.name,
            recipe.code ?? "",
            recipe.branchId === null ? "company" : "local",
            recipe.active ? "TRUE" : "FALSE",
          ])
        : [],
    };
  }

  static async template(
    actor: TenantActor,
    rawResources: string,
  ): Promise<{ bytes: Buffer; fileName: string }> {
    const resources = ImportService.selection(rawResources);
    const reference = await ImportService.reference(actor, resources);
    return {
      bytes: await buildTemplate(resources, reference),
      fileName: "ice-aktarma-sablonu.xlsx",
    };
  }

  /**
   * Parses and validates the whole workbook first, then creates every record
   * in one serializable transaction. A row failure rolls the transaction back,
   * so a failed upload never leaves a partial set behind.
   */
  static async import(
    actor: TenantActor,
    rawResources: string,
    file: File,
  ): Promise<ImportsModel["result"]> {
    const resources = ImportService.selection(rawResources);
    assertWorkbookFile(file.name, file.size);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const plan = await parseWorkbook(bytes, resources);
    const counts: ImportsModel["result"]["counts"] = {
      itemCategories: 0,
      items: 0,
      recipes: 0,
      suppliers: 0,
      branches: 0,
    };
    await prisma.$transaction(
      async (db) => {
        // Branch lifecycle lock first, then the global catalog order:
        // category 814202, item 814203, recipes 814204.
        if (plan.recipes.length > 0 && actor.branchId !== null)
          await RecipeService.activeBranchId(db, actor);
        if (resources.includes("itemCategories"))
          await CatalogService.lockCategory(db);
        if (resources.includes("items") || resources.includes("recipes"))
          await CatalogService.lockItem(db);
        if (resources.includes("recipes")) await RecipeService.lock(db);

        const itemCategoryUuid = new Map<string, string>();
        for (const category of plan.itemCategories) {
          const created = await withRow(
            resourceSheet.itemCategories,
            category.row,
            () =>
              ItemCategoriesService.create(db, actor, {
                name: category.name,
                description: category.description,
                parentUuid: referenceUuid(category.parent, itemCategoryUuid),
                structural: category.structural,
                defaultKeywords: category.defaultKeywords,
                icon: category.icon,
              }),
          );
          counts.itemCategories += 1;
          if (category.key !== null)
            itemCategoryUuid.set(category.key, created.uuid);
        }

        const itemUuid = new Map<string, string>();
        for (const item of plan.items) {
          const created = await withRow(resourceSheet.items, item.row, () =>
            ItemsService.create(db, actor, {
              name: item.name,
              description: item.description,
              categoryUuid: referenceUuid(item.category, itemCategoryUuid),
              unitUuid: item.unitUuid,
              ipn: item.ipn,
              defaultExpiry: item.defaultExpiry,
              active: item.active,
            }),
          );
          counts.items += 1;
          if (item.key !== null) itemUuid.set(item.key, created.uuid);
        }

        for (const supplier of plan.suppliers) {
          await withRow(resourceSheet.suppliers, supplier.row, () =>
            SupplierService.create(db, actor, {
              name: supplier.name,
              description: supplier.description,
              phone: supplier.phone,
              contact: supplier.contact,
              contactPhone: supplier.contactPhone,
              contactRole: supplier.contactRole,
              taxId: supplier.taxId,
              line1: supplier.line1,
              line2: supplier.line2,
              postalCode: supplier.postalCode,
              postalCity: supplier.postalCity,
              province: supplier.province,
              country: supplier.country,
              shippingNotes: supplier.shippingNotes,
              internalShippingNotes: supplier.internalShippingNotes,
              addressLink: supplier.addressLink,
              active: supplier.active,
            }),
          );
          counts.suppliers += 1;
        }

        for (const branch of plan.branches) {
          await withRow(resourceSheet.branches, branch.row, () =>
            BranchesService.create(db, actor.organizationId, {
              name: branch.name,
              description: branch.description,
            }),
          );
          counts.branches += 1;
        }

        const recipeUuid = new Map<string, string>();
        for (const recipe of plan.recipes) {
          const ingredients: RecipesModel["body"]["ingredients"] =
            recipe.ingredients.map((line) =>
              line.kind === "item"
                ? {
                    kind: "item",
                    itemUuid: targetUuid(line.target, itemUuid),
                    quantity: line.quantity,
                    note: line.note,
                  }
                : {
                    kind: "recipe",
                    recipeUuid: targetUuid(line.target, recipeUuid),
                    quantity: line.quantity,
                    note: line.note,
                  },
            );
          const created = await withRow(resourceSheet.recipes, recipe.row, () =>
            RecipeService.create(db, actor, {
              name: recipe.name,
              code: recipe.code,
              description: recipe.description,
              active: recipe.active,
              sellable: recipe.sellable,
              sellingPrice: recipe.sellingPrice,
              ingredients,
            }),
          );
          counts.recipes += 1;
          recipeUuid.set(recipe.key, created.uuid);
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10_000,
        timeout: 60_000,
      },
    );
    return { counts };
  }
}
