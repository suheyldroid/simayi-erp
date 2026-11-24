/**
 * The single workbook contract shared by the template writer and the upload
 * parser. Sheet names, headers and cell meanings exist once here so a
 * generated template can never drift from what the importer accepts.
 */

export const importResourceKeys = [
  "itemCategories",
  "items",
  "recipes",
  "suppliers",
  "branches",
] as const;

export type ImportResource = (typeof importResourceKeys)[number];

/** Canonical resource order; also the dependency-safe creation order. */
export const importResourceOrder: readonly ImportResource[] = [
  "itemCategories",
  "items",
  "suppliers",
  "branches",
  "recipes",
];

export const importSheetNames = {
  instructions: "Instructions",
  itemCategories: "Item Categories",
  items: "Items",
  recipes: "Recipes",
  recipeIngredients: "Recipe Ingredients",
  suppliers: "Suppliers",
  branches: "Branches",
  referenceUnits: "Reference Units",
  referenceCategories: "Reference Item Categories",
  referenceItems: "Reference Items",
  referenceRecipes: "Reference Recipes",
} as const;

/** Read-only lookup sheets; ignored on upload, never imported. */
export const referenceSheetPrefix = "Reference ";

export type ImportColumnKind =
  | "text"
  | "boolean"
  | "integer"
  | "quantity"
  | "price"
  | "reference"
  | "recipeKey";

export type ImportColumn = {
  header: string;
  kind: ImportColumnKind;
  required?: boolean;
  width: number;
};

export const importColumns: Record<ImportResource, readonly ImportColumn[]> = {
  itemCategories: [
    { header: "Key", kind: "text", width: 18 },
    { header: "Name", kind: "text", required: true, width: 30 },
    { header: "Description", kind: "text", width: 40 },
    { header: "Parent", kind: "reference", width: 38 },
    { header: "Structural", kind: "boolean", width: 12 },
    { header: "Default Keywords", kind: "text", width: 30 },
    { header: "Icon", kind: "text", width: 18 },
  ],
  items: [
    { header: "Key", kind: "text", width: 18 },
    { header: "Name", kind: "text", required: true, width: 30 },
    { header: "Description", kind: "text", width: 40 },
    { header: "IPN", kind: "text", width: 20 },
    { header: "Unit UUID", kind: "reference", required: true, width: 38 },
    { header: "Category", kind: "reference", width: 38 },
    { header: "Default Expiry (days)", kind: "integer", width: 20 },
    { header: "Active", kind: "boolean", width: 10 },
  ],
  recipes: [
    { header: "Key", kind: "text", required: true, width: 18 },
    { header: "Name", kind: "text", required: true, width: 30 },
    { header: "Code", kind: "text", width: 20 },
    { header: "Description", kind: "text", width: 40 },
    { header: "Active", kind: "boolean", width: 10 },
    { header: "Sellable", kind: "boolean", width: 10 },
    { header: "Selling Price", kind: "price", width: 18 },
  ],
  suppliers: [
    { header: "Name", kind: "text", required: true, width: 30 },
    { header: "Description", kind: "text", required: true, width: 40 },
    { header: "Phone", kind: "text", width: 18 },
    { header: "Contact", kind: "text", width: 24 },
    { header: "Contact Phone", kind: "text", width: 18 },
    { header: "Contact Role", kind: "text", width: 20 },
    { header: "Tax ID", kind: "text", width: 18 },
    { header: "Address Line 1", kind: "text", width: 30 },
    { header: "Address Line 2", kind: "text", width: 30 },
    { header: "Postal Code", kind: "text", width: 12 },
    { header: "City", kind: "text", width: 18 },
    { header: "Province", kind: "text", width: 18 },
    { header: "Country", kind: "text", width: 18 },
    { header: "Shipping Notes", kind: "text", width: 30 },
    { header: "Internal Shipping Notes", kind: "text", width: 30 },
    { header: "Address Link", kind: "text", width: 40 },
    { header: "Active", kind: "boolean", width: 10 },
  ],
  branches: [
    { header: "Name", kind: "text", required: true, width: 30 },
    { header: "Description", kind: "text", width: 40 },
  ],
};

/** Companion sheet for recipe lines, keyed by the recipe's local `#key`. */
export const ingredientColumns: readonly ImportColumn[] = [
  { header: "Recipe", kind: "recipeKey", required: true, width: 18 },
  { header: "Kind", kind: "text", required: true, width: 12 },
  { header: "Item or Recipe", kind: "reference", required: true, width: 38 },
  { header: "Quantity", kind: "quantity", required: true, width: 16 },
  { header: "Note", kind: "text", width: 36 },
];

export type ReferenceSheet = "units" | "categories" | "items" | "recipes";

export const referenceColumns: Record<
  ReferenceSheet,
  readonly { header: string; width: number }[]
> = {
  units: [
    { header: "Unit UUID", width: 38 },
    { header: "Code", width: 12 },
    { header: "Name", width: 30 },
    { header: "Divisible", width: 10 },
  ],
  categories: [
    { header: "Category UUID", width: 38 },
    { header: "Path", width: 50 },
    { header: "Structural", width: 12 },
  ],
  items: [
    { header: "Item UUID", width: 38 },
    { header: "Name", width: 30 },
    { header: "IPN", width: 20 },
    { header: "Unit", width: 12 },
    { header: "Active", width: 10 },
  ],
  recipes: [
    { header: "Recipe UUID", width: 38 },
    { header: "Name", width: 30 },
    { header: "Code", width: 20 },
    { header: "Scope", width: 14 },
    { header: "Active", width: 10 },
  ],
};

/** Sheet name of every importable resource. */
export const resourceSheet: Record<ImportResource, string> = {
  itemCategories: importSheetNames.itemCategories,
  items: importSheetNames.items,
  recipes: importSheetNames.recipes,
  suppliers: importSheetNames.suppliers,
  branches: importSheetNames.branches,
};

export const resourceBySheet = new Map<string, ImportResource>(
  importResourceKeys.map((key): [string, ImportResource] => [
    resourceSheet[key],
    key,
  ]),
);

export const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `#local-key` reference prefix; keys are case-insensitive. */
export const localKeyPattern = /^[\p{L}\p{N}_-]{1,50}$/u;

export const quantityPattern = /^(?!0+(?:\.0+)?$)\d{1,10}(?:\.\d{1,5})?$/;
export const pricePattern = /^\d{1,13}(?:\.\d{1,6})?$/;
export const integerPattern = /^\d{1,10}$/;

export function normalizeLocalKey(key: string): string {
  return key.trim().toLowerCase();
}

/** Strict list of selected resources; unsupported names are rejected. */
export function selectedResources(values: string): ImportResource[] {
  const names = values
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value !== "");
  const selected = new Set<ImportResource>();
  for (const name of names) {
    if (!(importResourceKeys as readonly string[]).includes(name))
      throw new ImportSelectionError();
    selected.add(name as ImportResource);
  }
  if (selected.size === 0) throw new ImportSelectionError();
  return importResourceKeys.filter((key) => selected.has(key));
}

/** Raised for an empty or unsupported resource selection. */
export class ImportSelectionError extends Error {
  constructor() {
    super("Select at least one supported import resource");
  }
}
