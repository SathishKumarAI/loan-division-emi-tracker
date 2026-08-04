/**
 * Who has been carrying the loan, month by month.
 *
 * The Settlement tab answers this for one date: who is ahead, who is behind,
 * and what would square them. It cannot show that one person has carried the
 * float for two years, or the month somebody stopped contributing. That is what
 * this is for — the same position, evaluated at every installment date.
 *
 * `ContributionTimeline` in poolCharts already plots the schedule's per-person
 * shares. This is the other half: not what the schedule attributed, but what
 * money each person actually sent.
 *
 * It computes no position math of its own — every point calls `computeSettlement`
 * at that date, so the last point equals the Settlement tab exactly. Nothing
 * else would be worth having: two ways of computing a position is how they end
 * up disagreeing.
 */
import { computeSettlement } from './settlement'
import { cmpISO } from './dates'
import type { Borrower, Payment, Settlement, PoolResult } from './types'

/** One person's standing at one date. */
export interface ContributionSlice {
  borrowerId: string
  /** Cumulative cash they have sent the loan account. */
  paidToBank: number
  /** Their share of everything that reached the bank by this date. */
  fairShare: number
  /** Positive: they are ahead and owed. Negative: they are behind. */
  net: number
}

/** The group's standing at one installment date. */
export interface ContributionPoint {
  date: string
  /** Installment index this date belongs to. */
  index: number
  /** Everything recorded as reaching the bank by this date. */
  totalToBank: number
  /** What the schedule had required by this date. */
  scheduledToDate: number
  perBorrower: ContributionSlice[]
}

export interface ContributionInput {
  pool: PoolResult
  borrowers: Borrower[]
  payments: Payment[]
  settlements: Settlement[]
  /** Nothing after this date is evaluated — the future has no payments in it. */
  asOf: string
}

/**
 * The settlement position at every installment date up to `asOf`.
 *
 * Dates come from the schedule rather than from the payments, so a month nobody
 * paid in still produces a point — that gap is exactly what the series is meant
 * to show.
 */
export function contributionOverTime(input: ContributionInput): ContributionPoint[] {
  const { pool, borrowers, payments, settlements, asOf } = input

  return pool.rows
    .filter((row) => cmpISO(row.dueDate, asOf) <= 0)
    .map((row) => {
      const report = computeSettlement(pool, borrowers, payments, settlements, row.dueDate)
      return {
        date: row.dueDate,
        index: row.index,
        totalToBank: report.recordedToBank,
        scheduledToDate: report.scheduledToDate,
        perBorrower: report.positions.map((p) => ({
          borrowerId: p.borrowerId,
          paidToBank: p.paidToBank,
          fairShare: p.fairShare,
          net: p.net,
        })),
      }
    })
}

/** The largest float any one person has carried, and when it peaked. */
export interface FloatPeak {
  borrowerId: string
  /** Most they were ever ahead of the group. */
  peakNet: number
  peakDate: string
  /** Installments spent ahead by more than a rupee. */
  monthsAhead: number
}

/**
 * Who carried the most, for how long.
 *
 * "Ahead" is measured at more than ₹1 to keep per-period rounding dust from
 * counting as a month of carrying the group.
 */
export function floatPeaks(series: ContributionPoint[], borrowers: Borrower[]): FloatPeak[] {
  return borrowers.map((b) => {
    let peakNet = 0
    let peakDate = ''
    let monthsAhead = 0
    for (const point of series) {
      const slice = point.perBorrower.find((p) => p.borrowerId === b.id)
      if (!slice) continue
      if (slice.net > 1) monthsAhead += 1
      if (slice.net > peakNet) {
        peakNet = slice.net
        peakDate = point.date
      }
    }
    return { borrowerId: b.id, peakNet, peakDate, monthsAhead }
  })
}
