import createError from "http-errors";
import { formulaSheetNames } from "./formulas";
import {
  lastRowNumber,
  readWorkbook,
  type WorkbookRow,
  type WorkbookSheet,
} from "../sales/batches/workbook";
import {
  importColumns,
  importSheetNames,
  ingredientColumns,
  integerPattern,
  localKeyPattern,
  normalizeLocalKey,
  pricePattern,
  quantityPattern,
  referenceSheetPrefix,
  resourceBySheet,
  resourceSheet,
  uuidPattern,
  type ImportColumn,
  type ImportResource,
} from "./workbook";

export type ImportIssue = {
  sheet: string | null;
  row: number | null;
  column: string | null;
  message: string;
};

/** A local `#key` defined in this workbook, or an existing UUID. */
export type SheetReference =
  { kind: "local"; key: string } | { kind: "uuid"; uuid: string };

export type CategoryRow = {
  row: number;
  key: string | null;
  name: string;
  description: string;
  parent: SheetReference | null;
  structural: boolean;
  defaultKeywords: string | null;
  icon: string | null;
};

export type ItemRow = {
  row: number;
  key: string | null;
  name: string;
  description: string;
  ipn: string | null;
  unitUuid: string;
  category: SheetReference | null;
  defaultExpiry: number;
  active: boolean;
};

export type IngredientRow = {
  row: number;
  kind: "item" | "recipe";
  target: SheetReference;
  quantity: string;
  note: string;
};

export type RecipeRow = {
  row: number;
  key: string;
  name: string;
  code: string | null;
  description: string;
  active: boolean;
  sellable: boolean;
  sellingPrice: string | null;
  ingredients: IngredientRow[];
};

export type SupplierRow = {
  row: number;
  name: string;
  description: string;
  phone: string;
  contact: string;
  contactPhone: string;
  contactRole: string;
  taxId: string;
  line1: string;
  line2: string;
  postalCode: string;
  postalCity: string;
  province: string;
  country: string;
  shippingNotes: string;
  internalShippingNotes: string;
  addressLink: string;
  active: boolean;
};

export type BranchRow = {
  row: number;
  name: string;
  description: string;
};

export type ImportPlan = {
  itemCategories: CategoryRow[];
  items: ItemRow[];
  suppliers: SupplierRow[];
  branches: BranchRow[];
  recipes: RecipeRow[];
};

const maximumWorksheets = 32;
const maximumImportRows = 5000;
const maximumIssues = 100;

function isBlank(value: unknown): boolean {
  return value == null || (typeof value === "string" && value.trim() === "");
}

/** Actual spreadsheet rows carrying at least one non-blank cell. */
function dataRows(sheet: WorkbookSheet): { row: number; cells: WorkbookRow }[] {
  const rows: { row: number; cells: WorkbookRow }[] = [];
  const last = lastRowNumber(sheet.rows);
  for (let index = 1; index < last; index += 1) {
    const cells = sheet.rows[index] ?? [];
    if (cells.some((cell) => !isBlank(cell)))
      rows.push({ row: index + 1, cells });
  }
  return rows;
}

function headerIndex(
  sheet: WorkbookSheet,
  columns: readonly ImportColumn[],
  issues: ImportIssue[],
): Map<string, number> | null {
  const headerRow = sheet.rows[0] ?? [];
  if (headerRow.every(isBlank)) {
    issues.push({
      sheet: sheet.name,
      row: 1,
      column: null,
      message: "The worksheet headers do not match the import template",
    });
    return null;
  }
  const map = new Map<string, number>();
  for (let index = 0; index < headerRow.length; index += 1) {
    const value = headerRow[index];
    if (isBlank(value)) continue;
    if (typeof value !== "string") {
      issues.push({
        sheet: sheet.name,
        row: 1,
        column: null,
        message: "Enter this value as text",
      });
      continue;
    }
    const header = value.trim();
    if (header === "") continue;
    if (map.has(header)) {
      issues.push({
        sheet: sheet.name,
        row: 1,
        column: header,
        message: "This column header is duplicated",
      });
      continue;
    }
    map.set(header, index);
  }
  for (const column of columns) {
    if (map.has(column.header)) continue;
    issues.push({
      sheet: sheet.name,
      row: 1,
      column: column.header,
      message: "The required column is missing",
    });
  }
  const expected = new Set(columns.map((column) => column.header));
  for (const header of map.keys()) {
    if (expected.has(header)) continue;
    issues.push({
      sheet: sheet.name,
      row: 1,
      column: header,
      message: "This column is not part of the import template",
    });
  }
  return map;
}

