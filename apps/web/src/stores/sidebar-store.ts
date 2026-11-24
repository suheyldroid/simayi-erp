import { create } from 'zustand'

/**
 * Authenticated shell sidebar state. The desktop expanded/collapsed preference
 * is remembered in browser-local storage so a reload returns the same state;
 * the mobile sheet toggle stays ephemeral and always starts closed.
 */
const DEFAULT_OPEN = true
const OPEN_STORAGE_KEY = 'sidebar-open'

// Storage can be unavailable (private mode, blocked cookies) or hold a stale
// value; both yield no preference instead of throwing.
function readStoredOpen(): boolean | undefined {
  try {
    const stored = globalThis.localStorage?.getItem(OPEN_STORAGE_KEY)
    return stored === 'true' ? true : stored === 'false' ? false : undefined
  } catch {
    return undefined
  }
}

let rememberedOpen = readStoredOpen()

function rememberOpen(open: boolean): void {
  rememberedOpen = open
  try {
    globalThis.localStorage?.setItem(OPEN_STORAGE_KEY, String(open))
  } catch {
    // The in-memory preference still applies for this session.
  }
}

// Read once at module load so the first render already matches the preference.
const INITIAL_OPEN = rememberedOpen ?? DEFAULT_OPEN

type SidebarProviderConfig = {
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

type SidebarState = {
  state: 'expanded' | 'collapsed'
  open: boolean
  internalOpen: boolean
  controlledOpen: boolean | undefined
  openMobile: boolean
  isMobile: boolean

  setOpen: (open: boolean | ((open: boolean) => boolean)) => void
  setOpenMobile: (open: boolean | ((open: boolean) => boolean)) => void
  setMobile: (isMobile: boolean) => void
  toggleSidebar: () => void

  // Registered by <SidebarProvider> from its props.
  onOpenChange: ((open: boolean) => void) | undefined
  configure: (config: SidebarProviderConfig) => void
  seedDefaultOpen: (defaultOpen: boolean) => void

  resetSidebar: () => void
}

export const useSidebar = create<SidebarState>()((set, get) => ({
  internalOpen: INITIAL_OPEN,
  controlledOpen: undefined,
  open: INITIAL_OPEN,
  state: INITIAL_OPEN ? 'expanded' : 'collapsed',
  openMobile: false,
  isMobile: false,
  onOpenChange: undefined,

  // The next value is computed from the visible open, and a registered
  // onOpenChange suppresses the internal update instead of replacing it. Only
  // an accepted uncontrolled toggle (rail, menu button, shortcut) is stored.
  setOpen: (value) => {
    const { internalOpen, controlledOpen, onOpenChange } = get()
    const nextOpen =
      typeof value === 'function'
        ? value(controlledOpen ?? internalOpen)
        : value
    if (!onOpenChange) {
      const nextVisibleOpen = controlledOpen ?? nextOpen
      set({
        internalOpen: nextOpen,
        open: nextVisibleOpen,
        state: nextVisibleOpen ? 'expanded' : 'collapsed',
      })
      if (controlledOpen === undefined) rememberOpen(nextVisibleOpen)
    }
    onOpenChange?.(nextOpen)
  },
  setOpenMobile: (value) => {
    const { openMobile } = get()
    set({
      openMobile: typeof value === 'function' ? value(openMobile) : value,
    })
  },
  setMobile: (isMobile) => {
    if (get().isMobile !== isMobile) set({ isMobile })
  },
  toggleSidebar: () => {
    const { isMobile, setOpen, setOpenMobile } = get()
    if (isMobile) setOpenMobile((openMobile) => !openMobile)
    else setOpen((open) => !open)
  },

  configure: ({ open: controlledOpen, onOpenChange }) => {
    set((state) => {
      const visibleOpen = controlledOpen ?? state.internalOpen
      return {
        controlledOpen,
        onOpenChange,
        open: visibleOpen,
        state: visibleOpen ? 'expanded' : 'collapsed',
      }
    })
  },
  // Seeds the mount-time default unless a saved preference already applies.
  seedDefaultOpen: (defaultOpen) => {
    if (rememberedOpen !== undefined) return
    set((state) => {
      const visibleOpen = state.controlledOpen ?? defaultOpen
      return {
        internalOpen: defaultOpen,
        open: visibleOpen,
        state: visibleOpen ? 'expanded' : 'collapsed',
      }
    })
  },

  // Shell unmount clears controlled/mobile runtime state but keeps the desktop
  // preference, so a remount or reload never flashes the opposite state.
  resetSidebar: () => {
    const open = rememberedOpen ?? DEFAULT_OPEN
    set({
      internalOpen: open,
      controlledOpen: undefined,
      open,
      state: open ? 'expanded' : 'collapsed',
      openMobile: false,
      isMobile: false,
      onOpenChange: undefined,
    })
  },
}))
