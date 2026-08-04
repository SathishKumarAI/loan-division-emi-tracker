/**
 * Tests for the pooled-division engine.
 *
 * Figures here are synthetic. The real loan this was built for is personal
 * financial data and lives outside the repo; `pool.local.test.ts` (gitignored)
 * reconciles the same engine against that real bank schedule row by row.
 *
 * The synthetic loan is chosen so every share divides exactly, which makes the
 * assertions readable: ₹12,00,000 split 50/30/20 at 12% p.a. charges ₹12,000 of
 * interest a month, dividing as ₹6,000 / ₹3,600 / ₹2,400.
 */
import { describe, it, expect } from 'vitest'
import { computePool, distribute, activePhase, periodCuts, poolTotalsAsOf } from './pool'
import { days30U360 } from './dates'
import { D } from './money'
import type { MasterLoan, Borrower, Payment } from './types'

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

/** One year of moratorium at ₹2,000/month, then EMI the engine solves for. */
const withGrace = (over: Partial<MasterLoan> = {}): MasterLoan =>
  baseLoan({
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
    ...over,
  })

describe('distribute', () => {
  it('splits exactly, with no drift against the total', () => {
    const parts = distribute(D(12_000), [D(600_000), D(360_000), D(240_000)], D(1))
    expect(parts.map((p) => p.toNumber())).toEqual([6000, 3600, 2400])
  })

  it('hands leftover units to whoever was rounded down hardest', () => {
    // 100 split three ways cannot divide evenly; the parts must still sum to 100.
    const parts = distribute(D(100), [D(1), D(1), D(1)], D(1))
    const nums = parts.map((p) => p.toNumber())
    expect(nums.reduce((a, b) => a + b, 0)).toBe(100)
    expect(nums.filter((n) => n === 34)).toHaveLength(1)
    expect(nums.filter((n) => n === 33)).toHaveLength(2)
  })

  it('never loses a paise across an awkward split', () => {
    const parts = distribute(D('1000.00'), [D(1), D(3), D(7), D(11)], D('0.01'))
    const sum = parts.reduce((a, p) => a.plus(p), D(0))
    expect(sum.toFixed(2)).toBe('1000.00')
  })

  it('does not drop money when every weight is zero', () => {
    const parts = distribute(D(500), [D(0), D(0)], D(1))
    expect(parts.reduce((a, p) => a.plus(p), D(0)).toNumber()).toBe(500)
  })
})

describe('activePhase', () => {
  const phases = withGrace().phases!

  it('returns the latest phase that has started', () => {
    expect(activePhase(phases, '2022-06-07')?.kind).toBe('grace')
    expect(activePhase(phases, '2023-04-07')?.kind).toBe('emi')
  })

  it('returns null before any phase and when none are defined', () => {
    expect(activePhase(phases, '2022-01-01')).toBeNull()
    expect(activePhase(undefined, '2022-06-07')).toBeNull()
  })
})

describe('computePool — dividing the interest', () => {
  const r = computePool({ loan: baseLoan(), borrowers: BORROWERS })
  const first = r.rows[0]

  it('charges interest on the pooled balance, not per person', () => {
    // 12,00,000 × 12%/12 = 12,000
    expect(first.openingBalance).toBe(1_200_000)
    expect(first.interest).toBe(12_000)
  })

  it('divides that charge by each person’s share of the balance', () => {
    expect(first.shares.map((s) => s.interest)).toEqual([6000, 3600, 2400])
    expect(first.shares.map((s) => Math.round(s.sharePct))).toEqual([50, 30, 20])
  })

  it('keeps the divided interest summing to the pool charge on every row', () => {
    for (const row of r.rows) {
      const sum = row.shares.reduce((a, s) => a + s.interest, 0)
      expect(sum).toBeCloseTo(row.interest, 2)
    }
  })

  it('keeps the per-person balances summing to the pool balance on every row', () => {
    expect(r.reconciliation.sharesSumToPool).toBe(true)
    expect(r.reconciliation.maxRowDrift).toBeLessThan(0.01)
  })

  it('closes the loan to zero', () => {
    expect(r.rows[r.rows.length - 1].closingBalance).toBe(0)
    expect(r.reconciliation.ok).toBe(true)
  })
})

