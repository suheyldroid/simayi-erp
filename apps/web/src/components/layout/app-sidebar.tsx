import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarRail,
} from '@/components/ui/sidebar'
import { BranchSwitcher } from '@/features/branches/branch-switcher'
import { AppTitle } from './app-title'
import { NavGroup } from './nav-group'
import { type NavGroup as NavGroupData } from './types'

/**
 * Organization workspace sidebar. Mounted only inside the slug boundary, so the
 * business links can never appear on a system page. The shell layout is fixed:
 * standard sidebar variant, expanded by default, collapsible to an icon rail.
 *
 * The path already names the company (and the branch, when present), so the
 * sidebar offers no organization chooser in either scope. The sidebar header
 * owns the app title and the branch chooser, whose company option is the
 * explicit way back to the company path; on the icon rail the chooser keeps a
 * centered icon trigger instead of a clipped full-width one. There is never a
 * second sidebar or a second provider.
 */
export function AppSidebar({ groups }: { groups: NavGroupData[] }) {
  return (
    <Sidebar collapsible='icon' variant='sidebar'>
      <SidebarHeader className='gap-3 border-b border-border-subtle p-3'>
        <AppTitle />
        <BranchSwitcher compact />
      </SidebarHeader>
      <SidebarContent className='gap-2 px-1 py-3'>
        {groups.map((group) => (
          <NavGroup key={group.title} {...group} items={group.items} />
        ))}
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  )
}
