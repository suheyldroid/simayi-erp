import { useState } from 'react'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  captureBranchScope,
  isBranchScopeCurrent,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
import { invalidateBranchStockCaches } from '@/lib/item-stock-cache'
import { branchesListQueryOptions } from '@/features/branches/api'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { FieldInput } from '@/components/field-input'
import {
  ItemSelect,
  type ItemOption,
} from '@/features/items/components/item-select'
import { errorMessage, stockApi } from '../api'
import { branchStockBalanceKey } from '../cache'
import { StockPageModel } from '../model'
import type { BranchStockContext } from './stock-panel'

const BRANCH_PAGE_SIZE = 20

type AddRequest = {
  itemUuid: string
  branchUuid: string
  branchName: string
  version: number
  quantity: string
  notes?: string
  captured: CapturedBranchScope
}

/**
 * Stock entry form. A branch path fixes the destination; the company path
 * picks one active branch explicitly, so no stock is ever spread across
 * branches. The picked item is only an option; one real branch balance read
 * captures the uuid, balance and branch version used for the submit intent. A
 * failed submission retries with that same captured version instead of reading
 * a newer version that could double-add a committed adjustment.
 */
export function StockAddDialog({
  branch,
  onClose,
}: {
  branch: BranchStockContext | null
  onClose: () => void
}) {
  const client = useQueryClient()
  // The page that opened the form can be the company scope even when the write
  // targets one branch, so close/toast settle against the opening UI scope.
  const [uiScope] = useState(() => captureBranchScope(branch?.uuid ?? null))
  const [branchPage, setBranchPage] = useState(0)
  const [branchSearch, setBranchSearch] = useState('')
  const [destination, setDestination] = useState<BranchStockContext | null>(
    branch
  )
  const [selected, setSelected] = useState<ItemOption | null>(null)
  const [submittedVersion, setSubmittedVersion] = useState<number | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)
  const branches = useQuery({
    ...branchesListQueryOptions({
      page: branchPage,
      search: branchSearch,
      limit: BRANCH_PAGE_SIZE,
      active: true,
    }),
    enabled: branch === null,
    placeholderData: keepPreviousData,
  })
  const detail = useQuery({
    queryKey: branchStockBalanceKey(
      destination?.uuid ?? 'none',
      selected?.uuid ?? 'none'
    ),
    queryFn: () =>
      stockApi.balance(
        selected?.uuid as string,
        destination?.uuid as string
      ),
    enabled: destination != null && destination.active && selected != null,
    // Every item/destination selection reads the branch balance again; a
    // cached figure must never become this form's captured version.
    staleTime: 0,
    refetchOnWindowFocus: false,
  })
  const addition = useMutation({
    mutationFn: (request: AddRequest) =>
      stockApi.adjust(request.itemUuid, request.branchUuid, 'add', {
        version: request.version,
        quantity: request.quantity,
        ...(request.notes === undefined ? {} : { notes: request.notes }),
      }),
    onSuccess: async (next, request) => {
      await invalidateBranchStockCaches(client, request.captured)
      if (!isBranchScopeCurrent(uiScope)) return
      onClose()
      toast.success(
        t('catalog:stock.addDialog.addedToast', {
          item: next.name,
          branch: request.branchName,
        })
      )
    },
  })
  const live = detail.data
  const unavailable =
    detail.isPending || detail.isFetching || detail.isError || live == null
  const unitUnresolved = live != null && live.unitUuid == null
  const branchTotal = branches.data?.total ?? 0
  const pageBranches: BranchStockContext[] = (branches.data?.items ?? []).map(
    (item) => ({
      uuid: item.uuid,
      name: item.name,
      active: item.active,
    })
  )
  // Keep an already picked destination selectable when paging or searching
  // moves it out of the current page.
  const destinations: BranchStockContext[] =
    destination != null &&
    !pageBranches.some((item) => item.uuid === destination.uuid)
      ? [destination, ...pageBranches]
      : pageBranches
  const hasNextBranch = (branchPage + 1) * BRANCH_PAGE_SIZE < branchTotal
  const destinationReady = destination != null && destination.active
  const chooseDestination = (next: BranchStockContext | null) => {
    if (next?.uuid === destination?.uuid) return
    // A new destination is a new intent: clear any captured version, draft and
    // error from the previous branch.
    setDestination(next)
    setSelected(null)
    setSubmittedVersion(null)
    setValidationError(null)
    addition.reset()
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !addition.isPending) onClose()
      }}
    >
      <DialogContent
        className='flex max-h-[90dvh] w-[calc(100%-2rem)] flex-col gap-0 p-0 sm:max-w-3xl'
        onEscapeKeyDown={(event) => {
          if (addition.isPending) event.preventDefault()
        }}
        onInteractOutside={(event) => {
          if (addition.isPending) event.preventDefault()
        }}
      >
        <DialogHeader className='border-b p-4'>
          <DialogTitle>{t('catalog:stock.addDialog.title')}</DialogTitle>
          <DialogDescription>
            {branch == null
              ? t('catalog:stock.addDialog.descriptionCompany')
              : t('catalog:stock.addDialog.descriptionBranch', {
                  branch: branch.name,
                })}
          </DialogDescription>
        </DialogHeader>
        <form
          key={selected?.uuid ?? 'none'}
          className='flex min-h-0 flex-1 flex-col'
          onSubmit={(event) => {
            event.preventDefault()
            if (addition.isPending || unavailable || live == null) return
            if (destination == null || !destination.active) return
            const form = new FormData(event.currentTarget)
            const notes = String(form.get('notes') ?? '').trim()
            try {
              const parsed = StockPageModel.addInput.parse({
                quantity: String(form.get('quantity') ?? ''),
                ...(notes === '' ? {} : { notes }),
              })
              const version = submittedVersion ?? live.version
              setSubmittedVersion(version)
              setValidationError(null)
              addition.mutate({
                itemUuid: live.itemUuid,
                branchUuid: destination.uuid,
                branchName: destination.name,
                version,
                quantity: parsed.quantity,
                captured: captureBranchScope(destination.uuid),
                ...(parsed.notes === undefined ? {} : { notes: parsed.notes }),
              })
            } catch (error) {
              setValidationError(errorMessage(error))
            }
          }}
        >
          <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-4'>
            {branch == null && (
              <div className='space-y-2'>
                <Label htmlFor='stock-add-destination'>
                  {t('catalog:stock.addDialog.destinationLabel')}
                </Label>
                <Select
                  value={destination?.uuid ?? ''}
                  disabled={
                    addition.isPending || branches.isPending || branches.isError
                  }
                  onValueChange={(value) =>
                    chooseDestination(
                      destinations.find((item) => item.uuid === value) ?? null
                    )
                  }
                >
                  <SelectTrigger
                    id='stock-add-destination'
                    title={destination?.name}
                    className='w-full min-w-0 *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:max-w-full *:data-[slot=select-value]:overflow-hidden'
                  >
                    <SelectValue
                      placeholder={t(
                        'catalog:stock.addDialog.destinationPlaceholder'
                      )}
                    />
                  </SelectTrigger>
                  <SelectContent className='max-w-[calc(100vw-1rem)] [&>div]:max-w-full'>
                    {destinations.map((item) => (
                      <SelectItem
                        key={item.uuid}
                        value={item.uuid}
                        className='[&>span:last-child]:min-w-0 [&>span:last-child]:flex-1'
                      >
                        <span className='block w-full max-w-full min-w-0 truncate'>
                          {item.name}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  aria-label={t('catalog:stock.addDialog.destinationSearchLabel')}
                  placeholder={t(
                    'catalog:stock.addDialog.destinationSearchPlaceholder'
                  )}
                  value={branchSearch}
                  maxLength={100}
                  disabled={addition.isPending}
                  onChange={(event) => {
                    setBranchSearch(event.target.value)
                    setBranchPage(0)
                  }}
                />
                {branches.isPending && (
                  <p role='status' className='text-sm'>
                    {t('catalog:stock.addDialog.branchesLoading')}
                  </p>
                )}
                {branches.isError && (
                  <p role='alert' className='text-sm'>
                    {errorMessage(branches.error)}{' '}
                    <Button
                      type='button'
                      variant='outline'
                      disabled={addition.isPending}
                      onClick={() => void branches.refetch()}
                    >
                      {t('catalog:common.retry')}
                    </Button>
                  </p>
                )}
                {branches.isSuccess &&
                  branchTotal === 0 &&
                  (branchSearch.trim() === '' ? (
                    <p role='alert' className='text-sm text-destructive'>
                      {t('catalog:stock.addDialog.noActiveBranch')}
                    </p>
                  ) : (
                    <p role='status' className='text-sm text-muted-foreground'>
                      {t('catalog:stock.addDialog.destinationEmpty')}
                    </p>
                  ))}
                {(branchPage > 0 || branchTotal > BRANCH_PAGE_SIZE) && (
                  <div className='flex items-center justify-between gap-2'>
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      disabled={
                        branchPage === 0 ||
                        branches.isFetching ||
                        addition.isPending
                      }
                      onClick={() =>
                        setBranchPage((current) => Math.max(0, current - 1))
                      }
                    >
                      {t('catalog:common.previous')}
                    </Button>
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      disabled={
                        !hasNextBranch ||
                        branches.isFetching ||
                        addition.isPending
                      }
                      onClick={() => setBranchPage((current) => current + 1)}
                    >
                      {t('catalog:common.next')}
                    </Button>
                  </div>
                )}
              </div>
            )}
            <ItemSelect
              label={t('catalog:stock.addDialog.itemLabel')}
              value={selected}
              activeOnly={false}
              disabled={addition.isPending || !destinationReady}
              onChange={(next) => {
                if (next?.uuid !== selected?.uuid) {
                  setSubmittedVersion(null)
                  setValidationError(null)
                  addition.reset()
                }
                setSelected(next)
              }}
            />
            {selected != null && detail.isPending && (
              <p role='status'>{t('catalog:stock.panel.loadingBalance')}</p>
            )}
            {selected != null && detail.isError && (
              <p role='alert'>
                {errorMessage(detail.error)}{' '}
                <Button
                  type='button'
                  variant='outline'
                  onClick={() => void detail.refetch()}
                >
                  {t('catalog:common.retry')}
                </Button>
              </p>
            )}
            {live && !detail.isError && (
              <p className='text-sm text-muted-foreground'>
                {t('catalog:stock.addDialog.balanceLine', {
                  item: live.name,
                  branch: destination?.name ?? '',
                  stock: live.stock,
                  unit: live.units
                    ? ` ${live.units}`
                    : t('catalog:stock.addDialog.unitUnresolvedSuffix'),
                  minimum: live.minimumStock,
                  version: live.version,
                })}
              </p>
            )}
            {live && !detail.isError && unitUnresolved && (
              <p role='alert' className='text-sm text-destructive'>
                {t('catalog:stock.addDialog.unitUnresolvedAlert')}
              </p>
            )}
            {addition.error != null && (
              <div role='alert' className='space-y-2 text-destructive'>
                <p>{errorMessage(addition.error)}</p>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  disabled={addition.isPending}
                  onClick={() => {
                    setSubmittedVersion(null)
                    addition.reset()
                    void detail.refetch()
                  }}
                >
                  {t('catalog:stock.addDialog.reloadBalance')}
                </Button>
              </div>
            )}
            <fieldset
              key={`${destination?.uuid ?? 'none'}:${selected?.uuid ?? 'none'}`}
              disabled={addition.isPending || live == null || unitUnresolved}
              className='space-y-3'
            >
              <FieldInput
                field={{
                  name: 'quantity',
                  label: t('catalog:stock.addDialog.quantityToAdd'),
                  required: true,
                  pattern: '\\d*[.,]\\d{1,5}|\\d+',
                }}
              />
              <FieldInput
                field={{
                  name: 'notes',
                  label: t('catalog:stock.actions.notes'),
                  maxLength: 512,
                }}
              />
            </fieldset>
            {validationError != null && (
              <p role='alert' className='text-destructive'>
                {validationError}
              </p>
            )}
          </div>
          <DialogFooter className='border-t p-4'>
            <Button
              type='button'
              variant='outline'
              onClick={onClose}
              disabled={addition.isPending}
            >
              {t('catalog:common.cancel')}
            </Button>
            <Button
              type='submit'
              disabled={
                addition.isPending ||
                unavailable ||
                unitUnresolved ||
                !destinationReady
              }
            >
              {t('catalog:stock.addDialog.title')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