describe('computePool — grace phase capitalizes the shortfall', () => {
  const r = computePool({ loan: withGrace(), borrowers: BORROWERS })
  const first = r.rows[0]

  it('collects only the fixed payment', () => {
    expect(first.payment).toBe(2000)
    expect(first.shares.map((s) => s.paid)).toEqual([1000, 600, 400])
  })

  it('adds the uncovered interest to each person’s own balance', () => {
    // interest 6,000/3,600/2,400 less paid 1,000/600/400
    expect(first.shares.map((s) => s.capitalized)).toEqual([5000, 3000, 2000])
    expect(first.capitalized).toBe(10_000)
    expect(first.principal).toBe(0)
  })

  it('grows the balance instead of reducing it', () => {
    expect(first.closingBalance).toBe(1_210_000)
    expect(first.closingBalance).toBeGreaterThan(first.openingBalance)
    expect(r.peakBalance).toBeGreaterThan(1_200_000)
  })

  it('charges interest on the capitalized interest the following month', () => {
    // The balance grew by 10,000, so the next charge is 12,100 not 12,000.
    expect(r.rows[1].interest).toBe(12_100)
  })

  it('warns that negative amortization occurred, and says how far the balance grew', () => {
    const warning = r.warnings.find((w) => w.includes('Negative amortization'))
    expect(warning).toBeDefined()
    // Due dates run 2022-04-07 … 2023-02-07 under grace; the 12th falls on the
    // day the EMI phase starts, so it is already a repaying period.
    expect(warning).toContain('11 period(s)')
    expect(r.rows.filter((row) => row.phaseKind === 'grace')).toHaveLength(11)
    expect(r.rows[11].phaseKind).toBe('emi')
  })

  it('switches to real repayment when the EMI phase starts', () => {
    const emiRows = r.rows.filter((row) => row.phaseKind === 'emi')
    expect(emiRows.length).toBeGreaterThan(0)
    expect(emiRows[0].capitalized).toBe(0)
    expect(emiRows[0].principal).toBeGreaterThan(0)
    expect(r.rows[r.rows.length - 1].closingBalance).toBe(0)
  })

  it('reports the capitalized total separately from interest charged', () => {
    expect(r.totalCapitalized).toBeGreaterThan(0)
    expect(r.totalInterest).toBeGreaterThan(r.totalCapitalized)
  })
})

describe('computePool — repaying faster reduces your share of future interest', () => {
  const payments: Payment[] = [
    { id: 'p1', borrowerId: 'c', date: '2022-04-07', amount: 100_000, kind: 'prepayment', paidTo: 'bank' },
  ]
  const withPrepay = computePool({ loan: baseLoan(), borrowers: BORROWERS, payments })
  const without = computePool({ loan: baseLoan(), borrowers: BORROWERS })

  it('drops that person’s interest share from the next period onward', () => {
    const before = without.rows[3].shares.find((s) => s.borrowerId === 'c')!
    const after = withPrepay.rows[3].shares.find((s) => s.borrowerId === 'c')!
    expect(after.interest).toBeLessThan(before.interest)
    expect(after.sharePct).toBeLessThan(before.sharePct)
  })

  it('does not increase what the others are charged in that period', () => {
    // The pool charge falls too — the others are not penalised for C paying early.
    const beforeA = without.rows[3].shares.find((s) => s.borrowerId === 'a')!
    const afterA = withPrepay.rows[3].shares.find((s) => s.borrowerId === 'a')!
    expect(afterA.interest).toBeLessThanOrEqual(beforeA.interest)
  })

  it('leaves that person carrying less interest over the life of the loan', () => {
    const cBefore = without.perBorrower.find((p) => p.borrowerId === 'c')!
    const cAfter = withPrepay.perBorrower.find((p) => p.borrowerId === 'c')!
    expect(cAfter.interestBorne).toBeLessThan(cBefore.interestBorne)
  })
})

