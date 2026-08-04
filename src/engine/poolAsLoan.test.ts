/**
 * The projection from `PoolResult` into `LoanResult` must not invent, lose or
 * round any money — the pages reading `LoanResult` now show pooled figures, and
 * the whole point of the change is that they agree with the Division worksheet.
 *
 * Same synthetic loan as `pool.test.ts`: ₹12,00,000 split 50/30/20 at 12% p.a.
 */
import { describe, it, expect } from 'vitest'
import { computePool } from './pool'
import { poolAsLoanResult } from './poolAsLoan'
import { sumMoney } from './money'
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

const build = (payments: Payment[] = [], asOf = '2024-03-07') => {
  const pool = computePool({ loan: LOAN, borrowers: BORROWERS, payments })
  return { pool, result: poolAsLoanResult(pool, LOAN, BORROWERS, asOf) }
}

describe('poolAsLoanResult', () => {
  it('carries the pool totals through untouched', () => {
    const { pool, result } = build()
    expect(result.consolidated.totalInterest).toBe(pool.totalInterest)
    expect(result.consolidated.totalPaid).toBe(pool.totalPaid)
    expect(result.consolidated.rows).toHaveLength(pool.rows.length)
    expect(result.totals.borrowed).toBe(pool.disbursed)
  })

  it('splits the interest across people with nothing left over', () => {
    const { pool, result } = build()
    const perPerson = sumMoney(result.borrowers.map((b) => b.schedule.totalInterest))
    expect(perPerson).toBe(pool.totalInterest)
    expect(result.reconciliation.drift).toBe(0)
    expect(result.reconciliation.ok).toBe(true)
  })

  it("each person's schedule matches their slice of every pooled row", () => {
    const { pool, result } = build()
    const a = result.borrowers.find((b) => b.borrower.id === 'a')!
    const firstShare = pool.rows[0].shares.find((s) => s.borrowerId === 'a')!
    expect(a.schedule.rows[0].interest).toBe(firstShare.interest)
    expect(a.schedule.rows[0].openingBalance).toBe(firstShare.openingBalance)
    expect(a.schedule.rows[0].closingBalance).toBe(firstShare.closingBalance)
    // 50% of the loan, so 50% of the first month's interest.
    expect(a.allocatedPrincipal).toBe(600_000)
  })

  it('rolls up to the reference date, not to the end of the loan', () => {
    const { pool, result } = build([], '2023-03-07')
    const lastRowByThen = pool.rows.filter((r) => r.dueDate <= '2023-03-07').at(-1)!
    expect(result.totals.interestPaid).toBe(lastRowByThen.cumulativeInterest)
    expect(result.totals.principalRepaid).toBe(lastRowByThen.cumulativePrincipal)
    expect(result.totals.outstanding).toBe(lastRowByThen.closingBalance)
    expect(result.totals.interestPaid).toBeLessThan(pool.totalInterest)
  })

  it('reports the outstanding balance before the first installment falls due', () => {
    const { result } = build([], '2022-03-07')
    expect(result.totals.outstanding).toBe(1_200_000)
    expect(result.totals.interestPaid).toBe(0)
  })

  it('states the rate in force, there being one balance and one rate', () => {
    const { result } = build()
    expect(result.totals.blendedCurrentRatePct).toBe(12)
  })

  it('person totals sum to the consolidated schedule row by row', () => {
    const { result } = build()
    result.consolidated.rows.forEach((row, i) => {
      const parts = result.borrowers.map((b) => b.schedule.rows[i])
      expect(sumMoney(parts.map((p) => p.interest))).toBe(row.interest)
      expect(sumMoney(parts.map((p) => p.principal))).toBe(row.principal)
      expect(sumMoney(parts.map((p) => p.openingBalance))).toBe(row.openingBalance)
    })
  })
})
