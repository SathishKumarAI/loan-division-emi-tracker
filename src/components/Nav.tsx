/**
 * Navigation, grouped.
 *
 * Fifteen destinations in one horizontally-scrolling row put the last three
 * off-screen and told a newcomer nothing about where to start. The grouping is
 * information: this app answers three different questions — how the loan
 * behaves, who owes whom, and how data gets in and out — and the groups say so.
 *
 * Desktop gets a persistent sidebar; below `lg` the same list becomes a drawer,
 * because a phone has no room for a permanent one.
 */
import { useEffect, useRef } from 'react'
import type { Tab } from '../store/useUiStore'
import { NAV } from '../lib/nav'

function NavList({ tab, onPick }: { tab: Tab; onPick: (t: Tab) => void }) {
  return (
    <nav aria-label="Sections" className="space-y-6">
      {NAV.map((group) => (
        <div key={group.label}>
          <p className="t-label px-3 text-overlay0">{group.label}</p>
          <ul className="mt-2 space-y-0.5">
            {group.items.map((item) => {
              const active = tab === item.id
              return (
                <li key={item.id}>
                  <button
                    onClick={() => onPick(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full rounded-lg px-3 py-1.5 text-left text-sm transition ${
                      active
                        ? 'bg-primary/12 font-medium text-primary'
                        : 'text-subtext0 hover:bg-surface0/50 hover:text-text'
                    }`}
                  >
                    {item.label}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}

/**
 * Persistent sidebar, lg and up. Offset by the sticky header's height so the
 * top of the list is not hidden under it, and sized to the space that leaves.
 */
export function Sidebar({ tab, onPick }: { tab: Tab; onPick: (t: Tab) => void }) {
  return (
    <aside className="sticky top-[var(--app-header-h)] hidden h-[calc(100vh-var(--app-header-h))] w-56 shrink-0 overflow-y-auto border-r border-surface0 bg-mantle/40 px-3 py-5 lg:block">
      <NavList tab={tab} onPick={onPick} />
    </aside>
  )
}

/** The same list as a drawer, below lg. */
export function NavDrawer({
  open,
  tab,
  onPick,
  onClose,
}: {
  open: boolean
  tab: Tab
  onPick: (t: Tab) => void
  onClose: () => void
}) {
  const panelRef = useRef<HTMLDivElement>(null)

  // Escape closes, and focus moves into the drawer so a keyboard user is not
  // left behind on the trigger.
  useEffect(() => {
    if (!open) return
    panelRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 lg:hidden">
      <div className="absolute inset-0 bg-crust/60 backdrop-blur-sm" onClick={onClose} />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Sections"
        className="absolute inset-y-0 left-0 w-64 overflow-y-auto border-r border-surface0 bg-base px-3 py-5 outline-none"
      >
        <NavList
          tab={tab}
          onPick={(t) => {
            onPick(t)
            onClose()
          }}
        />
      </div>
    </div>
  )
}
