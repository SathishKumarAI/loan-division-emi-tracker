import { describe, it, expect } from 'vitest'
import { amortize } from '../amortize'
import { irrMonthly, npvMonthly, nominalAnnual, effectiveAnnual } from './cashflow'
import {
  annualPct,
  monthlyPct,
  perHundredPerMonth,
  costOf,
  compareQuotes,
} from './cost'

const BASE = { principal: 100000, tenureMonths: 12, startDate: '2025-01-01' }

describe('irrMonthly', () => {
  it('solves a one-period cashflow exactly', () => {
    const r = irrMonthly([
      { date: '2025-01-01', amount: 100, month: 0, label: 'in' },
      { date: '2025-02-01', amount: -110, month: 1, label: 'out' },
    ])
    expect(r).toBeCloseTo(0.1, 6)
  })

  it('nets to zero at the rate it returns', () => {
    const flows = [
      { date: '2025-01-01', amount: 50000, month: 0, label: 'in' },
      { date: '2025-07-01', amount: -30000, month: 6, label: 'out' },
      { date: '2026-01-01', amount: -30000, month: 12, label: 'out' },
    ]
    expect(npvMonthly(irrMonthly(flows)!, flows)).toBeCloseTo(0, 6)
  })

  it('reports a negative rate when the borrower repays less than they took', () => {
    const r = irrMonthly([
      { date: '2025-01-01', amount: 100, month: 0, label: 'in' },
      { date: '2025-02-01', amount: -90, month: 1, label: 'out' },
    ])
    expect(r).toBeCloseTo(-0.1, 6)
  })

  it('returns null rather than a number when nothing is repaid', () => {
    expect(
      irrMonthly([
        { date: '2025-01-01', amount: 100, month: 0, label: 'in' },
        { date: '2025-02-01', amount: 50, month: 1, label: 'in' },
      ]),
    ).toBeNull()
  })

  it('states both readings of the same monthly rate', () => {
    expect(nominalAnnual(0.02)).toBeCloseTo(0.24, 10)
    expect(effectiveAnnual(0.02)).toBeCloseTo(0.26824, 4)
  })
})

describe('costOf — reducing balance', () => {
  it('produces exactly the tracker schedule (same engine, not a second one)', () => {
    const result = costOf({ ...BASE, tenureMonths: 120, quote: annualPct(9) })
    const direct = amortize({
      principal: BASE.principal,
      startDate: BASE.startDate,
      tenureMonths: 120,
      rateTimeline: [{ id: 'quote', effectiveDate: BASE.startDate, annualRatePct: 9 }],
      resetStrategy: 'TENURE',
      maxTenureMonths: 120,
      dayCount: 'monthly',
    })
    expect(result.schedule.rows).toEqual(direct.rows)
    expect(result.totalInterest).toBe(direct.totalInterest)
  })

  it('with no fees, the true cost equals the quoted rate', () => {
    const r = costOf({ ...BASE, tenureMonths: 120, quote: annualPct(9) })
    expect(r.equivalentReducingAnnualPct!).toBeCloseTo(9, 2)
    // Effective > nominal purely from monthly compounding.
    expect(r.effectiveAnnualPct!).toBeGreaterThan(9)
    expect(r.effectiveAnnualPct!).toBeCloseTo(9.38, 2)
  })

  it('fees deducted at disbursal raise the true cost above the quote', () => {
    const plain = costOf({ ...BASE, tenureMonths: 120, quote: annualPct(9) })
    const withFee = costOf({
      ...BASE,
      tenureMonths: 120,
      quote: annualPct(9),
      fees: { processingPct: 2, gstPct: 18 },
    })
    expect(withFee.totalFees).toBe(2360) // 2% of 1,00,000 = 2000, +18% GST
    expect(withFee.netDisbursed).toBe(97640)
    expect(withFee.equivalentReducingAnnualPct!).toBeGreaterThan(
      plain.equivalentReducingAnnualPct!,
    )
    // Same installments — the fee is the whole difference in what is paid.
    expect(withFee.totalPaid - plain.totalPaid).toBeCloseTo(2360, 2)
  })
})

describe('costOf — informal quotes', () => {
  it('₹2 per ₹100 per month costs far more than its 24% headline', () => {
    const r = costOf({ ...BASE, quote: perHundredPerMonth(2) })
    expect(r.quotedAnnualPct).toBe(24)
    // Flat interest on the original principal for the full year.
    expect(r.totalInterest).toBeCloseTo(24000, 2)
    // Charged flat, the real reducing-balance equivalent is roughly double.
    expect(r.equivalentReducingAnnualPct!).toBeGreaterThan(40)
    expect(r.equivalentReducingAnnualPct!).toBeLessThan(50)
  })

  it('the same rate costs less on reducing balance than flat', () => {
    const flat = costOf({ ...BASE, quote: perHundredPerMonth(2, 'flat') })
    const reducing = costOf({ ...BASE, quote: perHundredPerMonth(2, 'reducing') })
    expect(reducing.totalInterest).toBeLessThan(flat.totalInterest)
    expect(reducing.equivalentReducingAnnualPct!).toBeCloseTo(24, 2)
  })

  it('quotes per month and per annum agree when they mean the same thing', () => {
    const a = costOf({ ...BASE, quote: monthlyPct(2) })
    const b = costOf({ ...BASE, quote: perHundredPerMonth(2) })
    expect(a.totalPaid).toBe(b.totalPaid)
  })
})

describe('compareQuotes', () => {
  it('ranks by what is actually paid, cheapest first', () => {
    const ranked = compareQuotes({ ...BASE, tenureMonths: 24 }, [
      perHundredPerMonth(2),
      annualPct(9),
      annualPct(14),
    ])
    expect(ranked.map((r) => r.quote.annualRatePct)).toEqual([9, 14, 24])
    expect(ranked[0].totalPaid).toBeLessThan(ranked[2].totalPaid)
  })
})
