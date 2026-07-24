/**
 * Tests for early-closure economics.
 *
 * Synthetic loan, chosen so the figures are readable: ₹12,00,000 at 12% p.a.,
 * split 50/30/20, no grace. Real figures live in the gitignored localcheck.
 */
import { describe, it, expect } from 'vitest'
import { computePool } from './pool'
import { analyzeClosure, closureCurve } from './closure'
import type { MasterLoan, Borrower } from './types'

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

const pool = computePool({ loan: LOAN, borrowers: BORROWERS })
const lastRow = pool.rows[pool.rows.length - 1]

describe('analyzeClosure — payoff and saving', () => {
  const mid = pool.rows[11] // one year in
  const a = analyzeClosure(pool, { date: mid.dueDate })

  it('reports the outstanding to clear as the balance at that installment', () => {
    expect(a.payoff).toBe(mid.closingBalance)
    expect(a.anchoredToInstallment).toBe(true)
    expect(a.atInstallment).toBe(mid.index)
  })

  it('splits interest into borne-to-date and remaining-if-held', () => {
    expect(a.interestToDate).toBeCloseTo(mid.cumulativeInterest, 2)
    expect(a.interestToDate + a.interestRemainingIfHeld).toBeCloseTo(pool.totalInterest, 0)
  })

  it('interest saved equals the interest you would still owe if you held', () => {
    expect(a.interestSaved).toBe(a.interestRemainingIfHeld)
    expect(a.interestSaved).toBeGreaterThan(0)
  })

  it('all-in cost = everything paid so far + the payoff', () => {
    expect(a.allInCost).toBeCloseTo(a.paidToDate + a.payoff, 2)
    expect(a.costOfCredit).toBeCloseTo(a.allInCost - pool.disbursed, 2)
  })

  it('closing early costs less than running to term', () => {
    expect(a.costOfCredit).toBeLessThan(pool.totalInterest)
    expect(a.totalIfHeldToTerm).toBeCloseTo(pool.disbursed + pool.totalInterest, 0)
  })
})

describe('analyzeClosure — per person', () => {
  const a = analyzeClosure(pool, { date: pool.rows[11].dueDate })

  it("each person's payoff sums to the pooled payoff", () => {
    const sum = a.perBorrower.reduce((t, p) => t + p.payoff, 0)
    expect(sum).toBeCloseTo(a.payoff, 2)
  })

  it("each person's interest saved sums to the pooled saving", () => {
    const sum = a.perBorrower.reduce((t, p) => t + p.interestSaved, 0)
    expect(sum).toBeCloseTo(a.interestSaved, 0)
  })

  it('total to settle is payoff plus that person’s share of any charge', () => {
    for (const p of a.perBorrower) {
      expect(p.totalToSettle).toBeCloseTo(p.payoff + p.charge, 2)
    }
  })
})

describe('analyzeClosure — foreclosure charge', () => {
  const date = pool.rows[11].dueDate

  it('applies no charge by default, and says why', () => {
    const a = analyzeClosure(pool, { date })
    expect(a.charge).toBe(0)
    expect(a.netSaved).toBe(a.interestSaved)
    expect(a.notes.join(' ')).toMatch(/RBI bars pre-payment charges/)
  })

  it('applies a percentage charge when overridden', () => {
    const a = analyzeClosure(pool, { date, chargePct: 2 })
    expect(a.charge).toBeCloseTo(a.payoff * 0.02, 0)
    expect(a.netSaved).toBeCloseTo(a.interestSaved - a.charge, 0)
    expect(a.totalToClose).toBeCloseTo(a.payoff + a.charge, 2)
  })

  it('adds a flat charge on top', () => {
    const a = analyzeClosure(pool, { date, chargePct: 1, chargeFlat: 5000 })
    expect(a.charge).toBeCloseTo(a.payoff * 0.01 + 5000, 0)
  })

  it('splits the charge across people in proportion to their payoff', () => {
    const a = analyzeClosure(pool, { date, chargePct: 2 })
    const sum = a.perBorrower.reduce((t, p) => t + p.charge, 0)
    expect(sum).toBeCloseTo(a.charge, 0)
  })
})

describe('analyzeClosure — boundaries', () => {
  it('closing on the final installment leaves nothing outstanding', () => {
    const a = analyzeClosure(pool, { date: lastRow.dueDate })
    expect(a.payoff).toBe(0)
    expect(a.interestSaved).toBe(0)
    expect(a.notes.join(' ')).toMatch(/already closed/)
  })

  it('closing after the loan ends is a no-op with nothing to pay', () => {
    const a = analyzeClosure(pool, { date: '2099-01-01' })
    expect(a.payoff).toBe(0)
    expect(a.interestSaved).toBe(0)
  })

  it('flags an off-installment date and warns about broken-period interest', () => {
    // A date between installments 11 and 12.
    const between = '2023-02-20'
    const a = analyzeClosure(pool, { date: between })
    expect(a.anchoredToInstallment).toBe(false)
    expect(a.notes.join(' ')).toMatch(/broken-period interest/)
  })
})

describe('closureCurve', () => {
  const curve = closureCurve(pool)

  it('has a point per installment', () => {
    expect(curve).toHaveLength(pool.rows.length)
  })

  it('payoff falls monotonically as the loan is paid down', () => {
    for (let i = 1; i < curve.length; i++) {
      expect(curve[i].payoff).toBeLessThanOrEqual(curve[i - 1].payoff + 0.01)
    }
  })

  it('interest saved shrinks to zero as closure approaches term', () => {
    expect(curve[0].interestSaved).toBeGreaterThan(curve[curve.length - 1].interestSaved)
    expect(curve[curve.length - 1].interestSaved).toBe(0)
  })

  it('reflects a charge when asked', () => {
    const charged = closureCurve(pool, { chargePct: 2 })
    // Early on, the charge eats into the saving.
    expect(charged[3].netSaved).toBeLessThan(curve[3].netSaved)
  })
})
