import { useMemo, useState } from 'react'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { toast } from 'sonner'
import { useOptionalBranch, type BranchContext } from '@/lib/branch-boundary'
import {
  branchCacheScope,
  branchCacheScopeFor,
  captureBranchScope,
  isBranchScopeCurrent,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
import { useOrganizationSlug } from '@/lib/organization-boundary'
import { organizationLocation } from '@/lib/organization-navigation'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { BranchInactiveNotice } from '@/components/layout/branch-gate'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { currentBalanceLabel } from '@/features/finance/model'
import { errorMessage, personnelApi } from './api'
import { PersonnelCreateSheet } from './components/personnel-create-sheet'
import type { Personnel, PersonnelCreate } from './model'

function personnelColumns(
  organizationSlug: string,
  companyMode: boolean
): SortableColumn<Personnel>[] {
  return [
    {
      id: 'contact',
      header: t('operations:personnel.list.columns.contact'),
      accessorFn: (row) => row.contact.displayName,
      cell: ({ getValue }) => (
        <span className='font-medium'>{String(getValue() ?? '')}</span>
      ),
    },
    ...(companyMode
      ? [
          {
            id: 'branch',
            header: t('operations:personnel.list.columns.branch'),
            accessorFn: (row: Personnel) => row.branch.name,
            cell: ({ row }: { row: { original: Personnel } }) =>
              row.original.branch.name,
          } satisfies SortableColumn<Personnel>,
        ]
      : []),
    {
      id: 'balance',
      header: t('operations:personnel.list.columns.balance'),
      meta: { numeric: true },
      accessorFn: (row) => row.ledger.balance,
      cell: ({ row }) => (
        <span className='tabular-nums'>
          {currentBalanceLabel(row.original.ledger.balance)} TRY
        </span>
      ),
    },
    {
      id: 'state',
      header: t('operations:personnel.list.columns.state'),
      accessorFn: (row) =>
        row.active
          ? t('operations:personnel.state.active')
          : t('operations:personnel.state.inactive'),
      cell: ({ row }) => (
        <StatusBadge tone={row.original.active ? 'positive' : 'neutral'}>
          {row.original.active
            ? t('operations:personnel.state.active')
            : t('operations:personnel.state.inactive')}
        </StatusBadge>
      ),
    },
    {
      id: 'actions',
      header: t('operations:personnel.list.columns.actions'),
      enableSorting: false,
      cell: ({ row }) => (
        <Button asChild size='icon' variant='ghost'>
          <Link
            {...organizationLocation(
              organizationSlug,
              row.original.branch.uuid,
              '/personnel/$personnelId',
              { personnelId: row.original.uuid }
            )}
            aria-label={t('operations:personnel.list.detailsLabel', {
              name: row.original.contact.displayName,
            })}
            title={t('operations:personnel.list.details')}
          >
            <ArrowRightIcon size={16} aria-hidden='true' />
          </Link>
        </Button>
      ),
    },
  ]
}

export function PersonnelPage() {
  const branch = useOptionalBranch()
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <PersonnelDirectory branch={branch} />
      </Main>
    </>
  )
}

