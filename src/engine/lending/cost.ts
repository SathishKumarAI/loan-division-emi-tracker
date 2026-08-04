/**
 * True cost of a quoted loan.
 *
 * Quotes arrive in whatever shape the lender prefers — "12% p.a.", "1% a
 * month", "₹2 per ₹100 per month". This module normalises all of them into the
 * two structures the engine already knows how to schedule (reducing balance and
 * flat), builds the resulting cashflow including upfront fees, and reports what
 * the borrower actually pays.
 *
 * It computes no interest of its own: the reducing path calls `amortize()` and
 * the flat path calls `amortizeFlat()`, the same functions the tracker uses. If
 * Compare and the tracker ever disagree by a rupee on the same inputs, that is
 * a bug, not a modelling choice.
 */
import { D, round2, money } from '../money'
import { amortize } from '../amortize'
import { amortizeFlat } from '../flat'
import type { Schedule } from '../types'
import { irrMonthly, nominalAnnual, effectiveAnnual, type CashflowEvent } from './cashflow'

/** How the quoted rate is charged: on the falling balance, or on the original principal. */
export type QuoteBasis = 'reducing' | 'flat'

export interface Quote {
  basis: QuoteBasis
  /** Nominal annual rate as the lender would state it, e.g. 24 for ₹2/₹100/month. */
  annualRatePct: number
  /** How it was quoted, for the worksheet ("₹2 per ₹100 per month"). */
  label: string
}

/** Charges taken at disbursal, so the borrower never receives the full principal. */
export interface Fees {
  /** Processing fee as a % of principal. */
  processingPct?: number
  /** Processing fee as a flat rupee amount. */
  processingFlat?: number
  /** GST charged on the fee itself (18% is standard; leave unset if unconfirmed). */
  gstPct?: number
}

/** "12% per annum" — the bank headline form. */
export const annualPct = (pct: number, basis: QuoteBasis = 'reducing'): Quote => ({
  basis,
  annualRatePct: pct,
  label: `${pct}% p.a. (${basis === 'reducing' ? 'reducing balance' : 'flat'})`,
})

/** "1% a month" — quoted per month, charged twelve times a year. */
export const monthlyPct = (pct: number, basis: QuoteBasis = 'flat'): Quote => ({
  basis,
  annualRatePct: pct * 12,
  label: `${pct}% per month (${basis === 'reducing' ? 'reducing balance' : 'flat'})`,
})

/**
 * "₹2 per ₹100 per month" — the usual informal quote. ₹2 on ₹100 is 2% a
 * month, and unless the lender says otherwise it is charged on the original
 * amount for the whole term, i.e. flat.
 */
export const perHundredPerMonth = (rupees: number, basis: QuoteBasis = 'flat'): Quote => ({
  basis,
  annualRatePct: rupees * 12,
  label: `₹${rupees} per ₹100 per month (${basis === 'reducing' ? 'reducing balance' : 'flat'})`,
})

export interface CostInput {
  principal: number
  tenureMonths: number
  /** Disbursal date — cashflow t0. */
  startDate: string
  quote: Quote
  fees?: Fees
}

export interface CostResult {
  quote: Quote
  schedule: Schedule
  /** First installment; equal to every installment except the residual last one. */
  emi: number
  totalInterest: number
  /** Processing fee plus GST on it, all taken at disbursal. */
  totalFees: number
  /** Everything the borrower parts with: installments + fees. */
  totalPaid: number
  /** Principal minus fees deducted upfront — what actually reaches the borrower. */
  netDisbursed: number
  cashflows: CashflowEvent[]
  /** The headline the lender states. Never present this as the cost. */
  quotedAnnualPct: number
  /** Annual effective cost of the real cashflow (XIRR), or null if unsolvable. */
  effectiveAnnualPct: number | null
  /** The same cost stated as a bank-style reducing-balance rate, for comparison. */
  equivalentReducingAnnualPct: number | null
}

/** Fees taken at disbursal, in rupees. */
const upfrontFees = (principal: number, fees: Fees | undefined): number => {
  if (!fees) return 0
  const base = D(principal)
    .times(fees.processingPct ?? 0)
    .div(100)
    .plus(fees.processingFlat ?? 0)
  return money(round2(base).times(D(1).plus(D(fees.gstPct ?? 0).div(100))))
}

/** Schedule the quote using the existing engine — never a second implementation. */
const scheduleFor = (input: CostInput): Schedule => {
  const { principal, tenureMonths, startDate, quote } = input
  const rateTimeline = [
    { id: 'quote', effectiveDate: startDate, annualRatePct: quote.annualRatePct },
  ]
  if (quote.basis === 'flat') {
    return amortizeFlat({ principal, startDate, tenureMonths, rateTimeline })
  }
  return amortize({
    principal,
    startDate,
    tenureMonths,
    rateTimeline,
    resetStrategy: 'TENURE',
    maxTenureMonths: tenureMonths,
    dayCount: 'monthly',
  })
}

/** Cost a single quote end to end. */
export function costOf(input: CostInput): CostResult {
  const schedule = scheduleFor(input)
  const totalFees = upfrontFees(input.principal, input.fees)
  const netDisbursed = money(D(input.principal).minus(totalFees))

  const cashflows: CashflowEvent[] = [
    { date: input.startDate, amount: netDisbursed, month: 0, label: 'Amount received' },
    ...schedule.rows.map((r) => ({
      date: r.dueDate,
      amount: -r.emi,
      month: r.index,
      label: `Installment ${r.index}`,
    })),
  ]

  const monthly = irrMonthly(cashflows)

  return {
    quote: input.quote,
    schedule,
    emi: schedule.firstEmi,
    totalInterest: schedule.totalInterest,
    totalFees,
    totalPaid: money(D(schedule.totalPaid).plus(totalFees)),
    netDisbursed,
    cashflows,
    quotedAnnualPct: input.quote.annualRatePct,
    effectiveAnnualPct: monthly === null ? null : effectiveAnnual(monthly) * 100,
    equivalentReducingAnnualPct: monthly === null ? null : nominalAnnual(monthly) * 100,
  }
}

/** Cost several quotes on identical principal/tenure/fees, cheapest first. */
export const compareQuotes = (
  base: Omit<CostInput, 'quote'>,
  quotes: Quote[],
): CostResult[] =>
  quotes
    .map((quote) => costOf({ ...base, quote }))
    .sort((a, b) => a.totalPaid - b.totalPaid)
