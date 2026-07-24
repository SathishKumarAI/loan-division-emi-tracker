/**
 * Tests for the counterfactual / cost-driver engine.
 *
 * Figures are synthetic, mirroring pool.test.ts: ₹12,00,000 split 50/30/20.
 * These tests pin the *structure* of the attribution — additivity, sign, and
 * isolation of each cause — rather than exact rupee values, which are whatever
 * `computePool` produces.
 */
import { describe, it, expect } from 'vitest'
import { computeCounterfactual, computeRateShocks } from './counterfactual'
import { computePool } from './pool'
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

/** One year of moratorium at ₹2,000/month, then EMI the engine solves for. */
const withGrace = (over: Partial<MasterLoan> = {}): MasterLoan =>
  baseLoan({
    phases: [
      { id: 'p0', kind: 'grace', startDate: '2022-03-07', fixedPayment: 2000, capitalizeShortfall: true },
      { id: 'p1', kind: 'emi', startDate: '2023-03-07', fixedPayment: null, capitalizeShortfall: false },
    ],
    ...over,
  })

/** A moratorium loan whose rate also climbs 12 → 14 → 16 over its life. */
const risingRate = (over: Partial<MasterLoan> = {}): MasterLoan =>
  withGrace({
    rateTimeline: [
      { id: 'r0', effectiveDate: '2022-03-07', annualRatePct: 12 },
      { id: 'r1', effectiveDate: '2023-09-07', annualRatePct: 14 },
      { id: 'r2', effectiveDate: '2024-09-07', annualRatePct: 16 },
    ],
    ...over,
  })

const near = (a: number, b: number, tol = 1) => Math.abs(a - b) <= tol

describe('computeCounterfactual', () => {
  it('drivers sum back to the total excess', () => {
    const cf = computeCounterfactual({ loan: risingRate(), borrowers: BORROWERS })
    const sum = cf.drivers.reduce((a, d) => a + d.interest, 0)
    expect(near(sum, cf.excessInterest, 1)).toBe(true)
  })

  it('actual interest exceeds the plain-loan baseline', () => {
    const cf = computeCounterfactual({ loan: risingRate(), borrowers: BORROWERS })
    expect(cf.scenarios.actual.totalInterest).toBeGreaterThan(cf.scenarios.baseline.totalInterest)
    expect(cf.excessInterest).toBeGreaterThan(0)
  })

  it('attributes the excess entirely to the moratorium when the rate never moves', () => {
    const cf = computeCounterfactual({ loan: withGrace(), borrowers: BORROWERS })
    expect(cf.excessInterest).toBeGreaterThan(0)
    expect(near(cf.drivers.find((d) => d.key === 'rateRises')!.interest, 0, 1)).toBe(true)
    expect(cf.drivers.find((d) => d.key === 'moratorium')!.sharePct).toBeCloseTo(100, 0)
  })

  it('attributes the excess entirely to rate rises when there is no moratorium', () => {
    const noGrace = baseLoan({
      rateTimeline: [
        { id: 'r0', effectiveDate: '2022-03-07', annualRatePct: 12 },
        { id: 'r1', effectiveDate: '2023-09-07', annualRatePct: 16 },
      ],
    })
    const cf = computeCounterfactual({ loan: noGrace, borrowers: BORROWERS })
    expect(cf.excessInterest).toBeGreaterThan(0)
    expect(near(cf.drivers.find((d) => d.key === 'moratorium')!.interest, 0, 1)).toBe(true)
  })

  it('has zero excess and zero drivers for a plain fixed-rate loan', () => {
    const cf = computeCounterfactual({ loan: baseLoan(), borrowers: BORROWERS })
    expect(near(cf.excessInterest, 0, 1)).toBe(true)
    cf.drivers.forEach((d) => {
      expect(near(d.interest, 0, 1)).toBe(true)
      expect(d.sharePct).toBe(0)
    })
  })

  it('the baseline scenario reproduces a plain-loan pool run exactly', () => {
    const cf = computeCounterfactual({ loan: risingRate(), borrowers: BORROWERS })
    const plain = computePool({ loan: baseLoan(), borrowers: BORROWERS })
    expect(cf.scenarios.baseline.totalInterest).toBe(plain.totalInterest)
  })

  it('per-borrower splits sum to the top-line split', () => {
    const cf = computeCounterfactual({ loan: risingRate(), borrowers: BORROWERS })
    const sumExcess = cf.perBorrower.reduce((a, p) => a + p.excessInterest, 0)
    const sumMor = cf.perBorrower.reduce((a, p) => a + p.moratorium, 0)
    expect(near(sumExcess, cf.excessInterest, 2)).toBe(true)
    expect(near(sumMor, cf.drivers.find((d) => d.key === 'moratorium')!.interest, 2)).toBe(true)
  })

  it('only the moratorium scenario capitalizes interest', () => {
    const cf = computeCounterfactual({ loan: risingRate(), borrowers: BORROWERS })
    expect(cf.scenarios.actual.totalCapitalized).toBeGreaterThan(0)
    expect(cf.scenarios.fixedRate.totalCapitalized).toBeGreaterThan(0)
    expect(cf.scenarios.noMoratorium.totalCapitalized).toBe(0)
    expect(cf.scenarios.baseline.totalCapitalized).toBe(0)
  })
})

describe('computeRateShocks', () => {
  it('a positive shock raises interest monotonically', () => {
    const shocks = computeRateShocks({ loan: risingRate(), borrowers: BORROWERS }, [100, 200, 300])
    expect(shocks.map((s) => s.totalInterestDelta)).toEqual(
      [...shocks.map((s) => s.totalInterestDelta)].sort((a, b) => a - b),
    )
    shocks.forEach((s) => expect(s.totalInterestDelta).toBeGreaterThan(0))
  })

  it('a zero shock leaves interest unchanged', () => {
    const [s] = computeRateShocks({ loan: risingRate(), borrowers: BORROWERS }, [0])
    expect(s.totalInterestDelta).toBe(0)
    expect(s.deltaBps).toBe(0)
  })

  it('per-borrower deltas sum to the total delta', () => {
    const [s] = computeRateShocks({ loan: risingRate(), borrowers: BORROWERS }, [200])
    const sum = s.perBorrowerInterestDelta.reduce((a, p) => a + p.delta, 0)
    expect(near(sum, s.totalInterestDelta, 2)).toBe(true)
  })

  it('labels the shock as a percentage', () => {
    const [s] = computeRateShocks({ loan: risingRate(), borrowers: BORROWERS }, [150])
    expect(s.label).toBe('+1.50%')
  })
})
