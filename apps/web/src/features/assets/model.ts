import { z } from 'zod'
import { t } from '@/lib/i18n'
import { resourceUuid } from '@/lib/resource-uuid'

export const assetFieldTypes = ['text', 'number', 'date', 'select'] as const
export const assetFieldModes = ['variant', 'identity'] as const
export const assetMovementKinds = [
  'intake',
  'issue',
  'return',
  'lost',
  'damaged',
] as const
export const assetCloseKinds = ['return', 'lost', 'damaged'] as const

export const MAX_ASSET_FIELDS = 8

export const assetFieldTypeSchema = z.enum(assetFieldTypes)
export const assetFieldModeSchema = z.enum(assetFieldModes)
export const assetMovementKindSchema = z.enum(assetMovementKinds)
export const assetCloseKindSchema = z.enum(assetCloseKinds)

export type AssetFieldType = z.infer<typeof assetFieldTypeSchema>
export type AssetFieldMode = z.infer<typeof assetFieldModeSchema>
export type AssetMovementKind = z.infer<typeof assetMovementKindSchema>
export type AssetCloseKind = z.infer<typeof assetCloseKindSchema>

const paging = {
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
}

const nullableText = z
  .string()
  .nullish()
  .transform((value) => value ?? '')

/** Configurable catalog field returned by the API. */
export const AssetFieldSchema = z.object({
  key: z.string(),
  label: z.string(),
  type: assetFieldTypeSchema,
  mode: assetFieldModeSchema,
  required: z.boolean(),
  options: z.array(z.string()),
  active: z.boolean(),
})

export type AssetField = z.infer<typeof AssetFieldSchema>

const branchRef = z.object({
  uuid: resourceUuid,
  name: z.string(),
})

const assetRef = z.object({
  uuid: resourceUuid,
  name: z.string(),
  fields: z.array(AssetFieldSchema),
})

const stockRef = z.object({
  uuid: resourceUuid,
  values: z.record(z.string(), z.string()),
})

const personnelRef = z.object({
  uuid: resourceUuid,
  name: z.string(),
  active: z.boolean(),
})

const stock = z.object({
  uuid: resourceUuid,
  branch: branchRef,
  values: z.record(z.string(), z.string()),
  available: z.number().int().nonnegative(),
})

export type AssetStock = z.infer<typeof stock>

const assignment = z.object({
  uuid: resourceUuid,
  asset: assetRef,
  stock: stockRef,
  personnel: personnelRef,
  branch: branchRef,
  quantity: z.number().int().positive(),
  remaining: z.number().int().nonnegative(),
  createdAt: z.string(),
})

export type AssetAssignment = z.infer<typeof assignment>

const movement = z.object({
  uuid: resourceUuid,
  kind: assetMovementKindSchema,
  stock: stockRef,
  branch: branchRef,
  personnel: personnelRef.nullable(),
  quantity: z.number().int().positive(),
  note: nullableText,
  createdById: z.string(),
  createdByName: z
    .string()
    .nullish()
    .transform((value) => value ?? null),
  createdAt: z.string(),
})

export type AssetMovement = z.infer<typeof movement>

export const AssetSchema = z.object({
  uuid: resourceUuid,
  name: z.string(),
  description: nullableText,
  fields: z.array(AssetFieldSchema),
  version: z.number().int().nonnegative(),
  hasStock: z.boolean(),
})

export type Asset = z.infer<typeof AssetSchema>

export const assetFieldKeyPattern = /^(?=.{1,40}$)[A-Za-z0-9][A-Za-z0-9_-]*$/

const fieldInput = z.object({
  key: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1).max(120),
  type: assetFieldTypeSchema,
  mode: assetFieldModeSchema,
  required: z.boolean(),
  options: z.array(z.string().trim().min(1).max(100)),
  active: z.boolean(),
})

const catalogContent = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500),
  fields: z.array(fieldInput).max(MAX_ASSET_FIELDS),
})

