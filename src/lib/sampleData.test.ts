/**
 * The notice must appear on the demo and must never appear over real data —
 * a "this is only a sample" banner sitting above someone's actual loan is
 * worse than no banner at all.
 */
import { describe, it, expect } from 'vitest'
import { isSampleLoan } from './sampleData'
import { seedLoan, seedBorrowers } from '../store/useLoanStore'
import type { Payment } from '../engine'

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v))

describe('isSampleLoan', () => {
  it('is true for the untouched seed', () => {
    expect(isSampleLoan(clone(seedLoan), clone(seedBorrowers), [])).toBe(true)
  })

  it('is false once a payment is recorded', () => {
    const p: Payment = {
      id: 'p1',
      borrowerId: 'b_asha',
      date: '2025-01-01',
      amount: 1000,
      kind: 'regular',
      paidTo: 'bank',
    }
    expect(isSampleLoan(clone(seedLoan), clone(seedBorrowers), [p])).toBe(false)
  })

  it('is false once the principal changes', () => {
    const loan = clone(seedLoan)
    loan.principal = 5000001
    expect(isSampleLoan(loan, clone(seedBorrowers), [])).toBe(false)
  })

  it('is false once a person is renamed', () => {
    const people = clone(seedBorrowers)
    people[0].name = 'Priya'
    expect(isSampleLoan(clone(seedLoan), people, [])).toBe(false)
  })

  it('is false once an allocation moves', () => {
    const people = clone(seedBorrowers)
    people[0].allocation = 55
    people[1].allocation = 25
    expect(isSampleLoan(clone(seedLoan), people, [])).toBe(false)
  })

  it('is false once a person is added or removed', () => {
    expect(isSampleLoan(clone(seedLoan), clone(seedBorrowers).slice(0, 2), [])).toBe(false)
  })

  it('is false once the rate timeline is edited', () => {
    const loan = clone(seedLoan)
    loan.rateTimeline[1].annualRatePct = 9.5
    expect(isSampleLoan(loan, clone(seedBorrowers), [])).toBe(false)
  })

  it('is false once the start date or tenure changes', () => {
    const dated = clone(seedLoan)
    dated.startDate = '2024-05-01'
    expect(isSampleLoan(dated, clone(seedBorrowers), [])).toBe(false)

    const longer = clone(seedLoan)
    longer.tenureMonths = 300
    expect(isSampleLoan(longer, clone(seedBorrowers), [])).toBe(false)
  })
})
