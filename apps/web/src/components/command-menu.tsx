import React from 'react'
import { useNavigate } from '@tanstack/react-router'
import { ArrowRightIcon } from '@animateicons/react/lucide/arrow-right-icon'
import { ChevronRightIcon } from '@animateicons/react/lucide/chevron-right-icon'
import { useSearch } from '@/stores/search-store'
import { t } from '@/lib/i18n'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { type NavGroup } from '@/components/layout/types'
import { ScrollArea } from './ui/scroll-area'

/**
 * Command menu for one shell. Groups are supplied by the owning layout so the
 * system shell never sees organization entries and the organization shell
 * never needs to know about global ones.
 */
export function CommandMenu({ groups }: { groups: NavGroup[] }) {
  const navigate = useNavigate()
  const open = useSearch((state) => state.open)
  const setOpen = useSearch((state) => state.setOpen)
  const toggleSearch = useSearch((state) => state.toggleSearch)

  React.useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.key === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        toggleSearch()
      }
    }

    document.addEventListener('keydown', down)
    return () => document.removeEventListener('keydown', down)
  }, [toggleSearch])

  const runCommand = React.useCallback(
    (command: () => unknown) => {
      setOpen(false)
      command()
    },
    [setOpen]
  )

  return (
    <CommandDialog modal open={open} onOpenChange={setOpen}>
      <CommandInput placeholder={t('common:command.placeholder')} />
      <CommandList>
        <ScrollArea type='hover' className='h-72 pe-1'>
          <CommandEmpty>{t('common:command.empty')}</CommandEmpty>
          {groups.map((group) => (
            <CommandGroup key={group.title} heading={group.title}>
              {group.items.map((navItem, i) => {
                if (navItem.url)
                  return (
                    <CommandItem
                      key={`${navItem.url}-${i}`}
                      value={navItem.title}
                      onSelect={() => {
                        runCommand(() => navigate({ to: navItem.url }))
                      }}
                    >
                      <div className='flex size-4 items-center justify-center'>
                        <ArrowRightIcon
                          size={8}
                          className='text-muted-foreground/80'
                        />
                      </div>
                      {navItem.title}
                    </CommandItem>
                  )

                return navItem.items?.map((subItem, i) => (
                  <CommandItem
                    key={`${navItem.title}-${subItem.url}-${i}`}
                    value={`${navItem.title}-${subItem.url}`}
                    onSelect={() => {
                      runCommand(() => navigate({ to: subItem.url }))
                    }}
                  >
                    <div className='flex size-4 items-center justify-center'>
                      <ArrowRightIcon
                        size={8}
                        className='text-muted-foreground/80'
                      />
                    </div>
                    {navItem.title} <ChevronRightIcon /> {subItem.title}
                  </CommandItem>
                ))
              })}
            </CommandGroup>
          ))}
        </ScrollArea>
      </CommandList>
    </CommandDialog>
  )
}
