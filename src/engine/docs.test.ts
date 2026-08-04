/**
 * The worked examples printed in `docs/math/` — asserted, so the docs cannot
 * quietly go stale.
 *
 * Every number here appears verbatim in a doc; the comment on each block says
 * where. If one of these fails, either the engine changed behaviour or the doc
 * is now lying — fix whichever is wrong, never the assertion alone.
 */
import { describe, it, expect } from 'vitest'
import { D } from './money'
import { amortize } from './amortize'
import { amortizeFlat } from './flat'
import { allocate } from './allocation'
import { computePool, distribute } from './pool'
import { computeSettlement } from './settlement'
import { computeCounterfactual } from './counterfactual'
import { costOf, annualPct, perHundredPerMonth } from './lending'
import type { MasterLoan, Borrower, Payment } from './types'

const timeline = (entries: [string, number][]) =>
  entries.map(([effectiveDate, annualRatePct], idx) => ({ id: `r${idx}`, effectiveDate, annualRatePct }))

const b = (id: string, name: string, allocation: number): Borrower => ({ id, name, allocation })

/** ₹3,00,000 at 9% over 12 months, split 50/30/20 — the running pooled example. */
const poolLoan: MasterLoan = {
  principal: 300000,
  startDate: '2024-01-01',
  tenureMonths: 12,
  frequency: 'monthly',
  interestType: 'reducing',
  dayCount: 'monthly',
  allocationMode: 'percent',
  resetStrategy: 'TENURE',
  maxTenureMonths: 24,
  rateTimeline: timeline([['2024-01-01', 9]]),
}
const poolPeople = [b('a', 'Asha', 50), b('b', 'Bala', 30), b('c', 'Chitra', 20)]

describe('docs/math/02 — EMI and the schedule', () => {
  const s = amortize({
    principal: 100000,
    startDate: '2024-01-01',
    tenureMonths: 12,
    rateTimeline: timeline([['2024-01-01', 12]]),
    resetStrategy: 'TENURE',
    maxTenureMonths: 12,
    dayCount: 'monthly',
  })

  it('₹1,00,000 at 12% for 12 months → EMI ₹8,884.88, interest ₹6,618.53', () => {
    expect(s.firstEmi).toBe(8884.88)
    expect(s.totalInterest).toBe(6618.53)
    expect(s.totalPaid).toBe(106618.53)
  })

  it('rows 1 and 2 match the table in the doc', () => {
    expect(s.rows[0]).toMatchObject({ interest: 1000, principal: 7884.88, closingBalance: 92115.12 })
    expect(s.rows[1]).toMatchObject({ interest: 921.15, principal: 7963.73, closingBalance: 84151.39 })
  })

  it('the final installment is a residual of ₹8,884.85 closing to zero', () => {
    expect(s.rows[11]).toMatchObject({ emi: 8884.85, isFinal: true, closingBalance: 0 })
  })

  it('flat interest on the same loan costs ₹12,000 with an EMI of ₹9,333.33', () => {
    const f = amortizeFlat({
      principal: 100000,
      startDate: '2024-01-01',
      tenureMonths: 12,
      rateTimeline: timeline([['2024-01-01', 12]]),
    })
    expect(f.firstEmi).toBe(9333.33)
    expect(f.totalInterest).toBe(12000)
  })

  it('8.5% → 9.5% reset: TENURE runs 128 months, EMI keeps 120 at a higher installment', () => {
    const base = {
      principal: 1000000,
      startDate: '2024-01-01',
      tenureMonths: 120,
      rateTimeline: timeline([
        ['2024-01-01', 8.5],
        ['2025-01-01', 9.5],
      ]),
      maxTenureMonths: 180,
      dayCount: 'monthly' as const,
    }
    const t = amortize({ ...base, resetStrategy: 'TENURE' })
    const e = amortize({ ...base, resetStrategy: 'EMI' })

    expect(t.firstEmi).toBe(12398.57)
    expect(t.rows[12].emi).toBe(12398.57)
    expect(t.actualTenureMonths).toBe(128)
    expect(t.totalInterest).toBe(576435.73)

    expect(e.rows[12].emi).toBe(12897.35)
    expect(e.actualTenureMonths).toBe(120)
    expect(e.totalInterest).toBe(542194.69)
  })
})

describe('docs/math/03 — dividing the loan', () => {
  it('allocation examples', () => {
    expect(allocate([b('A', 'A', 3), b('B', 'B', 2), b('C', 'C', 1)], 1000000, 'shares')).toEqual([
      { borrowerId: 'A', amount: 500000 },
      { borrowerId: 'B', amount: 333333.33 },
      { borrowerId: 'C', amount: 166666.67 },
    ])
    expect(
      allocate([b('A', 'A', 1), b('B', 'B', 1), b('C', 'C', 1)], 1000, 'shares').map((a) => a.amount),
    ).toEqual([333.33, 333.33, 333.34])
  })

  it('largest-remainder distribution examples', () => {
    expect(distribute(D(100), [D(1), D(1), D(1)], D('0.01')).map(String)).toEqual(['33.34', '33.33', '33.33'])
    expect(distribute(D(7), [D(1), D(1), D(1)], D(1)).map(String)).toEqual(['3', '2', '2'])
  })

  it('pooled period 1 divides ₹2,250 of interest 50/30/20', () => {
    const pool = computePool({ loan: poolLoan, borrowers: poolPeople })
    expect(pool.rows[0]).toMatchObject({ interest: 2250, payment: 26235.44, closingBalance: 276014.56 })
    expect(pool.rows[0].shares.map((s) => s.interest)).toEqual([1125, 675, 450])
    expect(pool.rows[0].shares.map((s) => s.closingBalance)).toEqual([138007.28, 82804.37, 55202.91])
    expect(pool.totalInterest).toBe(14825.3)
    expect(pool.perBorrower.map((p) => p.interestBorne)).toEqual([7412.67, 4447.59, 2965.04])
  })

  it("a prepayment lowers only the prepayer's interest", () => {
    const payments: Payment[] = [
      { id: 'p1', borrowerId: 'a', date: '2024-04-01', amount: 50000, kind: 'prepayment', paidTo: 'bank' },
    ]
    const pool = computePool({ loan: poolLoan, borrowers: poolPeople, payments })
    expect(pool.totalInterest).toBe(12931.63)
    expect(pool.perBorrower[0].interestBorne).toBe(5518.99)
    expect(pool.perBorrower[1].interestBorne).toBe(4447.59) // unchanged
    expect(pool.actualTenureMonths).toBe(12) // tenure held, installment falls instead
  })
})

