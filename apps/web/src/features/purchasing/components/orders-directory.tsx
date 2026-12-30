import { useId, useMemo, useState } from 'react'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { toast } from 'sonner'
import { useOptionalBranch } from '@/lib/branch-boundary'
import {
  captureBranchScope,
  isBranchScopeCurrent,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
import { invalidateBranchStockCaches } from '@/lib/item-stock-cache'
import { useOrganizationSlug } from '@/lib/organization-boundary'
import { organizationLocation } from '@/lib/organization-navigation'
import { organizationCacheScope } from '@/lib/tenant'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { FlagInput } from '@/components/flag-input'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { errorMessage, purchasingApi } from '../api'
import { invalidatePurchaseMutationCaches } from '../cache'
import {
  purchaseOrderStatusLabel,
  purchaseOrderStatusTone,
  type DirectReceiveInput,
  type OrderInput,
  type PurchaseOrder,
} from '../model'
import { DirectReceiveSheet } from './direct-receive-sheet'
import { PurchaseOrderForm, type PurchaseOrderSupplier } from './order-create'

function purchaseOrderColumns(
  organizationSlug: string
): SortableColumn<PurchaseOrder>[] {
  return [
    {
      id: 'reference',
      header: t('operations:purchasing.list.columns.reference'),
      accessorFn: (order) => order.reference || order.referenceInt,
      cell: ({ getValue }) => (
        <span className='font-medium text-foreground'>
          {String(getValue() ?? '')}
        </span>
      ),
    },
    {
      id: 'supplier',
      header: t('operations:purchasing.list.columns.supplier'),
      accessorFn: (order) => order.supplier?.name ?? '',
      cell: ({ row }) => row.original.supplier?.name ?? '—',
    },
    {
      id: 'origin',
      header: t('operations:purchasing.list.columns.origin'),
      accessorFn: (order) =>
        order.branch?.name ?? t('operations:purchasing.companyOrigin'),
      cell: ({ row }) =>
        row.original.branch?.name ?? t('operations:purchasing.companyOrigin'),
    },
    {
      id: 'status',
      header: t('operations:purchasing.list.columns.status'),
      accessorFn: (order) => purchaseOrderStatusLabel(order.status),
      cell: ({ row }) => (
        <StatusBadge tone={purchaseOrderStatusTone(row.original.status)}>
          {purchaseOrderStatusLabel(row.original.status)}
        </StatusBadge>
      ),
    },
    {
      id: 'total',
      header: t('operations:purchasing.list.columns.total'),
      accessorFn: (order) => order.totalPrice ?? '',
      enableSorting: false,
      meta: { numeric: true },
      cell: ({ row }) => (
        <span className='font-medium text-foreground'>
          {row.original.totalPrice ?? '—'}
        </span>
      ),
    },
    {
      id: 'target',
      header: t('operations:purchasing.list.columns.target'),
      accessorFn: (order) => order.targetDate ?? '',
      meta: { numeric: true },
      cell: ({ row }) => row.original.targetDate ?? '—',
    },
    {
      id: 'actions',
      header: t('operations:purchasing.list.columns.actions'),
      enableSorting: false,
      cell: ({ row }) => {
        const order = row.original
        const label = order.reference || order.referenceInt || order.uuid
        return (
          <Button asChild size='icon' variant='ghost'>
            <Link
              {...organizationLocation(
                organizationSlug,
                order.branchUuid,
                '/purchasing/$orderId',
                { orderId: order.uuid }
              )}
              aria-label={t('operations:purchasing.list.detailsLabel', {
                label,
              })}
              title={t('operations:purchasing.list.details')}
            >
              <ArrowRightIcon size={16} aria-hidden='true' />
            </Link>
          </Button>
        )
      },
    },
  ]
}

type OrdersDirectoryProps = {
  /**
   * Fixed supplier context. When set, the list only reads that supplier's
   * orders, defaults to every status, and creation cannot pick another
   * supplier. Callers gate and key this component by supplier uuid so a new
   * supplier starts from fresh page, search, and form state.
   */
  supplier?: PurchaseOrderSupplier
  emptyMessage?: string
  /** When provided, renders a top-level PageHeader with the create action. */
  title?: string
}

/**
 * Purchase order directory. Its filters and open create form are branch
 * context, so the inner directory remounts on branch transitions even inside
 * shells that keep their organization key (supplier detail).
 */
export function OrdersDirectory(props: OrdersDirectoryProps) {
  const branchUuid = useOptionalBranch()?.branch.uuid ?? null
  return <OrdersDirectoryContent key={branchUuid ?? 'company'} {...props} />
}

function OrdersDirectoryContent({
  supplier,
  emptyMessage = t('operations:purchasing.list.empty'),
  title,
}: OrdersDirectoryProps) {
  const organizationSlug = useOrganizationSlug()
  const branchContext = useOptionalBranch()
  const branch = branchContext?.branch ?? null
  const client = useQueryClient()
  const navigate = useNavigate()
  const originId = useId()
  const scope = organizationCacheScope()
  const supplierUuid = supplier?.uuid
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const defaultOpenOnly = supplier === undefined
  const [openOnly, setOpenOnly] = useState(defaultOpenOnly)
  // The selected branch never hides company-origin orders permanently: a branch
  // context starts on its own origin, while the explicit Company and All filters
  // keep every shared company-origin order discoverable.
  const defaultOrigin = branch ? 'branch' : 'all'
  const [origin, setOrigin] = useState<'all' | 'company' | 'branch'>(
    defaultOrigin
  )
  const [creating, setCreating] = useState(false)
  const [directReceiving, setDirectReceiving] = useState(false)
  // A branch-origin filter is only meaningful while that branch is selected.
  const effectiveOrigin = origin === 'branch' && branch ? 'branch' : origin
  const originBranchUuid =
    effectiveOrigin === 'branch' && branch ? branch.uuid : undefined
  const columns = useMemo(
    () => purchaseOrderColumns(organizationSlug),
    [organizationSlug]
  )
  const orders = useQuery({
    queryKey: [
      'purchasing',
      scope,
      'list',
      supplierUuid ?? null,
      page,
      pageSize,
      search,
      openOnly,
      effectiveOrigin,
      originBranchUuid ?? null,
    ],
    queryFn: () =>
      purchasingApi.orders({
        page,
        pageSize,
        search,
        open: openOnly,
        supplierUuid,
        branchUuid: originBranchUuid,
        company: effectiveOrigin === 'company' ? true : undefined,
      }),
    placeholderData: keepPreviousData,
  })
  const creation = useMutation({
    mutationFn: (input: { body: OrderInput; captured: CapturedBranchScope }) =>
      purchasingApi.createOrder(input.body),
    onSuccess: async (created, input) => {
      // Creation is not aborted by a branch switch (company client), so the
      // settlement only touches the company caches it was captured against and
      // never closes, toasts, or navigates the newly selected branch's UI.
      // Creation writes the finance reservation of the new order.
      await invalidatePurchaseMutationCaches(client, input.captured)
      if (!isBranchScopeCurrent(input.captured)) return
      setCreating(false)
      toast.success(t('operations:purchasing.list.created'))
      await navigate(
        // The created order's own origin decides the destination scope: a
        // company-origin order opens on the company path, never a branch path.
        organizationLocation(
          organizationSlug,
          created.branchUuid,
          '/purchasing/$orderId',
          { orderId: created.uuid }
        )
      )
    },
    onError: (caught, input) => {
      if (isBranchScopeCurrent(input.captured))
        toast.error(errorMessage(caught))
    },
  })
  const directReceive = useMutation({
    mutationFn: (input: {
      branchUuid: string
      body: DirectReceiveInput
      captured: CapturedBranchScope
    }) => purchasingApi.directReceive(input.branchUuid, input.body),
    onSuccess: async (created, input) => {
      // Direct receipt writes stock into the captured branch as well as the
      // order list, finance reservation and supplier ledger.
      await Promise.all([
        invalidatePurchaseMutationCaches(client, input.captured),
        invalidateBranchStockCaches(client, input.captured),
      ])
      if (!isBranchScopeCurrent(input.captured)) return
      setDirectReceiving(false)
      toast.success(
        created.status === 30
          ? t('operations:purchasing.direct.receivedClosed')
          : t('operations:purchasing.direct.receivedUnpriced')
      )
      await navigate(
        organizationLocation(
          organizationSlug,
          created.branchUuid ?? input.branchUuid,
          '/purchasing/$orderId',
          { orderId: created.uuid }
        )
      )
    },
    onError: (caught, input) => {
      if (isBranchScopeCurrent(input.captured))
        toast.error(errorMessage(caught))
    },
  })
  const data = orders.data
  const directAvailable = branch !== null && branch.active
  const directoryActions = (
    <>
      {directAvailable && (
        <Button
          type='button'
          onClick={() => {
            directReceive.reset()
            setDirectReceiving(true)
          }}
        >
          {t('operations.purchasing.direct.open')}
        </Button>
      )}
      <Button
        type='button'
        variant={directAvailable ? 'outline' : 'default'}
        onClick={() => {
          creation.reset()
          setCreating(true)
        }}
      >
        {t('operations.purchasing.list.create')}
      </Button>
    </>
  )
  return (
    <div className={title ? 'space-y-6' : 'space-y-4'}>
      {title ? (
        <PageHeader title={title} actions={directoryActions} />
      ) : (
        <div className='flex flex-wrap justify-end gap-2'>
          {directoryActions}
        </div>
      )}
      {orders.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('operations:purchasing.list.loading')}
        </p>
      )}
      {orders.isError && (
        <PageErrorState
          message={errorMessage(orders.error)}
          retryLabel={t('operations:common.retry')}
          onRetry={() => void orders.refetch()}
        />
      )}
      <SortableDataTable
        data={data?.items ?? []}
        columns={columns}
        getRowId={(order) => order.uuid}
        caption={t('operations:purchasing.list.caption')}
        emptyMessage={emptyMessage}
        search={{
          label: t('operations:purchasing.list.searchLabel'),
          placeholder: t('operations:purchasing.list.searchPlaceholder'),
          value: search,
          onChange: (value) => {
            setSearch(value)
            setPage(0)
          },
        }}
        filter={{
          active:
            openOnly !== defaultOpenOnly || effectiveOrigin !== defaultOrigin,
          onReset: () => {
            setOpenOnly(defaultOpenOnly)
            setOrigin(defaultOrigin)
            setPage(0)
          },
          children: (
            <div className='space-y-4'>
              <FlagInput
                name='openOnly'
                label={t('operations:purchasing.list.openOnly')}
                checked={openOnly}
                onChange={(value) => {
                  setOpenOnly(value)
                  setPage(0)
                }}
              />
              <div className='space-y-2'>
                <Label htmlFor={originId} className='font-normal'>
                  {t('operations:purchasing.list.origin')}
                </Label>
                <Select
                  value={effectiveOrigin}
                  onValueChange={(value) => {
                    setOrigin(value as 'all' | 'company' | 'branch')
                    setPage(0)
                  }}
                >
                  <SelectTrigger id={originId} className='w-full'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value='all'>
                      {t('operations:purchasing.list.originAll')}
                    </SelectItem>
                    <SelectItem value='company'>
                      {t('operations:purchasing.list.originCompany')}
                    </SelectItem>
                    {branch && (
                      <SelectItem value='branch'>
                        {t('operations:purchasing.list.originBranch', {
                          branch: branch.name,
                        })}
                      </SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>
          ),
        }}
        pagination={{
          pageIndex: page,
          pageSize,
          total: data?.total ?? 0,
          loading: orders.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
      {creating && (
        <PurchaseOrderForm
          pending={creation.isPending}
          error={creation.error}
          fixedSupplier={supplier}
          branch={branch}
          onClose={() => setCreating(false)}
          onSubmit={(body) =>
            creation.mutate({
              body,
              captured: captureBranchScope(branch?.uuid ?? null),
            })
          }
        />
      )}
      {directReceiving && branch && branch.active && (
        <DirectReceiveSheet
          branch={branch}
          fixedSupplier={supplier}
          pending={directReceive.isPending}
          error={directReceive.error}
          onClose={() => setDirectReceiving(false)}
          onSubmit={(body) =>
            directReceive.mutate({
              branchUuid: branch.uuid,
              body,
              captured: captureBranchScope(branch.uuid),
            })
          }
        />
      )}
    </div>
  )
}
