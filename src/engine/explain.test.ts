/**
 * The plain-language layer must not invent numbers. Every assertion here ties a
 * sentence's figure back to the engine result it claims to describe.
 *
 * Figures are synthetic — see the note in pool.test.ts.
 */
import { describe, it, expect } from 'vitest'
import { computePool } from './pool'
import { computeCounterfactual } from './counterfactual'
import { explainLoan } from './explain'
import type { MasterLoan, Borrower } from './types'

const BORROWERS: Borrower[] = [
  { id: 'a', name: 'A', allocation: 50 },
  { id: 'b', name: 'B', allocation: 30 },
  { id: 'c', name: 'C', allocation: 20 },
]

const plainLoan: MasterLoan = {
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

/** A year of moratorium at a token payment, then EMI — and two rate rises. */
const hardLoan: MasterLoan = {
  ...plainLoan,
  rateTimeline: [
    { id: 'r0', effectiveDate: '2022-03-07', annualRatePct: 12 },
    { id: 'r1', effectiveDate: '2023-01-01', annualRatePct: 13 },
    { id: 'r2', effectiveDate: '2024-01-01', annualRatePct: 14 },
  ],
  phases: [
    {
      id: 'p0',
      kind: 'grace',
      startDate: '2022-03-07',
      fixedPayment: 2000,
      capitalizeShortfall: true,
    },
    { id: 'p1', kind: 'emi', startDate: '2023-03-07', fixedPayment: null, capitalizeShortfall: false },
  ],
}

describe('explainLoan', () => {
  const pool = computePool({ loan: hardLoan, borrowers: BORROWERS })
  const cf = computeCounterfactual({ loan: hardLoan, borrowers: BORROWERS })
  const story = explainLoan(hardLoan, pool, '2024-06-10', cf)

  it('reports the same headline figures as the pool engine', () => {
    expect(story.borrowed).toBe(pool.disbursed)
    expect(story.totalInterest).toBe(pool.totalInterest)
    expect(story.totalRepaid).toBeCloseTo(pool.disbursed + pool.totalInterest, 2)
    expect(story.peakBalance).toBe(pool.peakBalance)
    expect(story.capitalized).toBe(pool.totalCapitalized)
  })

  it('the bridge adds up to the total repaid', () => {
    const sum = story.steps.reduce((a, s) => a + s.amount, 0)
    expect(sum).toBeCloseTo(story.totalRepaid, 0)
  })

  it('names both causes when the loan had a moratorium and rate rises', () => {
    expect(story.steps.map((s) => s.key)).toEqual([
      'borrowed',
      'baseInterest',
      'moratorium',
      'rateRises',
    ])
    // Every step carries a plain-language reason, not just a number.
    story.steps.forEach((s) => expect(s.because.length).toBeGreaterThan(20))
  })

  it('detects that the debt grew above what was borrowed', () => {
    expect(story.grew).toBe(true)
    expect(story.growthAboveBorrowed).toBeGreaterThan(0)
    expect(story.graceMonths).toBeGreaterThan(0)
  })

  it('tracks the rate journey and its range', () => {
    expect(story.rate.startPct).toBe(12)
    expect(story.rate.maxPct).toBe(14)
    expect(story.rate.changes).toBe(2)
    expect(story.rate.steps).toHaveLength(3)
  })

  it('progress is cut at the reference date and ties to the pool rows', () => {
    const due = pool.rows.filter((r) => r.dueDate <= '2024-06-10')
    expect(story.progress.installmentsDone).toBe(due.length)
    expect(story.progress.installmentsTotal).toBe(pool.rows.length)
    expect(story.progress.outstanding).toBeCloseTo(due.at(-1)!.closingBalance, 2)
    expect(story.progress.finishDate).toBe(pool.rows.at(-1)!.dueDate)
  })

  // On a capitalizing loan the balance sits above the disbursement for years.
  // Measured against what was borrowed, "repaid" goes negative and reads as a
  // bug; it is measured against the high-water mark instead.
  it('never reports negative progress while the debt is still above the loan', () => {
    const early = explainLoan(hardLoan, pool, '2023-06-10').progress
    expect(early.aboveOriginal).toBe(true)
    expect(early.clearedPct).toBeGreaterThanOrEqual(0)
    expect(early.highWater).toBeGreaterThan(pool.disbursed)
  })

  it('separates interest charged from interest actually paid', () => {
    // Mid-moratorium the token payment is far below the interest being charged,
    // and the gap is exactly what gets added to the debt.
    const inGrace = explainLoan(hardLoan, pool, '2022-12-10').progress
    expect(inGrace.interestSoFar).toBeGreaterThan(inGrace.paidSoFar)
    expect(inGrace.capitalizedSoFar).toBeGreaterThan(0)
    // Once real EMIs are running, payments overtake the interest charged. The
    // page must not assert the mid-moratorium relationship as if it always held.
    expect(story.progress.paidSoFar).toBeGreaterThan(story.progress.interestSoFar)
  })

  it('progress degenerates to the ordinary meaning on a plain loan', () => {
    const plainPool2 = computePool({ loan: plainLoan, borrowers: BORROWERS })
    const pr = explainLoan(plainLoan, plainPool2, '2024-03-07').progress
    expect(pr.aboveOriginal).toBe(false)
    expect(pr.highWater).toBeCloseTo(plainPool2.disbursed, 2)
    expect(pr.capitalizedSoFar).toBe(0)
  })

  describe('a plain loan with nothing unusual', () => {
    const plainPool = computePool({ loan: plainLoan, borrowers: BORROWERS })
    const plainStory = explainLoan(plainLoan, plainPool, '2023-01-10')

    it('does not claim the debt grew', () => {
      expect(plainStory.grew).toBe(false)
      expect(plainStory.graceMonths).toBe(0)
    })
    it('offers no cause breakdown without a counterfactual', () => {
      expect(plainStory.steps.map((s) => s.key)).toEqual(['borrowed', 'baseInterest'])
    })
    it('reports a flat rate as zero changes', () => {
      expect(plainStory.rate.changes).toBe(0)
      expect(plainStory.rate.startPct).toBe(plainStory.rate.maxPct)
    })
  })

  it('survives an empty loan without throwing', () => {
    const empty = computePool({ loan: { ...plainLoan, principal: 0 }, borrowers: BORROWERS })
    const s = explainLoan({ ...plainLoan, principal: 0 }, empty, '2024-01-01')
    expect(s.progress.installmentsTotal).toBe(0)
    expect(s.perRupee).toBe(0)
    expect(s.rate.steps.length).toBeGreaterThan(0) // still knows the sanctioned rate
  })
})