function cellAt(
  cells: WorkbookRow,
  headers: Map<string, number>,
  header: string,
): unknown {
  const index = headers.get(header);
  if (index === undefined) return null;
  return cells[index] ?? null;
}

function addIssue(
  issues: ImportIssue[],
  sheet: string,
  row: number,
  column: string,
  message: string,
): void {
  issues.push({ sheet, row, column, message });
}

function textOf(
  issues: ImportIssue[],
  sheet: string,
  row: number,
  column: string,
  value: unknown,
): string {
  if (isBlank(value)) return "";
  if (typeof value !== "string") {
    addIssue(issues, sheet, row, column, "Enter this value as text");
    return "";
  }
  return value.trim();
}

function textWithin(
  issues: ImportIssue[],
  sheet: string,
  row: number,
  column: string,
  value: unknown,
  maximum: number,
): string {
  const text = textOf(issues, sheet, row, column, value);
  if (text.length > maximum)
    addIssue(
      issues,
      sheet,
      row,
      column,
      `The value is longer than ${maximum} characters`,
    );
  return text;
}

function requiredName(
  issues: ImportIssue[],
  sheet: string,
  row: number,
  column: string,
  value: unknown,
  maximum: number,
): string {
  const text = textWithin(issues, sheet, row, column, value, maximum);
  if (text === "") addIssue(issues, sheet, row, column, "A value is required");
  return text;
}

function booleanOf(
  issues: ImportIssue[],
  sheet: string,
  row: number,
  column: string,
  value: unknown,
  fallback: boolean,
): boolean {
  if (isBlank(value)) return fallback;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toUpperCase();
    if (normalized === "TRUE") return true;
    if (normalized === "FALSE") return false;
  }
  addIssue(issues, sheet, row, column, "Enter TRUE or FALSE");
  return fallback;
}

function integerOf(
  issues: ImportIssue[],
  sheet: string,
  row: number,
  column: string,
  value: unknown,
  fallback: number,
): number {
  if (isBlank(value)) return fallback;
  let text: string;
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      addIssue(
        issues,
        sheet,
        row,
        column,
        "Enter a whole number of zero or more",
      );
      return fallback;
    }
    text = String(value);
  } else if (typeof value === "string") {
    text = value.trim();
  } else {
    addIssue(
      issues,
      sheet,
      row,
      column,
      "Enter a whole number of zero or more",
    );
    return fallback;
  }
  if (!integerPattern.test(text)) {
    addIssue(
      issues,
      sheet,
      row,
      column,
      "Enter a whole number of zero or more",
    );
    return fallback;
  }
  const parsed = Number(text);
  if (parsed > 2147483647) {
    addIssue(
      issues,
      sheet,
      row,
      column,
      "The number is outside the supported range",
    );
    return fallback;
  }
  return parsed;
}

function decimalOf(
  issues: ImportIssue[],
  sheet: string,
  row: number,
  column: string,
  value: unknown,
  pattern: RegExp,
  message: string,
): string {
  if (isBlank(value)) return "";
  let text: string;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      addIssue(issues, sheet, row, column, message);
      return "";
    }
    text = String(value);
  } else if (typeof value === "string") {
    text = value.trim();
  } else {
    addIssue(issues, sheet, row, column, message);
    return "";
  }
  if (!pattern.test(text)) {
    addIssue(issues, sheet, row, column, message);
    return "";
  }
  return text;
}

function referenceOf(
  issues: ImportIssue[],
  sheet: string,
  row: number,
  column: string,
  value: unknown,
): SheetReference | null {
  if (isBlank(value)) return null;
  if (typeof value !== "string") {
    addIssue(
      issues,
      sheet,
      row,
      column,
      "Enter an existing UUID or a local key starting with #",
    );
    return null;
  }
  const text = value.trim();
  if (text.startsWith("#")) {
    const key = text.slice(1);
    if (!localKeyPattern.test(key)) {
      addIssue(
        issues,
        sheet,
        row,
        column,
        "Enter an existing UUID or a local key starting with #",
      );
      return null;
    }
    return { kind: "local", key: normalizeLocalKey(key) };
  }
  if (!uuidPattern.test(text)) {
    addIssue(
      issues,
      sheet,
      row,
      column,
      "Enter an existing UUID or a local key starting with #",
    );
    return null;
  }
  return { kind: "uuid", uuid: text.toLowerCase() };
}

