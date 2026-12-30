import { useId, useState } from 'react'
import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { toast } from 'sonner'
import { translatedServerMessage } from '@/lib/api-error'
import { useOptionalBranch } from '@/lib/branch-boundary'
import {
  captureBranchScope,
  isBranchScopeCurrent,
  organizationScopePrefix,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
import { invalidateItemStockCaches } from '@/lib/item-stock-cache'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  invalidateCapturedRecipeData,
  invalidateCompanyRecipeData,
} from '@/features/recipes/cache'
import { errorMessage, importIssues, importsApi } from './api'
import {
  importResourceKeys,
  importResources,
  type ImportCounts,
  type ImportResourceKey,
} from './model'

const countKeys = [
  'itemCategories',
  'items',
  'recipes',
  'suppliers',
  'branches',
] as const

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  URL.revokeObjectURL(url)
}

/**
 * Every created master record changes catalogs, pickers and stock item lists.
 * Branch-scoped queries are invalidated for the captured scope only; recipe
 * changes also refresh every branch of this company when a company template
 * was created.
 */
async function invalidateImportData(
  client: QueryClient,
  captured: CapturedBranchScope,
  counts: ImportCounts
) {
  const { organizationScope, companyScope } = captured
  const catalogChanged = counts.items > 0 || counts.itemCategories > 0
  const invalidations: Promise<unknown>[] = []
  if (catalogChanged) {
    invalidations.push(
      invalidateItemStockCaches(client, organizationScope),
      client.invalidateQueries({
        queryKey: ['item-category', 'categories', organizationScope],
      }),
      invalidateCompanyRecipeData(client, organizationScope)
    )
  } else if (counts.recipes > 0) {
    invalidations.push(invalidateCapturedRecipeData(client, captured))
  }
  if (counts.items > 0) {
    // New company items add stock positions to every existing branch.
    const prefix = organizationScopePrefix(organizationScope)
    invalidations.push(
      client.invalidateQueries({
        queryKey: ['stock'],
        predicate: ({ queryKey: [, scope] }) =>
          typeof scope === 'string' && scope.startsWith(prefix),
      })
    )
  } else if (counts.branches > 0) {
    invalidations.push(
      client.invalidateQueries({ queryKey: ['stock', companyScope] })
    )
  }
  if (counts.suppliers > 0)
    invalidations.push(
      client.invalidateQueries({ queryKey: ['supplier', organizationScope] })
    )
  if (counts.branches > 0)
    invalidations.push(
      client.invalidateQueries({ queryKey: ['branch', organizationScope] })
    )
  await Promise.all(invalidations)
}

/**
 * The one shared multi-resource import flow. The scope is the verified path
 * scope of the entry point: company creates company templates, a branch path
 * creates that branch's local recipes. The workbook itself never picks a
 * branch.
 */
