import { useId, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { toast } from 'sonner'
import {
  branchCacheScope,
  branchCacheScopeFor,
  captureBranchScope,
  isBranchScopeCurrent,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
import { organizationLocation } from '@/lib/organization-navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import {
  assetApi,
  assetKeys,
  invalidateAssetOrganizationCaches,
} from '@/features/assets/api'
import { AssetValues } from '@/features/assets/components/asset-values'
import { branchesListQueryOptions } from '@/features/branches/api'
import { errorMessage, personnelApi } from '../api'
import {
  PersonnelModel,
  type Personnel,
  type PersonnelTransferInput,
} from '../model'

const OPEN_CUSTODY_PAGE_SIZE = 100

export function PersonnelTransferSheet({
  personnel,
  organizationSlug,
  branchUuid,
  onClose,
}: {
  personnel: Personnel
  organizationSlug: string
  branchUuid: string | null
  onClose: () => void
}) {
  const formId = useId()
  const client = useQueryClient()
  const navigate = useNavigate()
  const today = new Date().toISOString().slice(0, 10)
  const [targetUuid, setTargetUuid] = useState('')
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)

  const branches = useQuery({
    ...branchesListQueryOptions({ limit: 100, active: true }),
    enabled: true,
  })
  const targets = (branches.data?.items ?? []).filter(
    (branch) => branch.active && branch.uuid !== personnel.branch.uuid
  )
  const target = targets.find((branch) => branch.uuid === targetUuid) ?? null

  const custody = useQuery({
    queryKey: assetKeys.assignments(
      branchCacheScope(null),
      null,
      undefined,
      personnel.uuid,
      0,
      OPEN_CUSTODY_PAGE_SIZE
    ),
    queryFn: () =>
      assetApi.assignments({
        branchUuid: null,
        personnelUuid: personnel.uuid,
        page: 0,
        pageSize: OPEN_CUSTODY_PAGE_SIZE,
      }),
  })
  const openRows = (custody.data?.items ?? []).filter(
    (row) => row.remaining > 0
  )

  const transfer = useMutation({
    mutationFn: (input: {
      uuid: string
      branchUuid: string | null
      body: PersonnelTransferInput
      sourceBranchUuid: string
      destinationBranchUuid: string
      destinationBranchName: string
      captured: CapturedBranchScope
    }) => personnelApi.transfer(input.branchUuid, input.uuid, input.body),
    onSuccess: async (_saved, input) => {
      const sourceScope = branchCacheScopeFor(
        input.captured.organizationScope,
        input.sourceBranchUuid
      )
      const destinationScope = branchCacheScopeFor(
        input.captured.organizationScope,
        input.destinationBranchUuid
      )
      await Promise.all([
        client.invalidateQueries({ queryKey: ['personnel', sourceScope] }),
        client.invalidateQueries({ queryKey: ['personnel', destinationScope] }),
        client.invalidateQueries({
          queryKey: ['personnel', input.captured.companyScope],
        }),
        invalidateAssetOrganizationCaches(
          client,
          input.captured.organizationScope
        ),
      ])
      if (!isBranchScopeCurrent(input.captured)) return
      toast.success(
        t('operations:personnel.detail.transferForm.created', {
          branch: input.destinationBranchName,
        })
      )
      onClose()
      if (input.captured.branchUuid !== null) {
        void navigate(
          organizationLocation(
            organizationSlug,
            input.destinationBranchUuid,
            '/personnel/$personnelId',
            { personnelId: input.uuid }
          )
        )
      }
    },
  })
  const pending = transfer.isPending

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    if (target === null) {
      setValidationError(
        t('operations:personnel.detail.transferForm.chooseTarget')
      )
      return
    }
    const trimmedDate = date.trim()
    if (trimmedDate === '') {
      setValidationError(
        t('operations:personnel.detail.transferForm.dateRequired')
      )
      return
    }
    if (trimmedDate > today) {
      setValidationError(
        t('operations:personnel.detail.transferForm.futureDate')
      )
      return
    }
    const parsed = PersonnelModel.transferInput.safeParse({
      version: personnel.version,
      toBranchUuid: target.uuid,
      date: trimmedDate,
      ...(note.trim() ? { note: note.trim() } : {}),
    })
    if (!parsed.success) {
      setValidationError(errorMessage(parsed.error))
      return
    }
    const body = parsed.data
    setValidationError(null)
    transfer.mutate({
      uuid: personnel.uuid,
      branchUuid,
      body,
      sourceBranchUuid: personnel.branch.uuid,
      destinationBranchUuid: target.uuid,
      destinationBranchName: target.name,
      captured: captureBranchScope(branchUuid),
    })
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <SheetContent
        className='w-full gap-0 sm:max-w-2xl'
        onEscapeKeyDown={(event) => {
          if (pending) event.preventDefault()
        }}
        onInteractOutside={(event) => {
          if (pending) event.preventDefault()
        }}
      >
        <SheetHeader>
          <SheetTitle>
            {t('operations:personnel.detail.transferForm.title')}
          </SheetTitle>
          <SheetDescription>
            {t('operations:personnel.detail.transferForm.description', {
              name: personnel.contact.displayName,
            })}
          </SheetDescription>
        </SheetHeader>
        <form className='flex min-h-0 flex-1 flex-col' onSubmit={submit}>
          <div className='min-h-0 flex-1 overflow-y-auto p-4 sm:p-6'>
            <fieldset disabled={pending} className='space-y-5'>
              <div className='space-y-1.5 border border-border-subtle bg-card p-3 text-sm'>
                <p className='text-xs text-muted-foreground'>
                  {t('operations:personnel.detail.transferForm.currentBranch')}
                </p>
                <p className='font-medium'>{personnel.branch.name}</p>
              </div>

              <div className='space-y-2'>
                <Label htmlFor={`${formId}-target`}>
                  {t('operations:personnel.detail.transferForm.targetBranch')}
                </Label>
                {branches.isPending ? (
                  <p role='status' className='text-sm text-muted-foreground'>
                    {t(
                      'operations:personnel.detail.transferForm.branchLoading'
                    )}
                  </p>
                ) : branches.isError ? (
                  <div
                    role='alert'
                    className='space-y-2 text-sm text-destructive'
                  >
                    <p>
                      {t(
                        'operations:personnel.detail.transferForm.branchError'
                      )}{' '}
                      {errorMessage(branches.error)}
                    </p>
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      onClick={() => void branches.refetch()}
                    >
                      {t('operations:common.retry')}
                    </Button>
                  </div>
                ) : targets.length === 0 ? (
                  <p className='border border-dashed border-border p-3 text-sm text-muted-foreground'>
                    {t('operations:personnel.detail.transferForm.noTargets')}
                  </p>
                ) : (
                  <Select
                    value={targetUuid}
                    disabled={pending}
                    onValueChange={(value) => {
                      setTargetUuid(value)
                      setValidationError(null)
                      transfer.reset()
                    }}
                  >
                    <SelectTrigger id={`${formId}-target`} className='w-full'>
                      <SelectValue
                        placeholder={t(
                          'operations:personnel.detail.transferForm.targetBranchPlaceholder'
                        )}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {targets.map((branch) => (
                        <SelectItem key={branch.uuid} value={branch.uuid}>
                          {branch.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <p className='text-xs text-muted-foreground'>
                  {t('operations:personnel.detail.transferForm.branchHint')}
                </p>
              </div>

              <div className='space-y-2'>
                <Label htmlFor={`${formId}-date`}>
                  {t('operations:personnel.detail.transferForm.date')}
                </Label>
                <Input
                  id={`${formId}-date`}
                  name='date'
                  type='date'
                  value={date}
                  max={today}
                  onChange={(event) => {
                    setDate(event.target.value)
                    setValidationError(null)
                    transfer.reset()
                  }}
                  required
                />
                <p className='text-xs text-muted-foreground'>
                  {t('operations:personnel.detail.transferForm.dateHint')}
                </p>
              </div>

              <div className='space-y-2'>
                <Label htmlFor={`${formId}-note`}>
                  {t('operations:personnel.detail.transferForm.note')}
                </Label>
                <Textarea
                  id={`${formId}-note`}
                  name='note'
                  value={note}
                  onChange={(event) => {
                    setNote(event.target.value)
                    setValidationError(null)
                    transfer.reset()
                  }}
                  maxLength={500}
                  rows={3}
                  placeholder={t(
                    'operations:personnel.detail.transferForm.notePlaceholder'
                  )}
                />
              </div>

              <div className='space-y-3 border border-status-warning/40 bg-status-warning/10 p-4'>
                <div className='space-y-1'>
                  <p className='text-sm font-medium text-status-warning'>
                    {t(
                      'operations:personnel.detail.transferForm.openCustodyTitle'
                    )}
                  </p>
                  <p className='text-xs leading-relaxed text-status-warning'>
                    {t(
                      'operations:personnel.detail.transferForm.openCustodyWarning'
                    )}
                  </p>
                </div>
                {custody.isPending ? (
                  <p role='status' className='text-sm text-muted-foreground'>
                    {t(
                      'operations:personnel.detail.transferForm.openCustodyLoading'
                    )}
                  </p>
                ) : custody.isError ? (
                  <div
                    role='alert'
                    className='space-y-2 text-sm text-destructive'
                  >
                    <p>{errorMessage(custody.error)}</p>
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      onClick={() => void custody.refetch()}
                    >
                      {t('operations:common.retry')}
                    </Button>
                  </div>
                ) : openRows.length === 0 ? (
                  <p className='text-sm text-muted-foreground'>
                    {t(
                      'operations:personnel.detail.transferForm.openCustodyEmpty'
                    )}
                  </p>
                ) : (
                  <Table>
                    <caption className='sr-only'>
                      {t(
                        'operations:personnel.detail.transferForm.openCustodyCaption'
                      )}
                    </caption>
                    <TableHeader>
                      <TableRow>
                        <TableHead>
                          {t(
                            'operations:personnel.detail.transferForm.openCustodyColumns.asset'
                          )}
                        </TableHead>
                        <TableHead>
                          {t(
                            'operations:personnel.detail.transferForm.openCustodyColumns.stock'
                          )}
                        </TableHead>
                        <TableHead>
                          {t(
                            'operations:personnel.detail.transferForm.openCustodyColumns.branch'
                          )}
                        </TableHead>
                        <TableHead>
                          {t(
                            'operations:personnel.detail.transferForm.openCustodyColumns.remaining'
                          )}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {openRows.map((row) => (
                        <TableRow key={row.uuid}>
                          <TableCell className='font-medium'>
                            {row.asset.name}
                          </TableCell>
                          <TableCell className='whitespace-normal'>
                            <AssetValues
                              values={row.stock.values}
                              fields={row.asset.fields}
                            />
                          </TableCell>
                          <TableCell>{row.branch.name}</TableCell>
                          <TableCell className='tabular-nums'>
                            {row.remaining}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>
            </fieldset>

            {validationError !== null || transfer.error !== null ? (
              <p role='alert' className='mt-4 text-sm text-destructive'>
                {validationError ?? errorMessage(transfer.error)}
              </p>
            ) : null}
          </div>
          <SheetFooter>
            <Button
              type='button'
              variant='outline'
              disabled={pending}
              onClick={onClose}
            >
              {t('operations:common.cancel')}
            </Button>
            <Button type='submit' disabled={pending || branches.isPending}>
              {pending
                ? t('operations:personnel.detail.transferForm.submitting')
                : t('operations:personnel.detail.transferForm.submit')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
