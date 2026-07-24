/**
 * Tests for who-owes-whom between the borrowers.
 *
 * The scenario throughout is the real one this was built for: one person pays
 * the bank the whole installment and the others reimburse them.
 */
import { describe, it, expect } from 'vitest'
import { computePool } from './pool'
import { computeSettlement, minimalTransfers } from './settlement'
import type { MasterLoan, Borrower, Payment, Settlement } from './types'
import type { SettlementPosition as Position } from './settlement'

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
const ASOF = '2022-05-31'

const run = (payments: Payment[], settlements: Settlement[] = []) =>
  computeSettlement(pool, BORROWERS, payments, settlements, ASOF)

const pos = (r: { positions: Position[] }, id: string) =>
  r.positions.find((p) => p.borrowerId === id)!

describe('minimalTransfers', () => {
  const mk = (id: string, net: number): Position => ({
    borrowerId: id,
    fairShare: 0,
    sharePct: 0,
    paidToBank: 0,
    reimbursedOut: 0,
    reimbursedIn: 0,
    net,
  })

  it('needs at most one transfer per person beyond the first', () => {
    const t = minimalTransfers([mk('a', 200), mk('b', -150), mk('c', -50)])
    expect(t).toHaveLength(2)
    expect(t.every((x) => x.toBorrowerId === 'a')).toBe(true)
    expect(t.reduce((s, x) => s + x.amount, 0)).toBe(200)
  })

  it('returns nothing when everyone is square', () => {
    expect(minimalTransfers([mk('a', 0), mk('b', 0)])).toEqual([])
  })

  it('ignores sub-rupee rounding dust', () => {
    expect(minimalTransfers([mk('a', 0.2), mk('b', -0.2)])).toEqual([])
  })
})

describe('computeSettlement — one person fronts the installment', () => {
  // A pays the bank 60,000. Shares are 50/30/20, so A's own share is 30,000.
  const payments: Payment[] = [
    { id: 'p1', borrowerId: 'a', date: '2022-04-10', amount: 60_000, kind: 'regular', paidTo: 'bank' },
  ]
  const r = run(payments)

  // Per-period rounding leaves the weights a hair off a clean 50/30/20, so the
  // shares land within a rupee rather than exactly on it.
  it('divides what actually reached the bank, on the schedule’s weights', () => {
    expect(r.recordedToBank).toBe(60_000)
    expect(pos(r, 'a').fairShare).toBeCloseTo(30_000, -1)
    expect(pos(r, 'b').fairShare).toBeCloseTo(18_000, -1)
    expect(pos(r, 'c').fairShare).toBeCloseTo(12_000, -1)
    const total = r.positions.reduce((t, p) => t + p.fairShare, 0)
    expect(total).toBeCloseTo(60_000, 2)
  })

  it('leaves the payer ahead and the others behind by exactly their shares', () => {
    expect(pos(r, 'a').net).toBeCloseTo(30_000, -1)
    expect(pos(r, 'b').net).toBeCloseTo(-18_000, -1)
    expect(pos(r, 'c').net).toBeCloseTo(-12_000, -1)
  })

  it('settles with one transfer per debtor, all to the payer', () => {
    expect(r.transfers).toHaveLength(2)
    expect(r.transfers.every((t) => t.toBorrowerId === 'a')).toBe(true)
    expect(r.transfers.map((t) => t.fromBorrowerId)).toEqual(['b', 'c'])
    expect(r.outstandingBetweenPeople).toBeCloseTo(30_000, -1)
    expect(r.balanced).toBe(false)
  })
})