function PersonnelDirectory({ branch }: { branch: BranchContext | null }) {
  const organizationSlug = useOrganizationSlug()
  const client = useQueryClient()
  const branchUuid = branch?.branchUuid ?? null
  const companyMode = branchUuid === null
  const scope = branchCacheScope(branchUuid)
  const writable = branch === null || branch.branch.active
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const [createCapture, setCreateCapture] =
    useState<CapturedBranchScope | null>(null)
  const columns = useMemo(
    () => personnelColumns(organizationSlug, companyMode),
    [organizationSlug, companyMode]
  )
  const personnel = useQuery({
    queryKey: ['personnel', scope, branchUuid, 'list', page, pageSize, search],
    queryFn: () => personnelApi.list({ branchUuid, page, search, pageSize }),
    placeholderData: keepPreviousData,
  })
  const create = useMutation({
    mutationFn: (input: {
      body: PersonnelCreate
      branchUuid: string
      captured: CapturedBranchScope
    }) => personnelApi.create(input.branchUuid, input.body),
    onSuccess: async (_personnel, input) => {
      const destination = branchCacheScopeFor(
        input.captured.organizationScope,
        input.branchUuid
      )
      await Promise.all([
        client.invalidateQueries({
          queryKey: ['personnel', destination],
        }),
        client.invalidateQueries({
          queryKey: ['personnel', input.captured.companyScope],
        }),
        client.invalidateQueries({
          queryKey: ['personnel', input.captured.organizationScope, 'contacts'],
        }),
        client.invalidateQueries({
          queryKey: ['finance', input.captured.organizationScope],
        }),
        client.invalidateQueries({ queryKey: ['contacts'] }),
        client.invalidateQueries({ queryKey: ['finance-admin', 'ledgers'] }),
      ])
      if (!isBranchScopeCurrent(input.captured)) return
      setCreateCapture(null)
      toast.success(t('operations:personnel.list.created'))
    },
    onError: (caught, input) => {
      if (!isBranchScopeCurrent(input.captured)) return
      toast.error(errorMessage(caught))
    },
  })
  const data = personnel.data

  return (
    <div className='space-y-6'>
      <PageHeader
        title={t('operations:personnel.index.title')}
        description={
          branch === null
            ? t('operations:personnel.index.companyDescription')
            : t('operations:personnel.index.description')
        }
        actions={
          <Button
            type='button'
            disabled={!writable}
            onClick={() => {
              create.reset()
              setCreateCapture(captureBranchScope(branchUuid))
            }}
          >
            {t('operations:personnel.list.create')}
          </Button>
        }
      />
      {branch !== null && !branch.branch.active && (
        <BranchInactiveNotice branchName={branch.branch.name} />
      )}
      {personnel.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('operations:personnel.list.loading')}
        </p>
      )}
      {personnel.isError && (
        <PageErrorState
          message={errorMessage(personnel.error)}
          retryLabel={t('operations:common.retry')}
          onRetry={() => void personnel.refetch()}
        />
      )}
      <SortableDataTable
        data={data?.items ?? []}
        columns={columns}
        getRowId={(row) => row.uuid}
        caption={
          companyMode
            ? t('operations:personnel.list.captionCompany')
            : t('operations:personnel.list.caption', {
                branch: branch?.branch.name ?? '',
              })
        }
        emptyMessage={
          search
            ? t('operations:personnel.list.emptySearch')
            : data?.total
              ? t('operations:personnel.list.emptyPage')
              : companyMode
                ? t('operations:personnel.list.emptyCompany')
                : t('operations:personnel.list.empty')
        }
        search={{
          label: t('operations:personnel.list.searchLabel'),
          placeholder: t('operations:personnel.list.searchPlaceholder'),
          value: search,
          onChange: (value) => {
            setSearch(value)
            setPage(0)
          },
        }}
        pagination={{
          pageIndex: page,
          pageSize,
          total: data?.total ?? 0,
          loading: personnel.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
      <p className='text-sm text-muted-foreground'>
        {t('operations:personnel.list.balanceHint')}
      </p>
      {createCapture !== null && (
        <PersonnelCreateSheet
          fixedBranch={
            branch === null
              ? null
              : {
                  uuid: branch.branchUuid,
                  name: branch.branch.name,
                  active: branch.branch.active,
                }
          }
          pending={create.isPending}
          error={create.error}
          onClose={() => {
            setCreateCapture(null)
            create.reset()
          }}
          onTargetChange={() => create.reset()}
          onSubmit={({ body, branchUuid: destination }) =>
            create.mutate({
              body,
              branchUuid: destination,
              captured: createCapture,
            })
          }
        />
      )}
    </div>
  )
}