describe('computePool — reimbursements are not loan repayments', () => {
  const toBank: Payment[] = [
    { id: 'p1', borrowerId: 'b', date: '2022-04-07', amount: 50_000, kind: 'prepayment', paidTo: 'bank' },
  ]
  const toPerson: Payment[] = [
    { id: 'p1', borrowerId: 'b', date: '2022-04-07', amount: 50_000, kind: 'prepayment', paidTo: 'a' },
  ]

  it('only counts money that reached the bank', () => {
    const bank = computePool({ loan: baseLoan(), borrowers: BORROWERS, payments: toBank })
    const person = computePool({ loan: baseLoan(), borrowers: BORROWERS, payments: toPerson })
    const plain = computePool({ loan: baseLoan(), borrowers: BORROWERS })

    expect(bank.rows[1].closingBalance).toBeLessThan(plain.rows[1].closingBalance)
    // Reimbursing another borrower settles a private debt; the loan is untouched.
    expect(person.rows[1].closingBalance).toBe(plain.rows[1].closingBalance)
  })

  it('treats a payment with no paidTo as having reached the bank', () => {
    const legacy: Payment[] = [
      { id: 'p1', borrowerId: 'b', date: '2022-04-07', amount: 50_000, kind: 'prepayment' },
    ]
    const r = computePool({ loan: baseLoan(), borrowers: BORROWERS, payments: legacy })
    const plain = computePool({ loan: baseLoan(), borrowers: BORROWERS })
    expect(r.rows[1].closingBalance).toBeLessThan(plain.rows[1].closingBalance)
  })

  it('ignores missed payments', () => {
    const missed: Payment[] = [
      { id: 'p1', borrowerId: 'b', date: '2022-04-07', amount: 50_000, kind: 'missed', paidTo: 'bank' },
    ]
    const r = computePool({ loan: baseLoan(), borrowers: BORROWERS, payments: missed })
    const plain = computePool({ loan: baseLoan(), borrowers: BORROWERS })
    expect(r.rows[1].closingBalance).toBe(plain.rows[1].closingBalance)
  })
})

describe('30U/360 day count', () => {
  it('counts a whole billing month as 30 days', () => {
    expect(days30U360('2022-03-10', '2022-04-10')).toBe(30)
    expect(days30U360('2022-03-07', '2022-04-07')).toBe(30)
  })

  it('splits a month at a mid-period date', () => {
    // The stretch a bank charges at the old rate when the reset lands on the 1st
    // and the installment falls on the 10th.
    expect(days30U360('2022-06-10', '2022-07-01')).toBe(21)
    expect(days30U360('2022-07-01', '2022-07-10')).toBe(9)
  })

  it('counts a year as 360 days', () => {
    expect(days30U360('2022-03-10', '2023-03-10')).toBe(360)
  })
})

describe('periodCuts', () => {
  const timeline = [
    { id: 'r0', effectiveDate: '2022-03-07', annualRatePct: 12 },
    { id: 'r1', effectiveDate: '2022-06-01', annualRatePct: 18 },
  ]

  it('returns rate changes and payments that land inside the period, in order', () => {
    expect(periodCuts(timeline, ['2022-05-20'], '2022-05-07', '2022-06-07')).toEqual([
      '2022-05-20',
      '2022-06-01',
    ])
  })

  it('excludes the period boundaries themselves', () => {
    // Payments dated on the boundaries belong to the neighbouring periods, not
    // to a cut inside this one. The rate change on the 1st genuinely is inside.
    const cuts = periodCuts(timeline, ['2022-05-07', '2022-06-07'], '2022-05-07', '2022-06-07')
    expect(cuts).toEqual(['2022-06-01'])
    expect(cuts).not.toContain('2022-05-07')
    expect(cuts).not.toContain('2022-06-07')
  })

  it('returns nothing when the period is quiet', () => {
    expect(periodCuts(timeline, [], '2022-07-07', '2022-08-07')).toEqual([])
  })
})

describe('computePool — rate resets', () => {
  const loan = baseLoan({
    rateTimeline: [
      { id: 'r0', effectiveDate: '2022-03-07', annualRatePct: 12 },
      { id: 'r1', effectiveDate: '2022-06-01', annualRatePct: 18 },
    ],
  })
  const r = computePool({ loan, borrowers: BORROWERS })
  const changed = r.rows.find((row) => row.rateChanged && row.index > 1)!

  it('reports the rate in force at the due date', () => {
    expect(changed.dueDate).toBe('2022-06-07')
    expect(changed.annualRatePct).toBe(18)
  })

  it('charges each stretch of the period on its own rate, not one rate for the month', () => {
    // 2022-05-07 → 2022-06-07 with the reset on 2022-06-01:
    // 24 days at 12%, then 6 days at 18%, on a 30/360 basis.
    const open = changed.openingBalance
    const before = Math.round(((open * 0.12) / 12) * (24 / 30))
    const after = Math.round(((open * 0.18) / 12) * (6 / 30))
    expect(changed.interest).toBe(before + after)
  })

  it('does not overcharge by applying the end-of-period rate to the whole month', () => {
    // This is the bug the segment walk exists to prevent.
    expect(changed.interest).toBeLessThan(changed.openingBalance * 0.015)
  })

  it('still divides the charge on the same share basis', () => {
    const sum = changed.shares.reduce((a, s) => a + s.interest, 0)
    expect(sum).toBeCloseTo(changed.interest, 2)
  })
})

