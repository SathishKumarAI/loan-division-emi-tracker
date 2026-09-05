/**
 * Only money that reached the bank reduces the loan. Getting that wrong on the
 * running total either flatters the repayment or double-counts a reimbursement,
 * and the same figure now feeds the ledger table, the timeline chart and the
 * Excel export — one wrong line, three wrong screens.
 */
import { describe, it, expect } from 'vitest'
import type { Borrower, Payment, Settlement } from '../engine'
import { buildLedger, withRunningToBank } from './ledger'

const borrowers = [
  { id: 'b1', name: 'Asha', allocation: 50 },
  { id: 'b2', name: 'Bhanu', allocation: 50 },
] as Borrower[]

const payments: Payment[] = [
  { id: 'p2', borrowerId: 'b1', date: '2025-03-10', amount: 10000, kind: 'regular', paidTo: 'bank' },
  { id: 'p1', borrowerId: 'b2', date: '2025-02-10', amount: 30000, kind: 'regular', paidTo: 'bank' },
  { id: 'p3', borrowerId: 'b1', date: '2025-04-10', amount: 10000, kind: 'missed', paidTo: 'bank' },
  // Routed through Bhanu, who paid the bank — the money never hits the loan twice.
  { id: 'p4', borrowerId: 'b1', date: '2025-05-10', amount: 5000, kind: 'regular', paidTo: 'b2' },
]

const settlements: Settlement[] = [
  { id: 's1', fromBorrowerId: 'b2', toBorrowerId: 'b1', date: '2025-06-01', amount: 2000 },
]

describe('buildLedger', () => {
  it('returns payments and settlements together, oldest first', () => {
    const entries = buildLedger(borrowers, payments, settlements)
    expect(entries.map((e) => e.date)).toEqual([
      '2025-02-10',
      '2025-03-10',
      '2025-04-10',
      '2025-05-10',
      '2025-06-01',
    ])
    expect(entries[4].kind).toBe('reimbursement')
  })

  it('resolves names and marks only bank-bound, non-missed money as reaching the bank', () => {
    const byId = Object.fromEntries(
      buildLedger(borrowers, payments, settlements).map((e) => [e.id, e]),
    )
    expect(byId.p1.to).toBe('Bank')
    expect(byId.p1.reachesBank).toBe(true)
    expect(byId.p3.reachesBank).toBe(false) // missed
    expect(byId.p4.to).toBe('Bhanu')
    expect(byId.p4.reachesBank).toBe(false) // routed through a person
    expect(byId.s1.from).toBe('Bhanu')
    expect(byId.s1.reachesBank).toBe(false)
  })
})

describe('withRunningToBank', () => {
  it('adds up only what reached the bank and never goes backwards', () => {
    const running = withRunningToBank(buildLedger(borrowers, payments, settlements))
    expect(running.map((e) => e.cumulative)).toEqual([30000, 40000, 40000, 40000, 40000])
  })

  it('is zero throughout when nothing reached the bank', () => {
    const running = withRunningToBank(buildLedger(borrowers, [], settlements))
    expect(running.every((e) => e.cumulative === 0)).toBe(true)
  })
})