export function ImportSheet({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const branch = useOptionalBranch()
  const branchUuid = branch?.branchUuid ?? null
  const client = useQueryClient()
  const fileId = useId()
  const [selected, setSelected] =
    useState<ImportResourceKey[]>(importResourceKeys)
  const [file, setFile] = useState<File | null>(null)
  const [fileInputKey, setFileInputKey] = useState(0)
  const [validation, setValidation] = useState<string | null>(null)
  const [counts, setCounts] = useState<ImportCounts | null>(null)

  const template = useMutation({
    mutationFn: (resources: ImportResourceKey[]) =>
      importsApi.template(resources, branchUuid),
    retry: false,
    onSuccess: ({ blob, fileName }) => {
      saveBlob(blob, fileName)
      toast.success(t('operations:imports.downloaded'))
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
  const upload = useMutation({
    mutationFn: (input: {
      file: File
      resources: ImportResourceKey[]
      scope: CapturedBranchScope
    }) =>
      importsApi.upload(input.resources, input.file, input.scope.branchUuid),
    // A retried multipart POST could create a second set if the first response
    // was lost, so an unknown outcome is never retried automatically.
    retry: false,
    onSuccess: async (counts, input) => {
      await invalidateImportData(client, input.scope, counts)
      if (!isBranchScopeCurrent(input.scope)) return
      setCounts(counts)
      toast.success(t('operations:imports.successToast'))
    },
    onError: (error, input) => {
      if (!isBranchScopeCurrent(input.scope)) return
      toast.error(errorMessage(error))
    },
  })

  const busy = template.isPending || upload.isPending
  const completed = counts !== null
  const issues = importIssues(upload.error)

  function toggle(key: ImportResourceKey, checked: boolean) {
    if (!busy) upload.reset()
    setSelected((current) =>
      checked ? [...current, key] : current.filter((value) => value !== key)
    )
  }

  function reset() {
    setSelected(importResourceKeys)
    setFile(null)
    setFileInputKey((value) => value + 1)
    setValidation(null)
    setCounts(null)
    upload.reset()
    template.reset()
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onOpenChange(false)
      }}
    >
      <SheetContent className='flex w-full flex-col gap-0 sm:max-w-2xl'>
        <SheetHeader>
          <SheetTitle>{t('operations:imports.title')}</SheetTitle>
          <SheetDescription>
            {t('operations:imports.description')}
          </SheetDescription>
        </SheetHeader>
        <form
          className='flex min-h-0 flex-1 flex-col'
          aria-busy={busy}
          onSubmit={(event) => {
            event.preventDefault()
            if (busy || completed) return
            if (selected.length === 0) {
              setValidation(t('operations:imports.validation.selectResource'))
              return
            }
            if (file === null) {
              setValidation(t('operations:imports.validation.chooseFile'))
              return
            }
            setValidation(null)
            upload.mutate({
              file,
              resources: selected,
              scope: captureBranchScope(branchUuid),
            })
          }}
        >
          <div className='min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-4'>
            <div className='space-y-1.5 border border-border-subtle bg-muted/30 p-4 text-sm'>
              <p className='font-medium text-foreground'>
                {branch === null
                  ? t('operations:imports.companyTarget')
                  : t('operations:imports.branchTarget', {
                      branch: branch.branch.name,
                    })}
              </p>
              <p className='text-muted-foreground'>
                {t('operations:imports.createOnly')}
              </p>
              <p className='text-muted-foreground'>
                {t('operations:imports.atomic')}
              </p>
            </div>

            {completed && counts !== null ? (
              <section
                className='space-y-4 border border-border-subtle bg-card p-5'
                aria-live='polite'
              >
                <h3 className='text-base font-semibold text-foreground'>
                  {t('operations:imports.successTitle')}
                </h3>
                <dl className='grid gap-3 text-sm sm:grid-cols-2'>
                  {countKeys.map((key) => (
                    <div
                      key={key}
                      className='flex items-center justify-between border border-border-subtle bg-background/50 px-3 py-2'
                    >
                      <dt className='text-muted-foreground'>
                        {t(`operations:imports.counts.${key}`)}
                      </dt>
                      <dd className='font-semibold text-foreground tabular-nums'>
                        {counts[key]}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className='text-sm text-muted-foreground'>
                  {t('operations:imports.successDescription')}
                </p>
              </section>
            ) : (
              <>
                <fieldset className='space-y-3' disabled={busy}>
                  <legend className='text-sm font-semibold text-foreground'>
                    {t('operations:imports.resources.legend')}
                  </legend>
                  <div className='grid gap-3 sm:grid-cols-2'>
                    {importResources.map((resource) => (
                      <div
                        key={resource.key}
                        className='flex items-start gap-2.5 border border-border-subtle p-3'
                      >
                        <Checkbox
                          id={`${fileId}-${resource.key}`}
                          checked={selected.includes(resource.key)}
                          onCheckedChange={(checked) =>
                            toggle(resource.key, checked === true)
                          }
                        />
                        <div className='space-y-0.5'>
                          <Label htmlFor={`${fileId}-${resource.key}`}>
                            {t(`operations:imports.resources.${resource.key}`)}
                          </Label>
                          <p className='text-xs text-muted-foreground'>
                            {t('operations:imports.sheetHint', {
                              sheet: resource.sheet,
                            })}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </fieldset>

                <div className='flex flex-wrap items-center gap-3'>
                  <Button
                    type='button'
                    variant='outline'
                    disabled={busy || selected.length === 0}
                    onClick={() => template.mutate(selected)}
                  >
                    {template.isPending
                      ? t('operations:imports.downloading')
                      : t('operations:imports.download')}
                  </Button>
                  <p className='text-sm text-muted-foreground'>
                    {t('operations:imports.downloadHint')}
                  </p>
                </div>

                <div className='space-y-2'>
                  <Label htmlFor={fileId}>{t('operations:imports.file')}</Label>
                  <Input
                    key={fileInputKey}
                    id={fileId}
                    type='file'
                    accept='.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
                    disabled={busy}
                    onChange={(event) => {
                      setFile(event.target.files?.[0] ?? null)
                      setValidation(null)
                      upload.reset()
                    }}
                  />
                  <p className='text-xs text-muted-foreground'>
                    {t('operations:imports.fileHint')}
                  </p>
                  {file !== null && (
                    <p className='text-sm text-muted-foreground'>
                      {t('operations:imports.selectedFile', {
                        name: file.name,
                      })}
                    </p>
                  )}
                </div>

                {(validation !== null || upload.error != null) && (
                  <p
                    role='alert'
                    className='border border-destructive/40 bg-destructive/10 p-3.5 text-sm text-destructive'
                  >
                    {validation ?? errorMessage(upload.error)}
                  </p>
                )}

                {issues !== null && (
                  <section className='space-y-3'>
                    <h3 className='text-sm font-semibold text-foreground'>
                      {t('operations:imports.issuesTitle')}
                    </h3>
                    {issues.truncated && (
                      <p className='text-sm text-muted-foreground'>
                        {t('operations:imports.issuesTruncated', {
                          count: issues.issueCount,
                        })}
                      </p>
                    )}
                    <div className='overflow-x-auto border border-border-subtle'>
                      <table className='w-full text-sm'>
                        <caption className='sr-only'>
                          {t('operations:imports.issuesTitle')}
                        </caption>
                        <thead>
                          <tr className='border-b border-border-subtle bg-muted/30 text-start text-xs text-muted-foreground'>
                            <th
                              scope='col'
                              className='px-3 py-2 text-start font-medium'
                            >
                              {t('operations:imports.issue.sheet')}
                            </th>
                            <th
                              scope='col'
                              className='px-3 py-2 text-end font-medium'
                            >
                              {t('operations:imports.issue.row')}
                            </th>
                            <th
                              scope='col'
                              className='px-3 py-2 text-start font-medium'
                            >
                              {t('operations:imports.issue.column')}
                            </th>
                            <th
                              scope='col'
                              className='px-3 py-2 text-start font-medium'
                            >
                              {t('operations:imports.issue.message')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className='divide-y divide-border-subtle'>
                          {issues.issues.map((issue, index) => (
                            <tr
                              key={`${issue.sheet ?? ''}-${issue.row ?? ''}-${issue.column ?? ''}-${index}`}
                            >
                              <td className='px-3 py-2'>
                                {issue.sheet ?? '—'}
                              </td>
                              <td className='px-3 py-2 text-end tabular-nums'>
                                {issue.row ?? '—'}
                              </td>
                              <td className='px-3 py-2'>
                                {issue.column ?? '—'}
                              </td>
                              <td className='px-3 py-2'>
                                {translatedServerMessage(issue.message) ??
                                  issue.message}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
          <SheetFooter className='border-t border-border-subtle'>
            {completed ? (
              <>
                <Button type='button' variant='outline' onClick={reset}>
                  {t('operations:imports.reset')}
                </Button>
                <Button type='button' onClick={() => onOpenChange(false)}>
                  {t('operations:imports.close')}
                </Button>
              </>
            ) : (
              <>
                <Button
                  type='button'
                  variant='outline'
                  disabled={busy}
                  onClick={() => onOpenChange(false)}
                >
                  {t('operations:common.cancel')}
                </Button>
                <Button type='submit' disabled={busy}>
                  {upload.isPending
                    ? t('operations:imports.pending')
                    : t('operations:imports.submit')}
                </Button>
              </>
            )}
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