function uuidOf(
  issues: ImportIssue[],
  sheet: string,
  row: number,
  column: string,
  value: unknown,
): string {
  if (isBlank(value)) return "";
  if (typeof value === "string" && uuidPattern.test(value.trim()))
    return value.trim().toLowerCase();
  addIssue(issues, sheet, row, column, "Enter an existing UUID");
  return "";
}

function keyOf(
  issues: ImportIssue[],
  sheet: string,
  row: number,
  column: string,
  value: unknown,
  required: boolean,
): string | null {
  if (isBlank(value)) {
    if (required) addIssue(issues, sheet, row, column, "A value is required");
    return null;
  }
  if (typeof value !== "string") {
    addIssue(issues, sheet, row, column, "Enter this value as text");
    return null;
  }
  const text = value.trim();
  if (!localKeyPattern.test(text)) {
    addIssue(issues, sheet, row, column, "The local key is not valid");
    return null;
  }
  return normalizeLocalKey(text);
}

function rememberKey(
  issues: ImportIssue[],
  sheet: string,
  row: number,
  keys: Map<string, number>,
  key: string | null,
): void {
  if (key === null) return;
  if (keys.has(key)) {
    addIssue(issues, sheet, row, "Key", "The local key is used more than once");
    return;
  }
  keys.set(key, row);
}

function parseCategories(
  sheet: WorkbookSheet,
  issues: ImportIssue[],
): CategoryRow[] {
  const headers = headerIndex(sheet, importColumns.itemCategories, issues);
  if (headers === null) return [];
  const parsed: CategoryRow[] = [];
  const keys = new Map<string, number>();
  for (const { row, cells } of dataRows(sheet)) {
    const key = keyOf(
      issues,
      sheet.name,
      row,
      "Key",
      cellAt(cells, headers, "Key"),
      false,
    );
    rememberKey(issues, sheet.name, row, keys, key);
    parsed.push({
      row,
      key,
      name: requiredName(
        issues,
        sheet.name,
        row,
        "Name",
        cellAt(cells, headers, "Name"),
        100,
      ),
      description: textWithin(
        issues,
        sheet.name,
        row,
        "Description",
        cellAt(cells, headers, "Description"),
        250,
      ),
      parent: referenceOf(
        issues,
        sheet.name,
        row,
        "Parent",
        cellAt(cells, headers, "Parent"),
      ),
      structural: booleanOf(
        issues,
        sheet.name,
        row,
        "Structural",
        cellAt(cells, headers, "Structural"),
        false,
      ),
      defaultKeywords:
        textWithin(
          issues,
          sheet.name,
          row,
          "Default Keywords",
          cellAt(cells, headers, "Default Keywords"),
          250,
        ) || null,
      icon:
        textWithin(
          issues,
          sheet.name,
          row,
          "Icon",
          cellAt(cells, headers, "Icon"),
          100,
        ) || null,
    });
  }
  for (const category of parsed) {
    if (category.parent?.kind !== "local") continue;
    if (keys.has(category.parent.key)) continue;
    addIssue(
      issues,
      sheet.name,
      category.row,
      "Parent",
      "The local key was not found in this workbook",
    );
  }
  return orderCategories(sheet.name, parsed, issues);
}

/** Parents before children; a cycle rejects every remaining key. */
function orderCategories(
  sheet: string,
  categories: CategoryRow[],
  issues: ImportIssue[],
): CategoryRow[] {
  const byKey = new Map<string, CategoryRow>();
  for (const category of categories)
    if (category.key !== null && !byKey.has(category.key))
      byKey.set(category.key, category);
  const indegree = new Map<string, number>(
    [...byKey.keys()].map((key) => [key, 0]),
  );
  const children = new Map<string, string[]>();
  for (const [key, category] of byKey) {
    const parent = category.parent;
    if (parent?.kind !== "local" || !byKey.has(parent.key)) continue;
    indegree.set(key, (indegree.get(key) ?? 0) + 1);
    const list = children.get(parent.key) ?? [];
    list.push(key);
    children.set(parent.key, list);
  }
  const queue = [...indegree].flatMap(([key, count]) =>
    count === 0 ? [key] : [],
  );
  const order: CategoryRow[] = [];
  while (queue.length > 0) {
    const key = queue.shift();
    if (key === undefined) break;
    const category = byKey.get(key);
    if (!category) continue;
    order.push(category);
    for (const child of children.get(key) ?? []) {
      const next = (indegree.get(child) ?? 0) - 1;
      indegree.set(child, next);
      if (next === 0) queue.push(child);
    }
  }
  for (const [key, category] of byKey) {
    if (order.some((row) => row.key === key)) continue;
    addIssue(
      issues,
      sheet,
      category.row,
      "Parent",
      "Category parents form a cycle",
    );
  }
  return [...order, ...categories.filter((category) => category.key === null)];
}

