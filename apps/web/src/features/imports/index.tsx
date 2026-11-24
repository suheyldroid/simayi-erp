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
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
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
  resources: readonly ImportResourceKey[]
) {
  const prefix = `${captured.organizationScope}::`
  const catalogChanged =
    resources.includes('items') || resources.includes('itemCategories')
  const invalidations = [
    client.invalidateQueries({ queryKey: ['item'] }),
    client.invalidateQueries({ queryKey: ['item-category'] }),
    client.invalidateQueries({ queryKey: ['supplier'] }),
    client.invalidateQueries({
      queryKey: ['branch', captured.organizationScope],
    }),
    client.invalidateQueries({
      predicate: (query) =>
        query.queryKey[0] === 'stock' &&
        typeof query.queryKey[1] === 'string' &&
        query.queryKey[1].startsWith(prefix),
    }),
    invalidateCapturedRecipeData(client, captured),
  ]
  // Items and categories are company-wide: every branch's recipe definitions
  // and pickers embed their names and units, so a branch-scoped import must
  // refresh every recipe scope of this company, not only the captured branch.
  if (captured.branchUuid !== null && catalogChanged)
    invalidations.push(
      invalidateCompanyRecipeData(client, captured.organizationScope)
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
    onSuccess: async (result, input) => {
      setCounts(result)
      await invalidateImportData(client, input.scope, input.resources)
      toast.success(t('operations:imports.successToast'))
    },
    onError: (error) => toast.error(errorMessage(error)),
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
          <div className='min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4'>
            <div className='space-y-1 text-sm'>
              <p>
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
              <section className='space-y-3' aria-live='polite'>
                <h3 className='text-lg font-medium'>
                  {t('operations:imports.successTitle')}
                </h3>
                <dl className='grid gap-1 text-sm sm:grid-cols-2'>
                  {countKeys.map((key) => (
                    <div key={key} className='flex gap-2'>
                      <dt className='text-muted-foreground'>
                        {t(`operations:imports.counts.${key}`)}:
                      </dt>
                      <dd className='font-medium'>{counts[key]}</dd>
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
                  <legend className='text-lg font-medium'>
                    {t('operations:imports.resources.legend')}
                  </legend>
                  <div className='grid gap-2 sm:grid-cols-2'>
                    {importResources.map((resource) => (
                      <div
                        key={resource.key}
                        className='flex items-start gap-2'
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

                <div className='flex flex-wrap items-center gap-2'>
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
                  <p role='alert' className='text-destructive'>
                    {validation ?? errorMessage(upload.error)}
                  </p>
                )}

                {issues !== null && (
                  <section className='space-y-2'>
                    <h3 className='text-lg font-medium'>
                      {t('operations:imports.issuesTitle')}
                    </h3>
                    {issues.truncated && (
                      <p className='text-sm text-muted-foreground'>
                        {t('operations:imports.issuesTruncated', {
                          count: issues.issueCount,
                        })}
                      </p>
                    )}
                    <div className='overflow-x-auto'>
                      <table className='w-full text-sm'>
                        <caption className='sr-only'>
                          {t('operations:imports.issuesTitle')}
                        </caption>
                        <thead>
                          <tr className='text-start text-muted-foreground'>
                            <th scope='col' className='pe-4 text-start'>
                              {t('operations:imports.issue.sheet')}
                            </th>
                            <th scope='col' className='pe-4 text-start'>
                              {t('operations:imports.issue.row')}
                            </th>
                            <th scope='col' className='pe-4 text-start'>
                              {t('operations:imports.issue.column')}
                            </th>
                            <th scope='col' className='text-start'>
                              {t('operations:imports.issue.message')}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {issues.issues.map((issue, index) => (
                            <tr
                              key={`${issue.sheet ?? ''}-${issue.row ?? ''}-${issue.column ?? ''}-${index}`}
                            >
                              <td className='pe-4'>{issue.sheet ?? '—'}</td>
                              <td className='pe-4'>{issue.row ?? '—'}</td>
                              <td className='pe-4'>{issue.column ?? '—'}</td>
                              <td>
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
          <SheetFooter className='border-t'>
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