describe('computePool — a payment mid-period stops accruing from that date', () => {
  const payments: Payment[] = [
    { id: 'p1', borrowerId: 'a', date: '2022-04-20', amount: 200_000, kind: 'prepayment', paidTo: 'bank' },
  ]
  const withLump = computePool({ loan: baseLoan(), borrowers: BORROWERS, payments })
  const plain = computePool({ loan: baseLoan(), borrowers: BORROWERS })
  // The lump lands inside period 2 (2022-04-07 → 2022-05-07).
  const row = withLump.rows[1]

  it('credits the payment as principal in the period it was made', () => {
    expect(row.principal).toBeGreaterThan(200_000)
    expect(row.payment).toBeGreaterThan(200_000)
  })

  it('charges the reduced balance for the rest of the period', () => {
    // 13 days on the old balance, 17 on the reduced one — strictly less than a
    // full month on the old balance, and strictly more than a full month on the
    // new one.
    const full = plain.rows[1].interest
    expect(row.interest).toBeLessThan(full)
    expect(row.interest).toBeGreaterThan(((row.closingBalance * 0.12) / 12) * 0.9)
  })

  it('leaves the payer carrying less of the pool from then on', () => {
    const a = withLump.rows[2].shares.find((s) => s.borrowerId === 'a')!
    const aPlain = plain.rows[2].shares.find((s) => s.borrowerId === 'a')!
    expect(a.sharePct).toBeLessThan(aPlain.sharePct)
  })

  it('still closes the loan and reconciles', () => {
    expect(withLump.rows[withLump.rows.length - 1].closingBalance).toBe(0)
    expect(withLump.reconciliation.ok).toBe(true)
  })
})

describe('computePool — worksheet', () => {
  it('shows the arithmetic behind every period', () => {
    const r = computePool({ loan: withGrace(), borrowers: BORROWERS })
    expect(r.traces).toHaveLength(r.rows.length)
    const t = r.traces[0]
    const text = t.steps.join(' ')
    // The pool charge, the split that produced it, and each person's outcome.
    expect(text).toContain('1200000.00')
    expect(text).toContain('12000.00')
    expect(text).toContain('A 50.00%')
    expect(text).toContain('5000.00 capitalized')
    expect(t.formula).toContain('capitalized')
  })
})

describe('computePool — degenerate input', () => {
  it('reports rather than throwing when there is nothing to compute', () => {
    const r = computePool({ loan: baseLoan({ principal: 0 }), borrowers: BORROWERS })
    expect(r.rows).toEqual([])
    expect(r.warnings.join(' ')).toContain('Nothing to compute')
  })

  it('reports rather than throwing when there are no borrowers', () => {
    const r = computePool({ loan: baseLoan(), borrowers: [] })
    expect(r.rows).toEqual([])
    expect(r.reconciliation.ok).toBe(false)
  })
})

describe('poolTotalsAsOf', () => {
  const pool = computePool({ loan: baseLoan(), borrowers: BORROWERS })

  it('reports the opening split when nothing is due yet', () => {
    const before = poolTotalsAsOf(pool, '2022-03-01')
    expect(before.map((t) => t.interestToDate)).toEqual([0, 0, 0])
    // They still owe exactly what they started with.
    expect(before.map((t) => t.outstanding)).toEqual([600_000, 360_000, 240_000])
  })

  it('sums each person only up to the reference date', () => {
    const oneMonth = poolTotalsAsOf(pool, pool.rows[0].dueDate)
    // ₹12,00,000 at 12% p.a. charges ₹12,000 in month one, split 50/30/20.
    expect(oneMonth.map((t) => t.interestToDate)).toEqual([6_000, 3_600, 2_400])
    expect(oneMonth.reduce((a, t) => a + t.interestToDate, 0)).toBe(pool.rows[0].interest)
  })

  it('converges on the lifetime totals once every row is in range', () => {
    const all = poolTotalsAsOf(pool, '2099-01-01')
    all.forEach((t, i) => {
      expect(t.interestToDate).toBeCloseTo(pool.perBorrower[i].interestBorne, 2)
      expect(t.principalRepaid).toBeCloseTo(pool.perBorrower[i].principalRepaid, 2)
    })
    expect(all.reduce((a, t) => a + t.interestToDate, 0)).toBeCloseTo(pool.totalInterest, 2)
  })
})