function parseItems(
  sheet: WorkbookSheet,
  categoryKeys: ReadonlySet<string>,
  issues: ImportIssue[],
): ItemRow[] {
  const headers = headerIndex(sheet, importColumns.items, issues);
  if (headers === null) return [];
  const items: ItemRow[] = [];
  const keys = new Map<string, number>();
  for (const { row, cells } of dataRows(sheet)) {
    const key = keyOf(
      issues,
      sheet.name,
      row,
      "Key",
      cellAt(cells, headers, "Key"),
      false,
    );
    rememberKey(issues, sheet.name, row, keys, key);
    const unitUuid = uuidOf(
      issues,
      sheet.name,
      row,
      "Unit UUID",
      cellAt(cells, headers, "Unit UUID"),
    );
    if (unitUuid === "")
      addIssue(issues, sheet.name, row, "Unit UUID", "A value is required");
    const category = referenceOf(
      issues,
      sheet.name,
      row,
      "Category",
      cellAt(cells, headers, "Category"),
    );
    if (category?.kind === "local" && !categoryKeys.has(category.key))
      addIssue(
        issues,
        sheet.name,
        row,
        "Category",
        "The local key was not found in this workbook",
      );
    items.push({
      row,
      key,
      name: requiredName(
        issues,
        sheet.name,
        row,
        "Name",
        cellAt(cells, headers, "Name"),
        100,
      ),
      description: textWithin(
        issues,
        sheet.name,
        row,
        "Description",
        cellAt(cells, headers, "Description"),
        250,
      ),
      ipn:
        textWithin(
          issues,
          sheet.name,
          row,
          "IPN",
          cellAt(cells, headers, "IPN"),
          100,
        ) || null,
      unitUuid,
      category,
      defaultExpiry: integerOf(
        issues,
        sheet.name,
        row,
        "Default Expiry (days)",
        cellAt(cells, headers, "Default Expiry (days)"),
        0,
      ),
      active: booleanOf(
        issues,
        sheet.name,
        row,
        "Active",
        cellAt(cells, headers, "Active"),
        true,
      ),
    });
  }
  return items;
}

function parseSuppliers(
  sheet: WorkbookSheet,
  issues: ImportIssue[],
): SupplierRow[] {
  const headers = headerIndex(sheet, importColumns.suppliers, issues);
  if (headers === null) return [];
  return dataRows(sheet).map(({ row, cells }) => {
    const value = (header: string, maximum: number) =>
      textWithin(
        issues,
        sheet.name,
        row,
        header,
        cellAt(cells, headers, header),
        maximum,
      );
    return {
      row,
      name: requiredName(
        issues,
        sheet.name,
        row,
        "Name",
        cellAt(cells, headers, "Name"),
        100,
      ),
      description: requiredName(
        issues,
        sheet.name,
        row,
        "Description",
        cellAt(cells, headers, "Description"),
        500,
      ),
      phone: value("Phone", 50),
      contact: value("Contact", 100),
      contactPhone: value("Contact Phone", 100),
      contactRole: value("Contact Role", 100),
      taxId: value("Tax ID", 50),
      line1: value("Address Line 1", 50),
      line2: value("Address Line 2", 50),
      postalCode: value("Postal Code", 10),
      postalCity: value("City", 50),
      province: value("Province", 50),
      country: value("Country", 50),
      shippingNotes: value("Shipping Notes", 100),
      internalShippingNotes: value("Internal Shipping Notes", 100),
      addressLink: value("Address Link", 2000),
      active: booleanOf(
        issues,
        sheet.name,
        row,
        "Active",
        cellAt(cells, headers, "Active"),
        true,
      ),
    };
  });
}