const catalogInput = catalogContent
const catalogPatch = catalogContent.extend({
  version: z.number().int().nonnegative(),
})

const intakeInput = z.object({
  values: z.record(z.string(), z.string().max(100)),
  quantity: z.number().int().positive(),
  note: z.string().trim().max(500),
})

const issueInput = z.object({
  stockUuid: resourceUuid,
  personnelUuid: resourceUuid,
  quantity: z.number().int().positive(),
  note: z.string().trim().max(500),
})

const closeInput = z.object({
  quantity: z.number().int().positive(),
  kind: assetCloseKindSchema,
  note: z.string().trim().max(500),
})

const mutationRef = z.object({ uuid: resourceUuid })

export const AssetModel = {
  field: AssetFieldSchema,
  asset: AssetSchema,
  catalogList: z.object({ items: z.array(AssetSchema), ...paging }),
  catalogInput,
  catalogPatch,
  stock,
  stockList: z.object({ items: z.array(stock), ...paging }),
  assignment,
  assignmentsList: z.object({ items: z.array(assignment), ...paging }),
  movement,
  movementsList: z.object({ items: z.array(movement), ...paging }),
  intakeInput,
  issueInput,
  closeInput,
  mutationRef,
}

export type AssetCatalogInput = z.infer<typeof catalogInput>
export type AssetCatalogPatch = z.infer<typeof catalogPatch>
export type AssetIntakeInput = z.infer<typeof intakeInput>
export type AssetIssueInput = z.infer<typeof issueInput>
export type AssetCloseInput = z.infer<typeof closeInput>
export type AssetFieldInput = z.infer<typeof fieldInput>
export type AssetList = z.infer<typeof AssetModel.catalogList>
export type AssetStockList = z.infer<typeof AssetModel.stockList>
export type AssetAssignmentList = z.infer<typeof AssetModel.assignmentsList>
export type AssetMovementList = z.infer<typeof AssetModel.movementsList>

/**
 * Client-generated stable field key slug. Turkish characters fold to their
 * ASCII counterparts so field keys stay readable and URL/JSON-safe.
 */
export function slugifyAssetFieldKey(label: string) {
  const folded = label
    .replace(/[çğıİöşüÇĞÖŞÜ]/g, (character) => {
      const map: Record<string, string> = {
        ç: 'c',
        ğ: 'g',
        ı: 'i',
        İ: 'i',
        ö: 'o',
        ş: 's',
        ü: 'u',
        Ç: 'c',
        Ğ: 'g',
        Ö: 'o',
        Ş: 's',
        Ü: 'u',
      }
      return map[character] ?? character
    })
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
  return folded || 'alan'
}

export function uniqueAssetFieldKey(
  label: string,
  taken: Iterable<string>
): string {
  const base = slugifyAssetFieldKey(label)
  const used = new Set(taken)
  if (!used.has(base)) return base
  let suffix = 2
  while (true) {
    const tail = `-${suffix}`
    const candidate = `${base.slice(0, 40 - tail.length)}${tail}`
    if (!used.has(candidate)) return candidate
    suffix += 1
  }
}

/** Positive integer form input parser; null when the text is not valid. */
export function parsePositiveInteger(value: string): number | null {
  const trimmed = value.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const parsed = Number(trimmed)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null
}

/** Decimal form input parser for number-typed asset fields. */
export function isDecimalInput(value: string): boolean {
  return /^-?\d+(?:[.,]\d+)?$/.test(value.trim())
}

export function assetFieldTypeLabel(type: AssetFieldType) {
  if (type === 'number') return t('operations:assets.fields.types.number')
  if (type === 'date') return t('operations:assets.fields.types.date')
  if (type === 'select') return t('operations:assets.fields.types.select')
  return t('operations:assets.fields.types.text')
}

export function assetFieldModeLabel(mode: AssetFieldMode) {
  return mode === 'identity'
    ? t('operations:assets.fields.modes.identity')
    : t('operations:assets.fields.modes.variant')
}
