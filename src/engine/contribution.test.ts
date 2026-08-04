/**
 * Contribution over time must agree with the Settlement tab at its last point —
 * that is the whole reason it calls `computeSettlement` rather than reimplementing
 * the position math.
 */
import { describe, it, expect } from 'vitest'
import { computePool } from './pool'
import { computeSettlement } from './settlement'
import { contributionOverTime, floatPeaks } from './contribution'
import type { MasterLoan, Borrower, Payment } from './types'

const BORROWERS: Borrower[] = [
  { id: 'a', name: 'A', allocation: 50 },
  { id: 'b', name: 'B', allocation: 30 },
  { id: 'c', name: 'C', allocation: 20 },
]

const LOAN: MasterLoan = {
  principal: 1_200_000,
  startDate: '2022-03-07',
  tenureMonths: 60,
  frequency: 'monthly',
  interestType: 'reducing',
  dayCount: 'monthly',
  allocationMode: 'percent',
  resetStrategy: 'TENURE',
  maxTenureMonths: 120,
  rateTimeline: [{ id: 'r0', effectiveDate: '2022-03-07', annualRatePct: 12 }],
  roundTo: 'rupee',
}

/** A alone pays the bank for the first three installments. */
const PAYMENTS: Payment[] = [
  { id: 'p1', borrowerId: 'a', date: '2022-04-07', amount: 26_700, kind: 'regular' },
  { id: 'p2', borrowerId: 'a', date: '2022-05-07', amount: 26_700, kind: 'regular' },
  { id: 'p3', borrowerId: 'a', date: '2022-06-07', amount: 26_700, kind: 'regular' },
]

const build = (payments: Payment[] = PAYMENTS, asOf = '2022-08-07') => {
  const pool = computePool({ loan: LOAN, borrowers: BORROWERS, payments })
  const series = contributionOverTime({
    pool,
    borrowers: BORROWERS,
    payments,
    settlements: [],
    asOf,
  })
  return { pool, series, asOf, payments }
}

describe('contributionOverTime', () => {
  it('stops at the reference date and produces a point per installment', () => {
    const { pool, series, asOf } = build()
    const dueByThen = pool.rows.filter((r) => r.dueDate <= asOf)
    expect(series).toHaveLength(dueByThen.length)
    expect(series.every((p) => p.date <= asOf)).toBe(true)
  })

  it('ends exactly where the Settlement tab does', () => {
    const { pool, series, asOf, payments } = build()
    const report = computeSettlement(pool, BORROWERS, payments, [], asOf)
    const last = series[series.length - 1]
    expect(last.totalToBank).toBe(report.recordedToBank)
    for (const position of report.positions) {
      const slice = last.perBorrower.find((p) => p.borrowerId === position.borrowerId)!
      expect(slice.net).toBe(position.net)
      expect(slice.paidToBank).toBe(position.paidToBank)
      expect(slice.fairShare).toBe(position.fairShare)
    }
  })

  it('nets to zero at every point — one person ahead means another behind', () => {
    const { series } = build()
    for (const point of series) {
      const sum = point.perBorrower.reduce((n, p) => n + p.net, 0)
      expect(Math.abs(sum)).toBeLessThanOrEqual(1)
    }
  })

  it('shows the payer moving ahead as they carry the others', () => {
    const { series } = build()
    const netOfA = series.map((p) => p.perBorrower.find((x) => x.borrowerId === 'a')!.net)
    // A pays everything, so A ends ahead and the others behind.
    expect(netOfA[netOfA.length - 1]).toBeGreaterThan(0)
    const last = series[series.length - 1]
    expect(last.perBorrower.find((p) => p.borrowerId === 'b')!.net).toBeLessThan(0)
  })

  it('leaves everyone square when nobody has paid anything', () => {
    const { series } = build([])
    for (const point of series) {
      expect(point.totalToBank).toBe(0)
      expect(point.perBorrower.every((p) => p.net === 0)).toBe(true)
    }
  })
})

describe('floatPeaks', () => {
  it('names who carried the most, how much, and for how long', () => {
    const { series } = build()
    const peaks = floatPeaks(series, BORROWERS)
    const a = peaks.find((p) => p.borrowerId === 'a')!
    expect(a.peakNet).toBeGreaterThan(0)
    expect(a.peakDate).not.toBe('')
    expect(a.monthsAhead).toBeGreaterThan(0)
    // Nobody who never paid can be ahead.
    expect(peaks.find((p) => p.borrowerId === 'c')!.peakNet).toBe(0)
  })
})