function parseBranches(
  sheet: WorkbookSheet,
  issues: ImportIssue[],
): BranchRow[] {
  const headers = headerIndex(sheet, importColumns.branches, issues);
  if (headers === null) return [];
  return dataRows(sheet).map(({ row, cells }) => ({
    row,
    name: requiredName(
      issues,
      sheet.name,
      row,
      "Name",
      cellAt(cells, headers, "Name"),
      100,
    ),
    description: textWithin(
      issues,
      sheet.name,
      row,
      "Description",
      cellAt(cells, headers, "Description"),
      250,
    ),
  }));
}

function parseRecipeRows(
  sheet: WorkbookSheet,
  issues: ImportIssue[],
): {
  rows: Omit<RecipeRow, "ingredients">[];
  keys: Map<string, number>;
} {
  const headers = headerIndex(sheet, importColumns.recipes, issues);
  if (headers === null) return { rows: [], keys: new Map() };
  const rows: Omit<RecipeRow, "ingredients">[] = [];
  const keys = new Map<string, number>();
  for (const { row, cells } of dataRows(sheet)) {
    const key = keyOf(
      issues,
      sheet.name,
      row,
      "Key",
      cellAt(cells, headers, "Key"),
      true,
    );
    rememberKey(issues, sheet.name, row, keys, key);
    if (key === null) continue;
    const price = decimalOf(
      issues,
      sheet.name,
      row,
      "Selling Price",
      cellAt(cells, headers, "Selling Price"),
      pricePattern,
      "Enter a nonnegative amount with at most 6 fraction digits",
    );
    rows.push({
      row,
      key,
      name: requiredName(
        issues,
        sheet.name,
        row,
        "Name",
        cellAt(cells, headers, "Name"),
        100,
      ),
      code:
        textWithin(
          issues,
          sheet.name,
          row,
          "Code",
          cellAt(cells, headers, "Code"),
          100,
        ) || null,
      description: textWithin(
        issues,
        sheet.name,
        row,
        "Description",
        cellAt(cells, headers, "Description"),
        250,
      ),
      active: booleanOf(
        issues,
        sheet.name,
        row,
        "Active",
        cellAt(cells, headers, "Active"),
        true,
      ),
      sellable: booleanOf(
        issues,
        sheet.name,
        row,
        "Sellable",
        cellAt(cells, headers, "Sellable"),
        false,
      ),
      sellingPrice: price === "" ? null : price,
    });
  }
  return { rows, keys };
}

function parseIngredients(
  sheet: WorkbookSheet,
  recipeKeys: ReadonlySet<string>,
  itemKeys: ReadonlySet<string>,
  issues: ImportIssue[],
): Map<string, IngredientRow[]> {
  const headers = headerIndex(sheet, ingredientColumns, issues);
  const grouped = new Map<string, IngredientRow[]>();
  if (headers === null) return grouped;
  for (const { row, cells } of dataRows(sheet)) {
    const rawRecipe = cellAt(cells, headers, "Recipe");
    const text = typeof rawRecipe === "string" ? rawRecipe.trim() : "";
    if (!text.startsWith("#")) {
      addIssue(
        issues,
        sheet.name,
        row,
        "Recipe",
        "The ingredient recipe must be a local key of a recipe in this workbook",
      );
      continue;
    }
    const recipeKey = normalizeLocalKey(text.slice(1));
    if (!localKeyPattern.test(text.slice(1))) {
      addIssue(issues, sheet.name, row, "Recipe", "The local key is not valid");
      continue;
    }
    if (!recipeKeys.has(recipeKey)) {
      addIssue(
        issues,
        sheet.name,
        row,
        "Recipe",
        "The local key was not found in this workbook",
      );
      continue;
    }
    const kindText = textOf(
      issues,
      sheet.name,
      row,
      "Kind",
      cellAt(cells, headers, "Kind"),
    ).toLowerCase();
    if (kindText !== "item" && kindText !== "recipe") {
      addIssue(issues, sheet.name, row, "Kind", "Enter item or recipe");
      continue;
    }
    const target = referenceOf(
      issues,
      sheet.name,
      row,
      "Item or Recipe",
      cellAt(cells, headers, "Item or Recipe"),
    );
    if (target === null) {
      addIssue(
        issues,
        sheet.name,
        row,
        "Item or Recipe",
        "A value is required",
      );
      continue;
    }
    if (target.kind === "local") {
      const available = kindText === "item" ? itemKeys : recipeKeys;
      if (!available.has(target.key)) {
        addIssue(
          issues,
          sheet.name,
          row,
          "Item or Recipe",
          "The local key was not found in this workbook",
        );
        continue;
      }
    }
    const quantity = decimalOf(
      issues,
      sheet.name,
      row,
      "Quantity",
      cellAt(cells, headers, "Quantity"),
      quantityPattern,
      "Enter a positive decimal with at most 5 fraction digits",
    );
    if (quantity === "") {
      addIssue(issues, sheet.name, row, "Quantity", "A value is required");
      continue;
    }
    const note = textWithin(
      issues,
      sheet.name,
      row,
      "Note",
      cellAt(cells, headers, "Note"),
      500,
    );
    const list = grouped.get(recipeKey) ?? [];
    list.push({ row, kind: kindText, target, quantity, note });
    grouped.set(recipeKey, list);
  }
  return grouped;
}

