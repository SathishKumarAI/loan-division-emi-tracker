/**
 * Financial-year aggregation, including the distinction 80E turns on: interest
 * CHARGED is not interest PAID when a moratorium capitalizes the charge.
 *
 * Synthetic loan, same as pool.test.ts: ₹12,00,000 split 50/30/20 at 12% p.a.
 */
import { describe, it, expect } from 'vitest'
import { computePool } from './pool'
import { byFiscalYear, fiscalYearOf, fyStartDate, fyEndDate, claimableByYear } from './fiscalYear'
import { sumMoney } from './money'
import type { MasterLoan, Borrower } from './types'

const BORROWERS: Borrower[] = [
  { id: 'a', name: 'A', allocation: 50 },
  { id: 'b', name: 'B', allocation: 30 },
  { id: 'c', name: 'C', allocation: 20 },
]

const baseLoan = (over: Partial<MasterLoan> = {}): MasterLoan => ({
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
  ...over,
})

/** A year of moratorium paying ₹2,000/month, the shortfall capitalized. */
const withGrace = baseLoan({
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
})

describe('fiscalYearOf', () => {
  it('starts a new year in April, the way Indian tax years run', () => {
    expect(fiscalYearOf('2024-03-31')).toBe('2023-24')
    expect(fiscalYearOf('2024-04-01')).toBe('2024-25')
    expect(fiscalYearOf('2024-12-31')).toBe('2024-25')
  })

  it('pads the closing year across a century boundary', () => {
    expect(fiscalYearOf('2099-05-01')).toBe('2099-00')
    expect(fyStartDate('2024-25')).toBe('2024-04-01')
    expect(fyEndDate('2024-25')).toBe('2025-03-31')
  })
})

describe('byFiscalYear', () => {
  it('covers every installment exactly once', () => {
    const pool = computePool({ loan: baseLoan(), borrowers: BORROWERS, payments: [] })
    const years = byFiscalYear(pool)
    expect(sumMoney(years.map((y) => y.interestCharged))).toBe(pool.totalInterest)
    expect(years.reduce((n, y) => n + y.installments, 0)).toBe(pool.rows.length)
  })

  it('runs in date order and each year picks up where the last left off', () => {
    const pool = computePool({ loan: baseLoan(), borrowers: BORROWERS, payments: [] })
    const years = byFiscalYear(pool)
    expect(years.map((y) => y.label)).toEqual([...years.map((y) => y.label)].sort())
    years.slice(1).forEach((y, i) => {
      expect(y.openingBalance).toBe(years[i].closingBalance)
    })
  })

  it('splits each year across the people with nothing left over', () => {
    const pool = computePool({ loan: baseLoan(), borrowers: BORROWERS, payments: [] })
    for (const y of byFiscalYear(pool)) {
      expect(sumMoney(y.perBorrower.map((p) => p.interestCharged))).toBe(y.interestCharged)
      expect(sumMoney(y.perBorrower.map((p) => p.principalRepaid))).toBe(y.principalRepaid)
    }
  })

  it('does not report capitalized interest as interest paid', () => {
    const pool = computePool({ loan: withGrace, borrowers: BORROWERS, payments: [] })
    const years = byFiscalYear(pool)
    const moratorium = years.find((y) => y.interestCapitalized > 0)!
    // The claim is what was paid, and during the moratorium most of the charge
    // was rolled into the balance instead.
    expect(moratorium.interestPaid).toBeLessThan(moratorium.interestCharged)
    expect(moratorium.interestPaid).toBe(
      Math.round((moratorium.interestCharged - moratorium.interestCapitalized) * 100) / 100,
    )
    expect(moratorium.interestPaid).toBeGreaterThanOrEqual(0)
  })

  it('reports charged and paid as the same figure once nothing is capitalized', () => {
    const pool = computePool({ loan: baseLoan(), borrowers: BORROWERS, payments: [] })
    for (const y of byFiscalYear(pool)) {
      expect(y.interestCapitalized).toBe(0)
      expect(y.interestPaid).toBe(y.interestCharged)
    }
  })
})

describe('claimableByYear', () => {
  it('lists a person’s paid interest, newest first, skipping empty years', () => {
    const pool = computePool({ loan: withGrace, borrowers: BORROWERS, payments: [] })
    const rows = claimableByYear(byFiscalYear(pool), 'a')
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((r) => r.interestPaid > 0)).toBe(true)
    expect(rows[0].label > rows[rows.length - 1].label).toBe(true)
  })
})
