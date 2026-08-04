/**
 * Shared filter/sort controls for the schedule and ledger tables.
 *
 * Presentational only — it owns no state. The page holds the range and passes
 * setters, so the same toolbar drives any table. Quick-range chips set a
 * from/to for the common windows; the date inputs allow an exact span.
 */
import { Input } from './ui'
import type { QuickRange } from '../lib/tableTools'

export interface SortState {
  key: string
  dir: 'asc' | 'desc'
}

const QUICK: { id: QuickRange; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'thisFY', label: 'This FY' },
  { id: 'lastFY', label: 'Last FY' },
  { id: 'ytd', label: 'YTD' },
  { id: 'last12', label: 'Last 12 mo' },
  { id: 'next12', label: 'Next 12 mo' },
  { id: 'sinceStart', label: 'Since start' },
]

export function TableToolbar({
  range,
  onRange,
  quick,
  onQuick,
  extra,
}: {
  range: { from: string; to: string }
  onRange: (r: { from: string; to: string }) => void
  quick: QuickRange
  onQuick: (q: QuickRange) => void
  /** Optional page-specific controls (phase, person, …). */
  extra?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Quick date ranges">
        {QUICK.map((q) => (
          <button
            key={q.id}
            onClick={() => onQuick(q.id)}
            aria-pressed={quick === q.id}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              quick === q.id
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-surface1 text-subtext0 hover:bg-surface0/40'
            }`}
          >
            {q.label}
          </button>
        ))}
      </div>

      <label className="flex items-center gap-1.5 text-xs text-subtext0">
        From
        <Input
          type="date"
          value={range.from}
          onChange={(e) => onRange({ ...range, from: e.target.value })}
          aria-label="From date"
          className="w-40"
        />
      </label>
      <label className="flex items-center gap-1.5 text-xs text-subtext0">
        To
        <Input
          type="date"
          value={range.to}
          onChange={(e) => onRange({ ...range, to: e.target.value })}
          aria-label="To date"
          className="w-40"
        />
      </label>

      {extra}
    </div>
  )
}

/**
 * A sortable table-header cell. Clicking cycles asc → desc; the active column
 * shows a caret and announces its sort state to assistive tech.
 */
export function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
  align = 'left',
}: {
  label: string
  sortKey: string
  sort: SortState
  onSort: (key: string) => void
  align?: 'left' | 'right'
}) {
  const active = sort.key === sortKey
  const caret = active ? (sort.dir === 'asc' ? '▲' : '▼') : ''
  return (
    // aria-sort belongs on the header cell, not the button inside it.
    <th
      scope="col"
      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`px-3 py-2.5 ${align === 'right' ? 'text-right' : 'text-left'}`}
    >
      <button
        onClick={() => onSort(sortKey)}
        className={`t-label inline-flex items-center gap-1 hover:text-text ${
          active ? 'text-text' : 'text-overlay0'
        }`}
      >
        <span>{label}</span>
        <span className="text-[9px] text-primary">{caret}</span>
      </button>
    </th>
  )
}
