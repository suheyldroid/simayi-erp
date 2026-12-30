import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { CreditCardIcon } from '@animateicons/react/lucide/credit-card-icon'
import { FileTextIcon } from '@animateicons/react/lucide/file-text-icon'
import { ReceiptIcon } from '@animateicons/react/lucide/receipt-icon'
import { WalletIcon } from '@animateicons/react/lucide/wallet-icon'
import { toast } from 'sonner'
import {
  captureBranchScope,
  isBranchScopeCurrent,
  type CapturedBranchScope,
} from '@/lib/branch-scope'
import { t } from '@/lib/i18n'
import {
  organizationLocation,
  useOrganizationScope,
} from '@/lib/organization-navigation'
import { organizationCacheScope } from '@/lib/tenant'
import { Button } from '@/components/ui/button'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import {
  DetailLoadingSkeleton,
  MetricStrip,
  MetricTile,
  PageErrorState,
  PageHeader,
} from '@/components/layout/page-primitives'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { errorMessage, financeApi } from './api'
import { invalidateFinanceEntryCaches } from './cache'
import { MoneyForm } from './components/money-form'
import type { MoneyInput } from './model'

type EntryForm = 'income' | 'expense'

export function FinancePage() {
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <FinanceOverview />
      </Main>
    </>
  )
}

