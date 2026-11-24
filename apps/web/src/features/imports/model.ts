import { z } from 'zod'

/**
 * Supported master-data resources. Keys match the API registry; sheet names
 * are the English worksheet labels the generated workbook uses.
 */
export const importResources = [
  { key: 'itemCategories', sheet: 'Item Categories' },
  { key: 'items', sheet: 'Items' },
  { key: 'recipes', sheet: 'Recipes' },
  { key: 'suppliers', sheet: 'Suppliers' },
  { key: 'branches', sheet: 'Branches' },
] as const

export type ImportResourceKey = (typeof importResources)[number]['key']

export const importResourceKeys = importResources.map(
  (resource) => resource.key
)

const count = z.number().int().nonnegative()

export const ImportModel = {
  result: z.object({
    counts: z.object({
      itemCategories: count,
      items: count,
      recipes: count,
      suppliers: count,
      branches: count,
    }),
  }),
  issue: z.object({
    sheet: z.string().nullable(),
    row: z.number().int().nullable(),
    column: z.string().nullable(),
    message: z.string(),
  }),
}

export type ImportCounts = z.infer<typeof ImportModel.result>['counts']
export type ImportIssue = z.infer<typeof ImportModel.issue>

export type ImportIssues = {
  issues: ImportIssue[]
  issueCount: number
  truncated: boolean
}
