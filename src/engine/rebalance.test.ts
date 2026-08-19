import { describe, it, expect } from 'vitest'
import { balanceAllocations, controlTotal } from './rebalance'
import type { Borrower } from './types'

const people = (...rows: [number, boolean?][]): Borrower[] =>
  rows.map(([allocation, locked], i) => ({ id: `b${i}`, name: `P${i}`, allocation, locked }))

describe('controlTotal', () => {
  it('is the principal in amount mode and 100 in percent mode', () => {
    expect(controlTotal(500000, 'amount')).toBe(500000)
    expect(controlTotal(500000, 'percent')).toBe(100)
  })

  it('has none for shares, which is a pure weight mode', () => {
    expect(controlTotal(500000, 'shares')).toBeNull()
  })
})

describe('balanceAllocations', () => {
  it('leaves a locked value untouched and absorbs the residue elsewhere', () => {
    const b = people([450000, true], [100000], [100000])
    const r = balanceAllocations(b, 1000000, 'amount')
    expect(r.ok).toBe(true)
    expect(r.values[0]).toBe(450000) // the number the user typed survives
    expect(r.values[1] + r.values[2]).toBeCloseTo(550000, 2)
    expect(r.values.reduce((a, v) => a + v, 0)).toBeCloseTo(1000000, 2)
  })

  it('keeps the unlocked rows in proportion to each other', () => {
    const b = people([500000, true], [300000], [100000])
    const r = balanceAllocations(b, 1000000, 'amount')
    // 500,000 residue split 3:1 between the two unlocked rows.
    expect(r.values[1]).toBeCloseTo(375000, 2)
    expect(r.values[2]).toBeCloseTo(125000, 2)
  })

  it('splits evenly when every unlocked row is zero', () => {
    const b = people([400000, true], [0], [0])
    const r = balanceAllocations(b, 1000000, 'amount')
    expect(r.values[1]).toBeCloseTo(300000, 2)
    expect(r.values[2]).toBeCloseTo(300000, 2)
  })

  it('sums exactly on a residue that does not divide evenly', () => {
    const b = people([0], [0], [0])
    const r = balanceAllocations(b, 100, 'amount')
    expect(r.values.reduce((a, v) => a + v, 0)).toBe(100)
    // Largest remainder hands the odd paise to one row, it is not dropped.
    expect(r.values).toEqual([33.34, 33.33, 33.33])
  })

  it('posts whole rupees when the loan does, so shares match the statement', () => {
    const b = people([900000, true], [0], [0], [0])
    const r = balanceAllocations(b, 2500000, 'amount', 'rupee')
    expect(r.values.every((v) => Number.isInteger(v))).toBe(true)
    expect(r.values.reduce((a, v) => a + v, 0)).toBe(2500000)
    // 1,600,000 over three rows does not divide: largest remainder hands the
    // spare rupee to one of them rather than leaving the total a rupee short.
    expect(r.values.slice(1)).toEqual([533334, 533333, 533333])
  })

  it('keeps paise for percentages even on a rupee-posting loan', () => {
    const b = people([33, true], [0], [0])
    const r = balanceAllocations(b, 2500000, 'percent', 'rupee')
    expect(r.values.reduce((a, v) => a + v, 0)).toBeCloseTo(100, 2)
    expect(r.values[1]).toBeCloseTo(33.5, 2)
  })

  it('behaves as a proportional rescale when nothing is locked', () => {
    const b = people([600000], [360000], [240000])
    const r = balanceAllocations(b, 2400000, 'amount')
    expect(r.values).toEqual([1200000, 720000, 480000])
  })

  it('targets 100 in percent mode', () => {
    const b = people([30, true], [10], [10])
    const r = balanceAllocations(b, 5000000, 'percent')
    expect(r.values[0]).toBe(30)
    expect(r.values.reduce((a, v) => a + v, 0)).toBeCloseTo(100, 2)
  })

  it('refuses when every row is locked, rather than moving one', () => {
    const b = people([100, true], [100, true])
    const r = balanceAllocations(b, 1000, 'amount')
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('all-locked')
    expect(r.values).toEqual([100, 100]) // nothing rewritten
  })

  it('refuses when the locked rows already exceed the principal', () => {
    const b = people([900, true], [200, true], [0])
    const r = balanceAllocations(b, 1000, 'amount')
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('locked-exceeds-total')
    expect(r.values).toEqual([900, 200, 0]) // never writes a negative share
  })

  it('refuses in shares mode, which has no control total to hit', () => {
    const b = people([3], [1])
    const r = balanceAllocations(b, 1000, 'shares')
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('no-control-total')
  })

  it('reports what it did so the UI can say it out loud', () => {
    const b = people([450000, true], [0], [0])
    const r = balanceAllocations(b, 1000000, 'amount')
    expect(r.residue).toBe(550000)
    expect(r.unlockedCount).toBe(2)
    expect(r.target).toBe(1000000)
  })
})