function FinanceOverview() {
  const { organizationSlug, branchUuid } = useOrganizationScope()
  const client = useQueryClient()
  const scope = organizationCacheScope()
  const [form, setForm] = useState<EntryForm | null>(null)
  const summary = useQuery({
    queryKey: ['finance', scope, 'summary'],
    queryFn: () => financeApi.summary(),
  })
  const income = useMutation({
    mutationFn: (input: { body: MoneyInput; captured: CapturedBranchScope }) =>
      financeApi.income(input.body, input.captured.branchUuid),
    onSuccess: async (_row, input) => {
      await invalidateFinanceEntryCaches(client, input.captured)
      if (!isBranchScopeCurrent(input.captured)) return
      setForm(null)
      toast.success(t('operations:finance.list.incomeRecorded'))
    },
    onError: (caught, input) => {
      if (isBranchScopeCurrent(input.captured))
        toast.error(errorMessage(caught))
    },
  })
  const expense = useMutation({
    mutationFn: (input: { body: MoneyInput; captured: CapturedBranchScope }) =>
      financeApi.expense(input.body, input.captured.branchUuid),
    onSuccess: async (_row, input) => {
      await invalidateFinanceEntryCaches(client, input.captured)
      if (!isBranchScopeCurrent(input.captured)) return
      setForm(null)
      toast.success(t('operations:finance.list.expenseRecorded'))
    },
    onError: (caught, input) => {
      if (isBranchScopeCurrent(input.captured))
        toast.error(errorMessage(caught))
    },
  })
  const summaryData = summary.data
  const activeMutation = form === 'income' ? income : expense
  const pending = income.isPending || expense.isPending

  const sections = [
    {
      target: '/finance/ledgers' as const,
      title: t('operations:finance.overview.openLedgers'),
      description: t('operations:finance.ledgers.description'),
      icon: WalletIcon,
    },
    {
      target: '/finance/transactions' as const,
      title: t('operations:finance.overview.openTransactions'),
      description: t('operations:finance.transactions.description'),
      icon: ReceiptIcon,
    },
    {
      target: '/finance/invoices' as const,
      title: t('operations:finance.overview.openInvoices'),
      description: t('operations:finance.invoices.description'),
      icon: FileTextIcon,
    },
    {
      target: '/finance/pos-devices' as const,
      title: t('operations:finance.overview.openPos'),
      description: t('operations:posDevices.index.companyDescription'),
      icon: CreditCardIcon,
    },
  ]

  return (
    <div className='space-y-8'>
      <PageHeader
        title={t('operations:finance.index.title')}
        description={t('operations:finance.index.description')}
        actions={
          <>
            <Button
              type='button'
              variant='outline'
              onClick={() => {
                income.reset()
                setForm('income')
              }}
            >
              {t('operations:finance.list.addIncome')}
            </Button>
            <Button
              type='button'
              onClick={() => {
                expense.reset()
                setForm('expense')
              }}
            >
              {t('operations:finance.list.addExpense')}
            </Button>
          </>
        }
      />

      {summary.isPending && (
        <DetailLoadingSkeleton
          label={t('operations:finance.summary.loading')}
        />
      )}
      {summary.isError && (
        <PageErrorState
          message={errorMessage(summary.error)}
          retryLabel={t('operations:common.retry')}
          onRetry={() => void summary.refetch()}
        />
      )}

      {summaryData && (
        <div className='space-y-4'>
          <MetricStrip columns={4}>
            <MetricTile
              emphasis
              label={t('operations:finance.summary.fields.balance')}
              value={`${summaryData.balance} TRY`}
            />
            <MetricTile
              label={t('operations:finance.summary.fields.onHold')}
              value={`${summaryData.onHold} TRY`}
              hint={`${t('operations:finance.summary.fields.available')}: ${summaryData.availableBalance} TRY`}
            />
            <MetricTile
              label={t('operations:finance.summary.fields.supplierPayable')}
              value={`${summaryData.supplierPayable} TRY`}
            />
            <MetricTile
              label={t('operations:finance.summary.fields.salesReceivable')}
              value={`${summaryData.salesReceivable} TRY`}
            />
          </MetricStrip>
          <p className='text-sm text-muted-foreground'>
            {t('operations:finance.summary.description')}
          </p>
          <div className='flex flex-wrap gap-2'>
            <Button asChild variant='outline' size='sm'>
              <Link
                {...organizationLocation(organizationSlug, null, '/supplier')}
              >
                {t('operations:finance.overview.openSuppliers')}
              </Link>
            </Button>
            <Button asChild variant='outline' size='sm'>
              <Link {...organizationLocation(organizationSlug, null, '/sales')}>
                {t('operations:finance.overview.openSales')}
              </Link>
            </Button>
          </div>
          {summaryData.pendingPricingCount > 0 && (
            <p className='border border-status-warning/40 bg-status-warning/10 px-4 py-3 text-sm text-status-warning'>
              {t('operations:finance.summary.pendingPricingHint')}
            </p>
          )}
        </div>
      )}

      <div className='grid gap-4 sm:grid-cols-2'>
        {sections.map((section) => {
          const Icon = section.icon
          return (
            <Link
              key={section.target}
              {...organizationLocation(
                organizationSlug,
                branchUuid,
                section.target
              )}
              className='group flex flex-col justify-between gap-4 border border-border-subtle bg-card p-6 transition-colors hover:border-border hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
            >
              <div className='flex items-start justify-between gap-4'>
                <div className='flex items-center gap-3'>
                  <span className='flex size-9 shrink-0 items-center justify-center border border-border-subtle bg-background text-muted-foreground group-hover:text-foreground'>
                    <Icon size={18} aria-hidden='true' />
                  </span>
                  <h2 className='text-base font-semibold text-foreground'>
                    {section.title}
                  </h2>
                </div>
                <ArrowRightIcon
                  size={16}
                  aria-hidden='true'
                  className='mt-1 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground'
                />
              </div>
              <p className='text-sm leading-relaxed text-muted-foreground'>
                {section.description}
              </p>
            </Link>
          )
        })}
      </div>

      {form !== null && (
        <MoneyForm
          title={
            form === 'income'
              ? t('operations:finance.list.addIncome')
              : t('operations:finance.list.addExpense')
          }
          description={
            form === 'income'
              ? t('operations:finance.list.incomeDescription')
              : t('operations:finance.list.expenseDescription')
          }
          submitLabel={
            form === 'income'
              ? t('operations:finance.list.addIncome')
              : t('operations:finance.list.addExpense')
          }
          pending={pending}
          error={activeMutation.error}
          onClose={() => {
            if (!pending) setForm(null)
          }}
          onSubmit={(body) => {
            activeMutation.mutate({
              body,
              captured: captureBranchScope(branchUuid),
            })
          }}
        />
      )}
    </div>
  )
}
