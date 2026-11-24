import axios from 'axios'
import { errorMessage } from '@/lib/api-error'
import { api, branchApi } from '@/lib/auth'
import {
  ImportModel,
  type ImportCounts,
  type ImportIssue,
  type ImportIssues,
  type ImportResourceKey,
} from './model'

export { errorMessage }

/** Company scope uses the company client; a branch path uses its branch. */
export const importsApi = {
  async template(
    resources: readonly ImportResourceKey[],
    branchUuid: string | null
  ): Promise<{ blob: Blob; fileName: string }> {
    const params = { resources: resources.join(',') }
    const config = { params, responseType: 'blob' as const }
    const response =
      branchUuid === null
        ? await api.get<Blob>('/imports/template', config)
        : await branchApi.get<Blob>('/imports/template', {
            ...config,
            branchUuid,
          })
    return { blob: response.data, fileName: 'ice-aktarma-sablonu.xlsx' }
  },
  async upload(
    resources: readonly ImportResourceKey[],
    file: File,
    branchUuid: string | null
  ): Promise<ImportCounts> {
    const body = new FormData()
    body.append('resources', resources.join(','))
    body.append('file', file)
    const response =
      branchUuid === null
        ? await api.post<unknown>('/imports/', body)
        : await branchApi.post<unknown>('/imports/', body, { branchUuid })
    return ImportModel.result.parse(response.data).counts
  },
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value == null || typeof value !== 'object' || Array.isArray(value))
    return null
  return value as Record<string, unknown>
}

function issueList(value: unknown): ImportIssue[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) => {
    const parsed = ImportModel.issue.safeParse(entry)
    return parsed.success ? [parsed.data] : []
  })
}

/**
 * Row problems of a rejected import. The workbook error carries every issue
 * the server could locate; an unexpected failure has no list.
 */
export function importIssues(error: unknown): ImportIssues | null {
  if (!axios.isAxiosError(error)) return null
  const body = asRecord(error.response?.data)
  const envelope = asRecord(body?.error) ?? body
  const details = asRecord(envelope?.details)
  if (!details || !Array.isArray(details.issues)) return null
  const issueCount =
    typeof details.issueCount === 'number'
      ? details.issueCount
      : details.issues.length
  return {
    issues: issueList(details.issues),
    issueCount,
    truncated: details.truncated === true,
  }
}
