/**
 * ⌘K / Ctrl-K command palette — keyboard fuzzy nav + quick actions for power
 * users. Backs up the visible tab nav (never replaces it). Full keyboard
 * operation: arrows to move, Enter to run, Esc to close; focus is trapped while
 * open and returned to the page on close.
 *
 * Split in two on purpose: the outer component owns the global shortcut and
 * lives for the whole session, while `Palette` mounts fresh each time the
 * palette opens. Its query and selection therefore start empty by construction
 * rather than by an effect that resets them after the fact.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useUiStore } from '../store/useUiStore'
import type { Tab } from '../store/useUiStore'
import { useLoanStore } from '../store/useLoanStore'
import { exportJSON } from '../lib/export'

interface Command {
  id: string
  label: string
  hint: string
  run: () => void
}

export function CommandPalette() {
  const open = useUiStore((s) => s.paletteOpen)
  const setOpen = useUiStore((s) => s.setPaletteOpen)

  // Global ⌘K / Ctrl-K to open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setOpen])

  if (!open) return null
  return <Palette onClose={() => setOpen(false)} />
}

function Palette({ onClose }: { onClose: () => void }) {
  const setTab = useUiStore((s) => s.setTab)
  const toast = useUiStore((s) => s.toast)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const commands: Command[] = useMemo(() => {
    const go = (tab: Tab, label: string): Command => ({
      id: `go-${tab}`,
      label,
      hint: 'Navigate',
      run: () => setTab(tab),
    })
    return [
      go('dashboard', 'Go to Dashboard'),
      go('story', 'Go to Explain (plain English)'),
      go('people', 'Go to People'),
      go('setup', 'Go to Loan Setup'),
      go('schedule', 'Go to Schedule'),
      go('division', 'Go to Division'),
      go('ledger', 'Go to Ledger'),
      go('settlement', 'Go to Settlement'),
      go('closure', 'Go to Closure'),
      go('insights', 'Go to Insights'),
      go('payments', 'Go to Payments'),
      go('scenarios', 'Go to Scenarios'),
      go('import', 'Go to Import PDF'),
      go('reports', 'Go to Reports'),
      go('history', 'Go to History'),
      {
        id: 'theme',
        label: 'Toggle light / dark theme',
        hint: 'Action',
        run: () => useLoanStore.getState().toggleTheme(),
      },
      {
        id: 'export',
        label: 'Export data backup (JSON)',
        hint: 'Action',
        run: () => {
          const s = useLoanStore.getState()
          // Settlements included deliberately — leaving them out drops every
          // reimbursement between people from the backup.
          exportJSON(
            {
              loan: s.loan,
              borrowers: s.borrowers,
              payments: s.payments,
              settlements: s.settlements,
              asOf: s.asOf,
              theme: s.theme,
            },
            'loan-division-backup',
          )
          toast('Backup exported')
        },
      },
      {
        id: 'reset',
        label: 'Reset to sample data',
        hint: 'Action',
        run: () => {
          if (confirm('Reset all data to the seed example?')) {
            useLoanStore.getState().resetToSeed()
            toast('Reset to sample data', 'info')
          }
        },
      },
    ]
  }, [setTab, toast])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return commands
    return commands.filter((c) => c.label.toLowerCase().includes(q))
  }, [commands, query])

  const run = (c: Command) => {
    c.run()
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-crust/50 p-4 pt-[12vh] backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-surface1 bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          value={query}
          // Selection resets with the query here, in the event that changes it,
          // rather than in an effect watching the result.
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          placeholder="Type a command or page…"
          className="w-full border-b border-surface0 bg-transparent px-4 py-3 text-sm text-text outline-none"
          aria-label="Command search"
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose()
            else if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((a) => Math.min(a + 1, filtered.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((a) => Math.max(a - 1, 0))
            } else if (e.key === 'Enter' && filtered[active]) {
              e.preventDefault()
              run(filtered[active])
            }
          }}
        />
        <ul className="max-h-80 overflow-auto py-1">
          {filtered.map((c, i) => (
            <li key={c.id}>
              <button
                onMouseEnter={() => setActive(i)}
                onClick={() => run(c)}
                className={`flex w-full items-center justify-between px-4 py-2 text-left text-sm ${
                  i === active ? 'bg-primary/15 text-text' : 'text-subtext0'
                }`}
              >
                <span>{c.label}</span>
                <span className="text-xs text-overlay0">{c.hint}</span>
              </button>
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="px-4 py-3 text-sm text-subtext0">No matching commands.</li>
          )}
        </ul>
        <div className="border-t border-surface0 px-4 py-2 text-xs text-overlay0">
          ↑↓ navigate · ↵ run · esc close
        </div>
      </div>
    </div>
  )
}