describe('computeSettlement — reimbursements square people up', () => {
  const payments: Payment[] = [
    { id: 'p1', borrowerId: 'a', date: '2022-04-10', amount: 60_000, kind: 'regular', paidTo: 'bank' },
  ]

  it('clears a person once they have reimbursed their share', () => {
    const owedByC = run(payments).transfers.find((t) => t.fromBorrowerId === 'c')!
    const r = run(payments, [
      { id: 's1', fromBorrowerId: 'c', toBorrowerId: 'a', date: '2022-04-12', amount: owedByC.amount },
    ])
    expect(Math.abs(pos(r, 'c').net)).toBeLessThanOrEqual(1)
    expect(pos(r, 'a').net).toBeCloseTo(18_000, -1)
    expect(r.transfers.map((t) => t.fromBorrowerId)).toEqual(['b'])
  })

  it('reports everyone square once all reimbursements are in', () => {
    // Settle using the amounts the report itself asks for — which is what the
    // "Mark as paid" button records.
    const owed = run(payments).transfers
    const r = run(
      payments,
      owed.map((t, i) => ({
        id: `s${i}`,
        fromBorrowerId: t.fromBorrowerId,
        toBorrowerId: t.toBorrowerId,
        date: '2022-04-12',
        amount: t.amount,
      })),
    )
    expect(r.balanced).toBe(true)
    expect(r.transfers).toEqual([])
    expect(r.positions.every((p) => Math.abs(p.net) <= 1)).toBe(true)
  })

  it('leaves no sub-rupee dust demanding a transfer', () => {
    const owed = run(payments).transfers
    const r = run(
      payments,
      owed.map((t, i) => ({
        id: `s${i}`,
        fromBorrowerId: t.fromBorrowerId,
        toBorrowerId: t.toBorrowerId,
        date: '2022-04-12',
        amount: t.amount,
      })),
    )
    expect(r.outstandingBetweenPeople).toBe(0)
  })
})

describe('computeSettlement — the invariant', () => {
  it('always nets to zero: every rupee ahead is a rupee behind', () => {
    const cases: [Payment[], Settlement[]][] = [
      [[], []],
      [
        [{ id: 'p1', borrowerId: 'a', date: '2022-04-10', amount: 60_000, kind: 'regular', paidTo: 'bank' }],
        [],
      ],
      [
        [
          { id: 'p1', borrowerId: 'a', date: '2022-04-10', amount: 60_000, kind: 'regular', paidTo: 'bank' },
          { id: 'p2', borrowerId: 'b', date: '2022-05-10', amount: 25_000, kind: 'regular', paidTo: 'bank' },
        ],
        [{ id: 's1', fromBorrowerId: 'c', toBorrowerId: 'a', date: '2022-04-12', amount: 7_000 }],
      ],
    ]
    for (const [p, s] of cases) {
      const r = run(p, s)
      expect(r.netSum).toBe(0)
      expect(r.positions.reduce((a, x) => a + x.net, 0)).toBeCloseTo(0, 2)
    }
  })

  it('does not turn everyone into a debtor when records are incomplete', () => {
    // The schedule required far more than has been recorded. That is missing
    // data, not a debt between people — the earlier model got this wrong and
    // reported every person as behind with nobody to pay.
    const r = run([
      { id: 'p1', borrowerId: 'a', date: '2022-04-10', amount: 1_000, kind: 'regular', paidTo: 'bank' },
    ])
    expect(r.scheduledToDate).toBeGreaterThan(r.recordedToBank)
    expect(r.positions.filter((p) => p.net < 0).length).toBeLessThan(BORROWERS.length)
    expect(r.positions.some((p) => p.net > 0)).toBe(true)
    expect(r.netSum).toBe(0)
  })

  it('never claims everyone is square while someone is out of pocket', () => {
    const r = run([
      { id: 'p1', borrowerId: 'a', date: '2022-04-10', amount: 60_000, kind: 'regular', paidTo: 'bank' },
    ])
    expect(r.balanced).toBe(false)
    expect(r.transfers.length).toBeGreaterThan(0)
  })
})

describe('computeSettlement — what counts', () => {
  const base: Payment = {
    id: 'p1', borrowerId: 'a', date: '2022-04-10', amount: 60_000, kind: 'regular', paidTo: 'bank',
  }

  it('ignores money that never left — a missed payment', () => {
    const r = run([{ ...base, kind: 'missed' }])
    expect(r.recordedToBank).toBe(0)
  })

  it('does not count a reimbursement as reaching the bank', () => {
    const r = run([{ ...base, paidTo: 'b' }])
    expect(r.recordedToBank).toBe(0)
  })

  it('ignores anything dated after the reference date', () => {
    const r = run([{ ...base, date: '2030-01-01' }])
    expect(r.recordedToBank).toBe(0)
  })

  it('counts a scheduled installment towards who paid, even though it does not move the balance', () => {
    // `regular` payments are already in the schedule so they must not reduce the
    // loan again — but they absolutely count for who fronted the money.
    const r = run([base])
    expect(r.recordedToBank).toBe(60_000)
    expect(pos(r, 'a').paidToBank).toBe(60_000)
  })

  it('warns when almost nothing is recorded, so the positions are not read as gospel', () => {
    expect(run([]).warnings.join(' ')).toMatch(/No payments to the bank have been recorded/)
    expect(run([{ ...base, amount: 100 }]).warnings.join(' ')).toMatch(/of the scheduled/)
  })
})
