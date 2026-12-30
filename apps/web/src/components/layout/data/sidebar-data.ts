import type { ElementType } from 'react'
import { BookOpenIcon } from '@animateicons/react/lucide/book-open-icon'
import { BoxesIcon } from '@animateicons/react/lucide/boxes-icon'
import { Building2Icon } from '@animateicons/react/lucide/building-2-icon'
import { BuildingIcon } from '@animateicons/react/lucide/building-icon'
import { ContactRoundIcon } from '@animateicons/react/lucide/contact-round-icon'
import { GitBranchIcon } from '@animateicons/react/lucide/git-branch-icon'
import { LayoutDashboardIcon } from '@animateicons/react/lucide/layout-dashboard-icon'
import { LayoutGridIcon } from '@animateicons/react/lucide/layout-grid-icon'
import { ListTreeIcon } from '@animateicons/react/lucide/list-tree-icon'
import { PackageIcon } from '@animateicons/react/lucide/package-icon'
import { ReceiptIcon } from '@animateicons/react/lucide/receipt-icon'
import { ShoppingCartIcon } from '@animateicons/react/lucide/shopping-cart-icon'
import { UsersIcon } from '@animateicons/react/lucide/users-icon'
import { UsersRoundIcon } from '@animateicons/react/lucide/users-round-icon'
import { WalletIcon } from '@animateicons/react/lucide/wallet-icon'
import { t } from '@/lib/i18n'
import type { OrganizationTarget } from '@/lib/organization-navigation'
import { type SidebarData } from '../types'

/**
 * System layer navigation. Global pages only: no organization switcher, no
 * organization groups and no tenant-scoped entries. Account settings are
 * reached from the header account menu, so they are not repeated here.
 */
export const systemSidebarData: SidebarData = {
  navGroups: [
    {
      title: t('common:navigation.global'),
      context: 'global',
      items: [
        {
          title: t('common:navigation.dashboard'),
          url: '/',
          icon: LayoutDashboardIcon,
        },
        {
          title: t('common:navigation.organizations'),
          url: '/organization',
          icon: Building2Icon,
        },
      ],
    },
  ],
}

type WorkspaceLeafTarget = Extract<
  OrganizationTarget,
  | ''
  | '/supplier'
  | '/stock'
  | '/assets'
  | '/purchasing'
  | '/sales'
  | '/personnel'
  | '/finance'
  | '/finance/ledgers'
  | '/finance/transactions'
  | '/finance/invoices'
  | '/finance/pos-devices'
>

export type OrganizationNavChild = {
  title: string
  target: WorkspaceLeafTarget
  matchChildren?: boolean
}

export type OrganizationNavEntry = {
  title: string
  /**
   * Organization-relative target for a leaf entry. Collapsible finance uses
   * `children` instead and has no direct target of its own.
   */
  target?: WorkspaceLeafTarget
  icon: ElementType
  /** Overview already is this workspace; it is not repeated as a section card. */
  overview?: boolean
  /** List entries stay active on their detail routes. */
  matchChildren?: boolean
  children?: readonly OrganizationNavChild[]
}

/**
 * Business navigation. Rendered only by the organization detail layout, after
 * the slug/session boundary matched. Standalone POS is gone: devices live under
 * the finance group with overview, accounts and transactions.
 */
export const organizationNavEntries: readonly OrganizationNavEntry[] = [
  {
    title: t('common:navigation.overview'),
    target: '',
    icon: LayoutGridIcon,
    overview: true,
  },
  {
    title: t('common:navigation.suppliers'),
    target: '/supplier',
    icon: BuildingIcon,
  },
  {
    title: t('common:navigation.stock'),
    target: '/stock',
    icon: PackageIcon,
    matchChildren: true,
  },
  {
    title: t('common:navigation.assets'),
    target: '/assets',
    icon: BoxesIcon,
    matchChildren: true,
  },
  {
    title: t('common:navigation.purchasing'),
    target: '/purchasing',
    icon: ShoppingCartIcon,
  },
  {
    title: t('common:navigation.sales'),
    target: '/sales',
    icon: ReceiptIcon,
  },
  {
    title: t('common:navigation.personnel'),
    target: '/personnel',
    icon: ContactRoundIcon,
    matchChildren: true,
  },
  {
    title: t('common:navigation.finance'),
    icon: WalletIcon,
    children: [
      {
        title: t('common:navigation.financeOverview'),
        target: '/finance',
      },
      {
        title: t('common:navigation.financeLedgers'),
        target: '/finance/ledgers',
        matchChildren: true,
      },
      {
        title: t('common:navigation.financeTransactions'),
        target: '/finance/transactions',
        matchChildren: true,
      },
      {
        title: t('common:navigation.financeInvoices'),
        target: '/finance/invoices',
        matchChildren: true,
      },
      {
        title: t('common:navigation.posDevices'),
        target: '/finance/pos-devices',
        matchChildren: true,
      },
    ],
  },
]

export type OrganizationSettingsNavEntry = {
  title: string
  /**
   * Organization-relative settings target; the shell resolves it for the
   * verified scope (company or branch settings path).
   */
  target: Extract<OrganizationTarget, `/settings${string}`>
  icon: ElementType
  /** List entries stay active on their detail routes. */
  matchChildren?: boolean
}

/**
 * Company settings navigation. Rendered in the Company category of the shared
 * settings frame. Every link stays company-scoped (no branch segment); the
 * Branch category owns branch selection and branch recipes/details. Every
 * entry is available to any verified membership; the Details, Members and
 * Teams pages keep their own native owner/admin rules.
 */
export const organizationSettingsNavEntries: readonly OrganizationSettingsNavEntry[] =
  [
    {
      title: t('common:navigation.items'),
      target: '/settings/items',
      icon: BoxesIcon,
      matchChildren: true,
    },
    {
      title: t('common:navigation.itemCategories'),
      target: '/settings/item-categories',
      icon: ListTreeIcon,
      matchChildren: true,
    },
    {
      title: t('common:navigation.recipes'),
      target: '/settings/recipes',
      icon: BookOpenIcon,
      matchChildren: true,
    },
    {
      title: t('common:navigation.branches'),
      target: '/settings/branches',
      icon: GitBranchIcon,
      matchChildren: true,
    },
    {
      title: t('common:navigation.details'),
      target: '/settings/manage',
      icon: Building2Icon,
    },
    {
      title: t('common:navigation.members'),
      target: '/settings/members',
      icon: UsersIcon,
    },
    {
      title: t('common:navigation.teams'),
      target: '/settings/teams',
      icon: UsersRoundIcon,
    },
  ]
