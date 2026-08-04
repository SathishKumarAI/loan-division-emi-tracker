/**
 * A single headline figure.
 *
 * Kept as a thin wrapper over `Figure` so the seven pages that already use it
 * pick up the figure treatment — mono, tabular, label above, caption below —
 * without each one being rewritten. New pages should reach for `Figure` and
 * `FigureRow` directly.
 */
import type { ReactNode } from 'react'
import { Figure } from './layout'

export function KpiCard({
  label,
  value,
  sub,
  accent = 'text',
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  accent?: 'text' | 'blue' | 'green' | 'red' | 'peach' | 'mauve' | 'teal'
  /** Ignored. Kept so existing callers keep compiling. */
  icon?: ReactNode
}) {
  // `peach` is the interest token under another name — map it so interest reads
  // as the same colour on every page.
  const mapped = accent === 'peach' ? 'interest' : accent
  return (
    <div className="rounded-xl border border-surface0 bg-card px-4 py-4">
      <Figure label={label} value={value} caption={sub} accent={mapped} size="lg" />
    </div>
  )
}
