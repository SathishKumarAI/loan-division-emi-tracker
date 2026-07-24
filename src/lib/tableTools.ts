/**
 * Filtering and sorting helpers for the schedule/ledger tables.
 *
 * Pure and dependency-free so they are trivially testable and shared across
 * pages. Dates are ISO `YYYY-MM-DD` strings throughout, which sort lexically,
 * so range checks and comparisons are plain string comparisons.
 */

/** Inclusive ISO date-range test. Empty bounds are open-ended. */
export function inRange(date: string, from?: string, to?: string): boolean {
  if (from && date < from) return false
  if (to && date > to) return false
  return true
}

/**
 * The Indian financial year a date falls in.
 *
 * The FY runs 1 April → 31 March and is named by its two calendar years, e.g.
 * any date from 2024-04-01 to 2025-03-31 is "FY 2024–25".
 */
export function financialYear(iso: string): { startYear: number; label: string } {
  const [y, m] = iso.split('-').map(Number)
  const startYear = m >= 4 ? y : y - 1
  const end = (startYear + 1) % 100
  return { startYear, label: `FY ${startYear}–${String(end).padStart(2, '0')}` }
}

/** ISO bounds of an Indian FY given its starting calendar year. */
export function fyBounds(startYear: number): { from: string; to: string } {
  return { from: `${startYear}-04-01`, to: `${startYear + 1}-03-31` }
}

/** Distinct financial years spanned by a set of ISO dates, ascending. */
export function financialYearsIn(dates: string[]): { startYear: number; label: string }[] {
  const seen = new Map<number, string>()
  for (const d of dates) {
    const fy = financialYear(d)
    seen.set(fy.startYear, fy.label)
  }
  return [...seen.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([startYear, label]) => ({ startYear, label }))
}

export type QuickRange =
  | 'all'
  | 'thisFY'
  | 'lastFY'
  | 'ytd'
  | 'sinceStart'
  | 'next12'
  | 'last12'

/**
 * Resolve a named quick-range to ISO bounds, relative to a reference date.
 *
 * `asOf` is the app's notion of "today"; `startDate` anchors "since start".
 * Returns open-ended bounds (empty strings) for ranges that have no natural
 * edge on one side.
 */
export function resolveQuickRange(
  kind: QuickRange,
  asOf: string,
  startDate: string,
): { from: string; to: string } {
  const fy = financialYear(asOf)
  switch (kind) {
    case 'thisFY':
      return fyBounds(fy.startYear)
    case 'lastFY':
      return fyBounds(fy.startYear - 1)
    case 'ytd':
      return { from: fyBounds(fy.startYear).from, to: asOf }
    case 'sinceStart':
      return { from: startDate, to: asOf }
    case 'next12':
      return { from: asOf, to: shiftMonths(asOf, 12) }
    case 'last12':
      return { from: shiftMonths(asOf, -12), to: asOf }
    case 'all':
    default:
      return { from: '', to: '' }
  }
}

/** Add months to an ISO date, clamping the day to the target month's end. */
function shiftMonths(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const target = new Date(Date.UTC(y, m - 1 + n, 1))
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate()
  target.setUTCDate(Math.min(d, lastDay))
  return target.toISOString().slice(0, 10)
}

export type SortDir = 'asc' | 'desc'

/**
 * Return a new array sorted by a numeric or string key.
 *
 * Stable and non-mutating. Strings compare lexically (so ISO dates sort
 * chronologically); numbers compare numerically.
 */
export function sortRows<T>(rows: T[], key: (r: T) => number | string, dir: SortDir): T[] {
  const sign = dir === 'asc' ? 1 : -1
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const ka = key(a.r)
      const kb = key(b.r)
      if (ka < kb) return -1 * sign
      if (ka > kb) return 1 * sign
      return a.i - b.i // stable
    })
    .map((x) => x.r)
}

/** Toggle helper for header-click sorting: same column flips direction. */
export function nextSort(
  current: { key: string; dir: SortDir } | null,
  key: string,
): { key: string; dir: SortDir } {
  if (current?.key === key) {
    return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  }
  return { key, dir: 'asc' }
}
