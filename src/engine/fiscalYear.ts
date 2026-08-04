/**
 * The loan cut by Indian financial year (1 April – 31 March).
 *
 * Two things need this. A borrower claiming the Section 80E deduction on an
 * education loan needs interest **paid** in the year — and on this loan that is
 * not the same as interest **charged**, because during the moratorium the
 * charge was capitalized onto the balance rather than paid. Reporting the
 * charged figure would overstate the claim. Both are returned, separately
 * labelled, and the per-person split is what each person can actually claim:
 * 80E is claimed by the person who paid.
 *
 * The same aggregation answers "what did this loan cost us each year", which is
 * the year-on-year view the Reports page wants.
 */
import { D, money, sumMoney } from './money'
import type { PoolResult } from './types'

/** One person's slice of a financial year. */
export interface FyBorrowerSlice {
  borrowerId: string
  /** Interest the schedule charged them this year. */
  interestCharged: number
  /** Of that, the part they actually paid — the 80E-relevant figure. */
  interestPaid: number
  /** Interest added to their balance instead of being paid. */
  interestCapitalized: number
  principalRepaid: number
  /** Everything they paid this year, interest and principal together. */
  paid: number
  /** What they still owed at the end of the year. */
  closingBalance: number
}

/** One financial year of the loan. */
export interface FiscalYear {
  /** "2024-25" — the form Indian tax paperwork uses. */
  label: string
  /** 1 April of the opening year. */
  startDate: string
  /** 31 March of the closing year. */
  endDate: string
  /** Installments falling due inside the year. */
  installments: number
  interestCharged: number
  interestPaid: number
  interestCapitalized: number
  principalRepaid: number
  paid: number
  /** Pool balance at the start and end of the year. */
  openingBalance: number
  closingBalance: number
  perBorrower: FyBorrowerSlice[]
}

/**
 * The Indian financial year containing a date: April starts a new one, so
 * 2024-03-31 is "2023-24" and 2024-04-01 is "2024-25".
 */
export const fiscalYearOf = (iso: string): string => {
  const year = Number(iso.slice(0, 4))
  const month = Number(iso.slice(5, 7))
  const start = month >= 4 ? year : year - 1
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}

/** First day of a financial year labelled "2024-25". */
export const fyStartDate = (label: string): string => `${label.slice(0, 4)}-04-01`

/** Last day of a financial year labelled "2024-25". */
export const fyEndDate = (label: string): string =>
  `${Number(label.slice(0, 4)) + 1}-03-31`

/**
 * Group a pooled schedule into financial years.
 *
 * Years with no installment are omitted rather than emitted empty — a gap in
 * the table would be a schedule bug, not a quiet zero.
 */
export function byFiscalYear(pool: PoolResult): FiscalYear[] {
  const years = new Map<string, typeof pool.rows>()
  for (const row of pool.rows) {
    const label = fiscalYearOf(row.dueDate)
    const rows = years.get(label) ?? []
    rows.push(row)
    years.set(label, rows)
  }

  return [...years.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([label, rows]) => {
      const borrowerIds = pool.perBorrower.map((p) => p.borrowerId)
      const perBorrower: FyBorrowerSlice[] = borrowerIds.map((borrowerId) => {
        const shares = rows
          .map((r) => r.shares.find((s) => s.borrowerId === borrowerId))
          .filter((s): s is NonNullable<typeof s> => !!s)
        const interestCharged = sumMoney(shares.map((s) => s.interest))
        const interestCapitalized = sumMoney(shares.map((s) => s.capitalized))
        return {
          borrowerId,
          interestCharged,
          // What they paid towards interest: charged less the part rolled into
          // the balance. This is the figure 80E is claimed on.
          interestPaid: money(D(interestCharged).minus(interestCapitalized)),
          interestCapitalized,
          principalRepaid: sumMoney(shares.map((s) => s.principal)),
          paid: sumMoney(shares.map((s) => s.paid)),
          closingBalance: shares.length ? shares[shares.length - 1].closingBalance : 0,
        }
      })

      const interestCharged = sumMoney(rows.map((r) => r.interest))
      const interestCapitalized = sumMoney(rows.map((r) => r.capitalized))
      return {
        label,
        startDate: fyStartDate(label),
        endDate: fyEndDate(label),
        installments: rows.length,
        interestCharged,
        interestPaid: money(D(interestCharged).minus(interestCapitalized)),
        interestCapitalized,
        principalRepaid: sumMoney(rows.map((r) => r.principal)),
        paid: sumMoney(rows.map((r) => r.payment)),
        openingBalance: rows[0].openingBalance,
        closingBalance: rows[rows.length - 1].closingBalance,
        perBorrower,
      }
    })
}

/** One person's 80E-relevant interest across every year, newest first. */
export const claimableByYear = (
  years: FiscalYear[],
  borrowerId: string,
): { label: string; interestPaid: number }[] =>
  years
    .map((y) => ({
      label: y.label,
      interestPaid: y.perBorrower.find((p) => p.borrowerId === borrowerId)?.interestPaid ?? 0,
    }))
    .filter((y) => y.interestPaid > 0)
    .reverse()
