/**
 * Ephemeral UI state — current tab, command-palette visibility, and the toast
 * queue. Not persisted (it's session UI, not data). Navigation lives here so the
 * command palette and other components can route without prop-drilling.
 */
import { create } from 'zustand'

/**
 * Every destination, as data rather than a bare union, so `tabFromHash` can
 * validate a hash against the real list instead of trusting whatever the
 * address bar holds.
 */
export const TABS = [
  'dashboard',
  'story',
  'people',
  'setup',
  'schedule',
  'division',
  'ledger',
  'settlement',
  'closure',
  'compare',
  'insights',
  'payments',
  'scenarios',
  'import',
  'data',
  'reports',
  'history',
  'docs',
] as const

export type Tab = (typeof TABS)[number]

export interface Toast {
  id: number
  message: string
  kind: 'success' | 'error' | 'info'
  /** Optional action (e.g. Undo). */
  action?: { label: string; run: () => void }
}

interface UiStore {
  tab: Tab
  setTab: (t: Tab) => void
  paletteOpen: boolean
  setPaletteOpen: (open: boolean) => void
  toasts: Toast[]
  toast: (
    message: string,
    kind?: Toast['kind'],
    action?: Toast['action'],
  ) => void
  dismissToast: (id: number) => void
}

let toastSeq = 0

/**
 * The hash is the address of a page. `#insights` opens Insights; Compare keeps
 * appending its own inputs (`#compare?amount=…`) after the page name, so the
 * parse takes the name and ignores the query.
 *
 * Still not a router — there is one navigation model (the `Tab` union) and the
 * hash is a projection of it. What it buys: every page is linkable, from a
 * bookmark, from the private reference portal, or from one person to another.
 */
const tabFromHash = (): Tab => {
  if (typeof window === 'undefined') return 'dashboard'
  const name = window.location.hash.replace(/^#/, '').split(/[?&]/)[0]
  return (TABS as readonly string[]).includes(name) ? (name as Tab) : 'dashboard'
}

export const useUiStore = create<UiStore>()((set) => ({
  tab: tabFromHash(),
  setTab: (t) => {
    // `replaceState`, not an assignment to `location.hash`: navigating the
    // sidebar should not fill the back button with every page you passed
    // through, and Compare rewrites this same hash on every keystroke.
    if (typeof window !== 'undefined' && tabFromHash() !== t) {
      window.history.replaceState(null, '', '#' + t)
    }
    set({ tab: t })
  },
  paletteOpen: false,
  setPaletteOpen: (open) => set({ paletteOpen: open }),
  toasts: [],
  toast: (message, kind = 'success', action) => {
    const id = ++toastSeq
    set((s) => ({ toasts: [...s.toasts, { id, message, kind, action }] }))
    // Auto-dismiss; give actionable toasts more dwell time.
    const ttl = action ? 7000 : 3500
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), ttl)
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))

// Someone editing the address bar, or the browser's back button, is a
// navigation like any other. Module scope rather than a component effect: there
// is exactly one store, so there should be exactly one listener.
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    const t = tabFromHash()
    if (useUiStore.getState().tab !== t) useUiStore.setState({ tab: t })
  })
}