/** Children before parents, so a recipe can reference one already created. */
function orderRecipes(
  sheet: string,
  rows: Omit<RecipeRow, "ingredients">[],
  grouped: ReadonlyMap<string, IngredientRow[]>,
  issues: ImportIssue[],
): RecipeRow[] {
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const dependencies = new Map<string, Set<string>>();
  for (const row of rows) {
    const set = new Set<string>();
    for (const ingredient of grouped.get(row.key) ?? []) {
      if (ingredient.kind !== "recipe" || ingredient.target.kind !== "local")
        continue;
      set.add(ingredient.target.key);
    }
    dependencies.set(row.key, set);
  }
  const dependents = new Map<string, string[]>();
  for (const [key, deps] of dependencies) {
    for (const dependency of deps) {
      if (!byKey.has(dependency)) continue;
      const list = dependents.get(dependency) ?? [];
      list.push(key);
      dependents.set(dependency, list);
    }
  }
  const indegree = new Map<string, number>(
    [...dependencies].map(([key, deps]) => [key, deps.size]),
  );
  const queue = [...indegree].flatMap(([key, count]) =>
    count === 0 ? [key] : [],
  );
  const order: string[] = [];
  while (queue.length > 0) {
    const key = queue.shift();
    if (key === undefined) break;
    order.push(key);
    for (const dependent of dependents.get(key) ?? []) {
      const next = (indegree.get(dependent) ?? 0) - 1;
      indegree.set(dependent, next);
      if (next === 0) queue.push(dependent);
    }
  }
  if (order.length !== byKey.size) {
    for (const [key, row] of byKey) {
      if (order.includes(key)) continue;
      addIssue(
        issues,
        sheet,
        row.row,
        "Key",
        "Recipe ingredients form a cycle",
      );
    }
  }
  return order.flatMap((key) => {
    const row = byKey.get(key);
    if (!row) return [];
    return [{ ...row, ingredients: grouped.get(key) ?? [] }];
  });
}

