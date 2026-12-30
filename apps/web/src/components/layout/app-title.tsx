import { Link } from '@tanstack/react-router'
import { MenuIcon } from '@animateicons/react/lucide/menu-icon'
import { XIcon } from '@animateicons/react/lucide/x-icon'
import { useSidebar } from '@/stores/sidebar-store'
import { t } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import { Button } from '../ui/button'

/**
 * Sidebar title row. Expanded — and always on mobile, where the drawer has no
 * icon-rail state — it holds the home link next to the collapse button. On the
 * desktop icon rail the link is dropped instead of being clipped, leaving the
 * expand button as a full-size, centered target. Both children are siblings, so
 * no interactive element is nested inside another.
 */
export function AppTitle() {
  const setOpenMobile = useSidebar((state) => state.setOpenMobile)
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <div className='flex items-center gap-1'>
          <SidebarMenuButton
            size='lg'
            className='min-w-0 flex-1 gap-0 py-0 group-data-[collapsible=icon]:hidden hover:bg-transparent active:bg-transparent'
            asChild
          >
            <Link
              to='/'
              onClick={() => setOpenMobile(false)}
              className='flex flex-1 items-center text-start text-sm leading-tight'
            >
              <span className='truncate text-base font-semibold tracking-tight text-sidebar-foreground'>
                Simayi ERP
              </span>
            </Link>
          </SidebarMenuButton>
          <ToggleSidebar className='ms-auto' />
        </div>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

function ToggleSidebar({
  className,
  onClick,
  ...props
}: React.ComponentProps<typeof Button>) {
  const toggleSidebar = useSidebar((state) => state.toggleSidebar)

  return (
    <Button
      data-sidebar='trigger'
      data-slot='sidebar-trigger'
      variant='ghost'
      size='icon'
      className={cn('aspect-square size-8 max-md:scale-125', className)}
      onClick={(event) => {
        onClick?.(event)
        toggleSidebar()
      }}
      {...props}
    >
      <XIcon size={16} aria-hidden='true' className='md:hidden' />
      <MenuIcon size={16} aria-hidden='true' className='max-md:hidden' />
      <span className='sr-only'>{t('common:a11y.toggleSidebar')}</span>
    </Button>
  )
}
