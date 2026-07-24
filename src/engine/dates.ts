/** Minimal, dependency-free date helpers operating on ISO YYYY-MM-DD strings. */

/** Parse an ISO date string to a UTC Date (date-only, no tz drift). */
export const parseISO = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

/** Format a Date back to ISO YYYY-MM-DD. */
export const toISO = (d: Date): string => d.toISOString().slice(0, 10)

/**
 * Add `n` calendar months to an ISO date, clamping the day to the end of the
 * target month (e.g. Jan 31 + 1 month → Feb 28/29).
 */
export const addMonths = (iso: string, n: number): string => {
  const d = parseISO(iso)
  const day = d.getUTCDate()
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1))
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate()
  target.setUTCDate(Math.min(day, lastDay))
  return toISO(target)
}

/** Whole days between two ISO dates (b − a). */
export const daysBetween = (a: string, b: string): number =>
  Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86_400_000)

/** Compare ISO dates: negative if a < b, 0 if equal, positive if a > b. */
export const cmpISO = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0

/**
 * Days between two ISO dates under the 30U/360 (US) convention: every month
 * counts as 30 days and every year as 360.
 *
 * Indian lenders quote this as the "profit days basis" and use it to pro-rate a
 * period when something happens mid-month — typically a rate reset. A full
 * billing month is exactly 30, so interest over a whole period reduces to
 * annual/12 and matches the simple monthly convention.
 */
export const days30U360 = (a: string, b: string): number => {
  const [y1, m1, day1] = a.split('-').map(Number)
  const [y2, m2, day2] = b.split('-').map(Number)
  const d1 = Math.min(day1, 30)
  // Under the US rule D2 is only capped once D1 has already landed on 30.
  const d2 = d1 === 30 ? Math.min(day2, 30) : day2
  return (y2 - y1) * 360 + (m2 - m1) * 30 + (d2 - d1)
}