export function validationError(issues: readonly ImportIssue[]): Error {
  const seen = new Set<string>();
  const unique = issues.filter((issue) => {
    const key = `${issue.sheet ?? ""}|${issue.row ?? ""}|${issue.column ?? ""}|${issue.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const error = new createError.UnprocessableEntity(
    "The workbook was not imported; no records were created",
  );
  return Object.assign(error, {
    apiCode: "IMPORT_VALIDATION_FAILED",
    details: {
      issues: unique.slice(0, maximumIssues),
      issueCount: unique.length,
      truncated: unique.length > maximumIssues,
    },
  });
}

/** Parses and validates one uploaded workbook without touching the database. */
export async function parseWorkbook(
  bytes: Uint8Array,
  resources: readonly ImportResource[],
): Promise<ImportPlan> {
  const sheets = await readWorkbook(bytes);
  const issues: ImportIssue[] = [];
  const formulaSheets = formulaSheetNames(bytes);
  if (formulaSheets === null)
    issues.push({
      sheet: null,
      row: null,
      column: null,
      message: "The workbook could not be checked for formulas",
    });
  else
    for (const sheet of formulaSheets)
      issues.push({
        sheet,
        row: null,
        column: null,
        message: "The worksheet contains a formula; enter plain values instead",
      });
  if (sheets.length > maximumWorksheets)
    issues.push({
      sheet: null,
      row: null,
      column: null,
      message: "The workbook has too many worksheets",
    });
  const byName = new Map(sheets.map((sheet) => [sheet.name, sheet]));
  const selected = new Set(resources);
  for (const sheet of sheets) {
    if (sheet.name === importSheetNames.instructions) continue;
    if (sheet.name === importSheetNames.recipeIngredients) continue;
    if (resourceBySheet.has(sheet.name)) continue;
    if (sheet.name.startsWith(referenceSheetPrefix)) continue;
    issues.push({
      sheet: sheet.name,
      row: null,
      column: null,
      message: "This worksheet is not part of the import template",
    });
  }
  for (const resource of resources) {
    if (byName.has(resourceSheet[resource])) continue;
    issues.push({
      sheet: resourceSheet[resource],
      row: null,
      column: null,
      message: "The selected worksheet is missing from the workbook",
    });
  }
  for (const [name, resource] of resourceBySheet) {
    const sheet = byName.get(name);
    if (!sheet || selected.has(resource)) continue;
    if (dataRows(sheet).length === 0) continue;
    issues.push({
      sheet: name,
      row: null,
      column: null,
      message:
        "This worksheet has data but its resource was not selected for import",
    });
  }
  const companion = byName.get(importSheetNames.recipeIngredients);
  if (selected.has("recipes") && !companion)
    issues.push({
      sheet: importSheetNames.recipeIngredients,
      row: null,
      column: null,
      message: "The selected worksheet is missing from the workbook",
    });
  if (!selected.has("recipes") && companion && dataRows(companion).length > 0)
    issues.push({
      sheet: companion.name,
      row: null,
      column: null,
      message:
        "This worksheet has data but its resource was not selected for import",
    });

  let totalRows = 0;
  for (const resource of resources) {
    const sheet = byName.get(resourceSheet[resource]);
    if (sheet) totalRows += dataRows(sheet).length;
  }
  if (selected.has("recipes") && companion)
    totalRows += dataRows(companion).length;
  if (totalRows > maximumImportRows)
    issues.push({
      sheet: null,
      row: null,
      column: null,
      message: "The workbook has too many data rows",
    });

  const plan: ImportPlan = {
    itemCategories: [],
    items: [],
    suppliers: [],
    branches: [],
    recipes: [],
  };
  let categoryKeys = new Set<string>();
  if (selected.has("itemCategories")) {
    const sheet = byName.get(resourceSheet.itemCategories);
    if (sheet) plan.itemCategories = parseCategories(sheet, issues);
    categoryKeys = new Set(
      plan.itemCategories.flatMap((row) => (row.key === null ? [] : [row.key])),
    );
  }
  let itemKeys = new Set<string>();
  if (selected.has("items")) {
    const sheet = byName.get(resourceSheet.items);
    if (sheet) plan.items = parseItems(sheet, categoryKeys, issues);
    itemKeys = new Set(
      plan.items.flatMap((row) => (row.key === null ? [] : [row.key])),
    );
  }
  if (selected.has("suppliers")) {
    const sheet = byName.get(resourceSheet.suppliers);
    if (sheet) plan.suppliers = parseSuppliers(sheet, issues);
  }
  if (selected.has("branches")) {
    const sheet = byName.get(resourceSheet.branches);
    if (sheet) plan.branches = parseBranches(sheet, issues);
  }
  if (selected.has("recipes")) {
    const sheet = byName.get(resourceSheet.recipes);
    const parsed = sheet
      ? parseRecipeRows(sheet, issues)
      : { rows: [], keys: new Map<string, number>() };
    const recipeKeys = new Set(parsed.keys.keys());
    const grouped = companion
      ? parseIngredients(companion, recipeKeys, itemKeys, issues)
      : new Map<string, IngredientRow[]>();
    for (const row of parsed.rows) {
      const ingredients = grouped.get(row.key) ?? [];
      if (ingredients.length > 500) {
        addIssue(
          issues,
          resourceSheet.recipes,
          row.row,
          "Key",
          "A recipe can have at most 500 ingredient rows",
        );
        continue;
      }
      if (ingredients.length > 0) continue;
      addIssue(
        issues,
        resourceSheet.recipes,
        row.row,
        "Key",
        "Every recipe needs at least one ingredient row",
      );
    }
    plan.recipes = orderRecipes(
      resourceSheet.recipes,
      parsed.rows,
      grouped,
      issues,
    );
  }

  if (issues.length > 0) throw validationError(issues);
  return plan;
}