describe('docs/math/04 — settlement', () => {
  it('one payer carrying three installments is owed by the other two', () => {
    const pool = computePool({ loan: poolLoan, borrowers: poolPeople })
    const payments: Payment[] = pool.rows.slice(0, 3).map((r, i) => ({
      id: `s${i}`,
      borrowerId: 'a',
      date: r.dueDate,
      amount: r.payment,
      kind: 'regular' as const,
      paidTo: 'bank' as const,
    }))
    const report = computeSettlement(pool, poolPeople, payments, [], '2024-04-01')

    expect(report.recordedToBank).toBe(78706.32)
    expect(report.positions.map((p) => p.fairShare)).toEqual([39353.16, 23611.89, 15741.27])
    expect(report.positions.map((p) => p.net)).toEqual([39353.16, -23611.89, -15741.27])
    expect(report.netSum).toBe(0)
    expect(report.transfers).toEqual([
      { fromBorrowerId: 'b', toBorrowerId: 'a', amount: 23611.89 },
      { fromBorrowerId: 'c', toBorrowerId: 'a', amount: 15741.27 },
    ])
  })
})

describe('docs/math/05 — moratorium, capitalization and the Shapley split', () => {
  const loan: MasterLoan = {
    principal: 1000000,
    startDate: '2022-01-01',
    tenureMonths: 60,
    frequency: 'monthly',
    interestType: 'reducing',
    dayCount: 'monthly',
    allocationMode: 'percent',
    resetStrategy: 'TENURE',
    maxTenureMonths: 84,
    rateTimeline: timeline([
      ['2022-01-01', 8],
      ['2023-01-01', 9.5],
    ]),
    phases: [
      { id: 'g', kind: 'grace', startDate: '2022-01-01', fixedPayment: 1000, capitalizeShortfall: true },
      { id: 'e', kind: 'emi', startDate: '2023-01-01', fixedPayment: null, capitalizeShortfall: false },
    ],
    roundTo: 'rupee',
  }
  const people = [b('a', 'Asha', 60), b('b', 'Bala', 40)]

  it('the first grace period capitalizes ₹5,667 onto the balance', () => {
    const pool = computePool({ loan, borrowers: people })
    expect(pool.rows[0]).toMatchObject({
      interest: 6667,
      payment: 1000,
      capitalized: 5667,
      closingBalance: 1005667,
    })
    expect(pool.peakBalance).toBe(1064452)
    expect(pool.totalInterest).toBe(297779)
    expect(pool.totalCapitalized).toBe(64452)
  })

  it('the four scenarios and their Shapley attribution', () => {
    const cf = computeCounterfactual({ loan, borrowers: people })
    expect(cf.scenarios.actual.totalInterest).toBe(297779)
    expect(cf.scenarios.noMoratorium.totalInterest).toBe(244779)
    expect(cf.scenarios.fixedRate.totalInterest).toBe(262276)
    expect(cf.scenarios.baseline.totalInterest).toBe(216586)

    expect(cf.excessInterest).toBe(81193)
    expect(cf.drivers.map((d) => d.interest)).toEqual([49345, 31848])
    // The property the whole decomposition exists for.
    expect(cf.drivers[0].interest + cf.drivers[1].interest).toBe(cf.excessInterest)
  })
})

describe('docs/math/06 — true cost of a quote', () => {
  const base = { principal: 100000, tenureMonths: 12, startDate: '2024-01-01' }

  it('₹2 per ₹100 per month is a 24% quote that costs 46.6% in bank terms', () => {
    const flat = costOf({ ...base, quote: perHundredPerMonth(2), fees: { processingPct: 2, gstPct: 18 } })
    expect(flat.emi).toBe(10333.33)
    expect(flat.totalPaid).toBe(126360)
    expect(flat.quotedAnnualPct).toBe(24)
    expect(flat.equivalentReducingAnnualPct).toBeCloseTo(46.6, 1)
    expect(flat.effectiveAnnualPct).toBeCloseTo(57.96, 1)
  })

  it('the same 24% on reducing balance costs 28.7%', () => {
    const red = costOf({ ...base, quote: annualPct(24), fees: { processingPct: 2, gstPct: 18 } })
    expect(red.emi).toBe(9455.96)
    expect(red.equivalentReducingAnnualPct).toBeCloseTo(28.69, 1)
  })

  it('a fee-free reducing-balance loan solves back to its own quoted rate', () => {
    const clean = costOf({ ...base, quote: annualPct(12) })
    expect(clean.emi).toBe(8884.88)
    expect(clean.equivalentReducingAnnualPct).toBeCloseTo(12, 3)
    expect(clean.effectiveAnnualPct).toBeCloseTo(12.68, 2)
  })
})
