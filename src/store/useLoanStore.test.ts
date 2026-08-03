/**
 * Store invariants that keep the data set internally consistent.
 *
 * Every case here is a real bug that shipped: state changed in one place and
 * something depending on it was left behind — a unit switched without its
 * numbers, a person removed with references still pointing at them.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { useLoanStore } from './useLoanStore'
import { resolveBorrowerId } from '../lib/borrowers'

const s = () => useLoanStore.getState()

describe('useLoanStore', () => {
  beforeEach(() => {
    localStorage.clear()
    s().resetToSeed()
  })

  describe('allocation mode', () => {
    it('converts the numbers into the new unit', () => {
      // Seed is 50/30/20 percent of ₹50L.
      s().setAllocationMode('amount')
      expect(s().borrowers.map((b) => b.allocation)).toEqual([2500000, 1500000, 1000000])
      expect(s().borrowers.reduce((a, b) => a + b.allocation, 0)).toBe(s().loan.principal)
    })
    it('round-trips back to the same percentages', () => {
      s().setAllocationMode('amount')
      s().setAllocationMode('percent')
      expect(s().borrowers.map((b) => b.allocation)).toEqual([50, 30, 20])
    })
  })

  describe('rescaleAllocations', () => {
    it('puts stale amounts back onto a principal that moved underneath them', () => {
      const imported = 2468135 // e.g. a bank schedule was imported
      s().setAllocationMode('amount')
      s().setLoanField('principal', imported)
      expect(s().borrowers.reduce((a, b) => a + b.allocation, 0)).not.toBe(imported)
      s().rescaleAllocations()
      expect(s().borrowers.reduce((a, b) => a + b.allocation, 0)).toBe(imported)
      expect(s().borrowers[0].allocation / imported).toBeCloseTo(0.5, 6)
    })
  })

  describe('removeBorrower', () => {
    it('drops payments routed to the departing person, not just theirs', () => {
      const [asha, bala, chitra] = s().borrowers
      s().addPayment({ borrowerId: asha.id, date: '2026-01-10', amount: 1000, kind: 'regular' })
      // Chitra reimbursed Bala, who fronted the installment.
      s().addPayment({
        borrowerId: chitra.id,
        date: '2026-01-11',
        amount: 500,
        kind: 'regular',
        paidTo: bala.id,
      })
      s().addSettlement({ fromBorrowerId: asha.id, toBorrowerId: bala.id, date: '2026-01-12', amount: 200 })

      s().removeBorrower(bala.id)

      // The reimbursement to Bala would otherwise sit in the ledger forever:
      // it never reaches the bank and can never settle.
      expect(s().payments.map((p) => p.borrowerId)).toEqual([asha.id])
      expect(s().settlements).toHaveLength(0)
    })
  })
})

describe('resolveBorrowerId', () => {
  const people = [{ id: 'a' }, { id: 'b' }]
  it('keeps an id that still exists', () => {
    expect(resolveBorrowerId('b', people)).toBe('b')
  })
  it('falls back to the first person when the id is gone', () => {
    expect(resolveBorrowerId('gone', people)).toBe('a')
  })
  it('returns empty when there is nobody left', () => {
    expect(resolveBorrowerId('a', [])).toBe('')
  })
})
