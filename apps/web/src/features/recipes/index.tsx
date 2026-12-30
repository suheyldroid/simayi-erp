import { useMemo, useState } from 'react'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { toast } from 'sonner'
import { useOptionalBranch, type BranchContext } from '@/lib/branch-boundary'
import {
  branchCacheScope,
  captureBranchScope,
  isBranchScopeCurrent,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { locale, t } from '@/lib/i18n'
import { useOrganizationSlug } from '@/lib/organization-boundary'
import { organizationLocation } from '@/lib/organization-navigation'
import { Button } from '@/components/ui/button'
import { StatusBadge, type StatusTone } from '@/components/ui/status-badge'
import {
  SortableDataTable,
  type SortableColumn,
} from '@/components/data-table/sortable-data-table'
import { BranchInactiveNotice } from '@/components/layout/branch-gate'
import { PageErrorState, PageHeader } from '@/components/layout/page-primitives'
import { ImportButton } from '@/features/imports/entry-button'
import { errorMessage, recipeApi } from './api'
import { invalidateCapturedRecipeData } from './cache'
import { RecipeSheet, type RecipeDraft } from './components/recipe-sheet'
import { RecipesModel, type RecipeSummary } from './model'

function scopeLabel(recipe: RecipeSummary) {
  if (recipe.scope === 'local') return t('catalog:recipes.scope.local')
  if (recipe.scope === 'customized')
    return t('catalog:recipes.scope.customized')
  return t('catalog:recipes.scope.company')
}

function scopeTone(scope: RecipeSummary['scope']): StatusTone {
  if (scope === 'local') return 'info'
  if (scope === 'customized') return 'warning'
  return 'neutral'
}

function activeLabel(recipe: RecipeSummary, branchMode: boolean) {
  if (!branchMode)
    return recipe.active
      ? t('catalog:common.active')
      : t('catalog:common.inactive')
  if (!recipe.sourceRecipeActive)
    return t('catalog:recipes.state.companyDisabled')
  if (recipe.scope === 'local')
    return recipe.active
      ? t('catalog:common.active')
      : t('catalog:common.inactive')
  return recipe.activation?.active
    ? t('catalog:common.active')
    : t('catalog:common.inactive')
}

function activeTone(recipe: RecipeSummary, branchMode: boolean): StatusTone {
  if (!branchMode) return recipe.active ? 'positive' : 'neutral'
  if (!recipe.sourceRecipeActive) return 'destructive'
  if (recipe.scope === 'local') return recipe.active ? 'positive' : 'neutral'
  return recipe.activation?.active ? 'positive' : 'neutral'
}

function sourceLabel(recipe: RecipeSummary, branchMode: boolean) {
  if (recipe.scope === 'customized')
    return t('catalog:recipes.state.copyOfCompany', {
      version: recipe.sourceVersion ?? '—',
    })
  if (recipe.scope === 'local') return t('catalog:recipes.scope.local')
  return branchMode
    ? t('catalog:recipes.scope.company')
    : t('catalog:recipes.state.sharedToAllBranches')
}

function draftBody(draft: RecipeDraft) {
  return RecipesModel.createInput.parse({
    name: draft.name,
    code: draft.code,
    description: draft.description,
    active: draft.active,
    sellable: draft.sellable,
    price: draft.price,
    ingredients: draft.ingredients,
  })
}

/**
 * Company context lists the canonical company templates and the local recipes
 * of every branch of the organization, each labelled with its owning branch. A
 * branch path lists its own effective catalog: shared templates, the branch's
 * customizations and its local recipes.
 */
export function Recipes() {
  const branch = useOptionalBranch()
  return <RecipeDirectory branch={branch} />
}

/**
 * A branch-local recipe always opens inside the path of the branch that owns
 * it; a company template stays on the company path in Company context and is
 * browsed within the current branch's settings path in branch context.
 */
function RecipeDetailsLink({
  organizationSlug,
  branchUuid,
  recipe,
}: {
  organizationSlug: string
  branchUuid: string | null
  recipe: RecipeSummary
}) {
  const ariaLabel = t('catalog:recipes.viewDetails', { name: recipe.name })
  const owner = recipe.branch?.uuid ?? branchUuid
  return (
    <Button asChild size='icon' variant='ghost'>
      <Link
        {...organizationLocation(
          organizationSlug,
          owner,
          '/settings/recipes/$recipeId',
          { recipeId: recipe.uuid }
        )}
        aria-label={ariaLabel}
        title={t('catalog:common.details')}
      >
        <ArrowRightIcon size={16} aria-hidden='true' />
      </Link>
    </Button>
  )
}

function RecipeDirectory({ branch }: { branch: BranchContext | null }) {
  const organizationSlug = useOrganizationSlug()
  const client = useQueryClient()
  const navigate = useNavigate()
  const branchUuid = branch?.branchUuid ?? null
  const branchMode = branchUuid !== null
  const scopeKey = branchCacheScope(branchUuid)
  const writable = branch === null || branch.branch.active
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const [createCapture, setCreateCapture] =
    useState<CapturedBranchScope | null>(null)
  const columns = useMemo<SortableColumn<RecipeSummary>[]>(
    () => [
      {
        id: 'name',
        header: t('catalog:recipes.columns.name'),
        accessorFn: (recipe) => recipe.name,
        cell: ({ getValue }) => (
          <span className='font-medium text-foreground'>
            {String(getValue() ?? '')}
          </span>
        ),
      },
      {
        id: 'code',
        header: t('catalog:recipes.columns.code'),
        accessorFn: (recipe) => recipe.code ?? '',
        cell: ({ getValue }) => String(getValue() ?? '') || '—',
      },
      {
        id: 'scope',
        header: t('catalog:recipes.columns.scope'),
        accessorFn: (recipe) => scopeLabel(recipe),
        cell: ({ row }) => (
          <StatusBadge tone={scopeTone(row.original.scope)}>
            {scopeLabel(row.original)}
          </StatusBadge>
        ),
      },
      ...(branchMode
        ? []
        : [
            {
              id: 'branch',
              header: t('catalog:recipes.columns.branch'),
              accessorFn: (recipe: RecipeSummary) =>
                recipe.branch?.name ?? t('catalog:recipes.branchAll'),
              cell: ({ row }: { row: { original: RecipeSummary } }) =>
                row.original.branch?.name ?? t('catalog:recipes.branchAll'),
            } satisfies SortableColumn<RecipeSummary>,
          ]),
      {
        id: 'description',
        header: t('catalog:recipes.columns.description'),
        accessorFn: (recipe) => recipe.description,
        cell: ({ getValue }) => String(getValue() ?? '') || '—',
      },
      {
        id: 'price',
        header: t('catalog:recipes.columns.price'),
        accessorFn: (recipe) => recipe.price ?? '',
        meta: { numeric: true },
        cell: ({ row }) => (
          <span className='font-medium text-foreground'>
            {row.original.price === null
              ? '—'
              : `${row.original.price} TRY`}
          </span>
        ),
      },
      {
        id: 'sellable',
        header: t('catalog:recipes.columns.sellable'),
        accessorFn: (recipe) => recipe.sellable,
        cell: ({ row }) =>
          row.original.sellable
            ? t('catalog:recipes.sellableYes')
            : t('catalog:recipes.sellableNo'),
      },
      {
        id: 'ingredients',
        header: t('catalog:recipes.columns.ingredients'),
        accessorFn: (recipe) => recipe.ingredientCount,
        meta: { numeric: true },
        cell: ({ getValue }) => String(getValue() ?? ''),
      },
      {
        id: 'active',
        header: branchMode
          ? t('catalog:recipes.columns.branchState')
          : t('catalog:recipes.columns.active'),
        accessorFn: (recipe) => activeLabel(recipe, branchMode),
        cell: ({ row }) => (
          <StatusBadge tone={activeTone(row.original, branchMode)}>
            {activeLabel(row.original, branchMode)}
          </StatusBadge>
        ),
      },
      {
        id: 'source',
        header: t('catalog:recipes.columns.source'),
        accessorFn: (recipe) => sourceLabel(recipe, branchMode),
        cell: ({ getValue }) => String(getValue() ?? ''),
      },
      {
        id: 'version',
        header: t('catalog:recipes.columns.version'),
        accessorFn: (recipe) => recipe.version,
        meta: { numeric: true },
        cell: ({ getValue }) => `v${String(getValue() ?? '')}`,
      },
      {
        id: 'updated',
        header: t('catalog:recipes.columns.updated'),
        accessorFn: (recipe) => new Date(recipe.updatedAt).getTime(),
        meta: { numeric: true },
        cell: ({ row }) =>
          new Date(row.original.updatedAt).toLocaleString(locale),
      },
      {
        id: 'actions',
        header: t('catalog:common.actions'),
        enableSorting: false,
        meta: { label: t('catalog:common.actions'), width: 72 },
        cell: ({ row }) => (
          <RecipeDetailsLink
            organizationSlug={organizationSlug}
            branchUuid={branchUuid}
            recipe={row.original}
          />
        ),
      },
    ],
    [branchMode, branchUuid, organizationSlug]
  )
  const recipes = useQuery({
    queryKey: ['recipe', scopeKey, 'list', page, pageSize, search, branchUuid],
    queryFn: () =>
      recipeApi.recipes({ page, search, limit: pageSize }, branchUuid),
    placeholderData: keepPreviousData,
  })
  const creation = useMutation({
    mutationFn: (input: {
      draft: RecipeDraft
      captured: CapturedBranchScope
    }) => recipeApi.create(draftBody(input.draft), input.captured.branchUuid),
    onSuccess: async (recipe, input) => {
      await invalidateCapturedRecipeData(client, input.captured)
      // Company creates use the company client, which a branch switch does not
      // abort. Never navigate a new branch selection to the old context.
      if (!isBranchScopeCurrent(input.captured)) return
      setCreateCapture(null)
      toast.success(
        input.captured.branchUuid === null
          ? t('catalog:recipes.toast.companyCreated')
          : t('catalog:recipes.toast.branchCreated')
      )
      const owningBranchUuid = input.captured.branchUuid
      if (owningBranchUuid === null) {
        await navigate({
          to: '/o/$organizationSlug/settings/recipes/$recipeId',
          params: { organizationSlug, recipeId: recipe.uuid },
        })
        return
      }
      await navigate({
        to: '/o/$organizationSlug/b/$branchUuid/settings/recipes/$recipeId',
        params: {
          organizationSlug,
          branchUuid: owningBranchUuid,
          recipeId: recipe.uuid,
        },
      })
    },
    onError: (caught, input) => {
      if (!isBranchScopeCurrent(input.captured)) return
      toast.error(errorMessage(caught))
    },
  })
  const data = recipes.data
  return (
    <section className='space-y-6'>
      <PageHeader
        as='h2'
        title={t('catalog:recipes.title')}
        description={
          branch === null
            ? t('catalog:recipes.descriptionCompany')
            : t('catalog:recipes.descriptionBranch', {
                branch: branch.branch.name,
              })
        }
        actions={
          <>
            <ImportButton />
            <Button
              type='button'
              disabled={!writable}
              onClick={() => {
                creation.reset()
                setCreateCapture(captureBranchScope(branchUuid))
              }}
            >
              {branchMode
                ? t('catalog:recipes.newLocal')
                : t('catalog:recipes.new')}
            </Button>
          </>
        }
      />
      {branch !== null && !branch.branch.active && (
        <BranchInactiveNotice branchName={branch.branch.name} />
      )}
      <p className='text-sm text-muted-foreground'>
        {branchMode
          ? t('catalog:recipes.branchHint')
          : t('catalog:recipes.hintCompany')}
      </p>
      {recipes.isPending && (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('catalog:recipes.loading')}
        </p>
      )}
      {recipes.isError && (
        <PageErrorState
          message={errorMessage(recipes.error)}
          retryLabel={t('catalog:common.retry')}
          onRetry={() => void recipes.refetch()}
        />
      )}
      <SortableDataTable
        data={data?.items ?? []}
        columns={columns}
        getRowId={(recipe) => recipe.uuid}
        caption={
          branchMode
            ? t('catalog:recipes.caption')
            : t('catalog:recipes.captionCompany')
        }
        emptyMessage={
          search
            ? t('catalog:recipes.emptySearch')
            : branchMode
              ? t('catalog:recipes.emptyBranch')
              : t('catalog:recipes.emptyCompany')
        }
        search={{
          label: t('catalog:recipes.searchLabel'),
          placeholder: t('catalog:recipes.searchPlaceholder'),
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
          loading: recipes.isFetching,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
      {createCapture !== null && (
        <RecipeSheet
          variant='create'
          pending={creation.isPending}
          error={creation.error}
          onClose={() => {
            setCreateCapture(null)
            creation.reset()
          }}
          onSubmit={(recipeDraft) =>
            creation.mutate({ draft: recipeDraft, captured: createCapture })
          }
        />
      )}
    </section>
  )
}
