/**
 * Cashflow series and internal rate of return — the only honest way to compare
 * loans quoted in different shapes (flat, reducing, "₹2 per ₹100 per month").
 *
 * A nominal annual rate is not a cost: the same 24% means very different money
 * depending on whether it is charged on the original principal or the falling
 * balance, and fees deducted at disbursal raise the real rate further. The IRR
 * of the actual cashflow is indifferent to all of that.
 *
 * The solver works in MONTHLY periods, not actual days. Every schedule this
 * engine produces is monthly-rested with installments one month apart, which is
 * also how Indian lenders state a rate — so a 12% p.a. reducing-balance loan
 * must come back as exactly 12%, not 12.05% from day-count drift.
 *
 * Rates are solved in plain floating point — this is a root-find on a rate, not
 * money math, so decimal.js buys nothing here. Every rupee amount reaching this
 * module was already rounded to paise by the schedule engine.
 */

/** One dated cashflow, from the BORROWER's point of view. */
export interface CashflowEvent {
  date: string
  /** Positive = money received (disbursal). Negative = money paid (EMI, fee). */
  amount: number
  /** Whole months after disbursal; 0 is the disbursal itself. */
  month: number
  label: string
}

/** Net present value of a monthly cashflow at a monthly fractional rate. */
export const npvMonthly = (monthlyRate: number, flows: CashflowEvent[]): number =>
  flows.reduce((acc, f) => acc + f.amount / Math.pow(1 + monthlyRate, f.month), 0)

/**
 * Monthly fractional rate at which the cashflow nets to zero.
 *
 * For a loan cashflow — one inflow followed by outflows — NPV rises
 * monotonically with the rate, so plain bisection is both sufficient and
 * incapable of landing on the wrong root. Returns `null` when no root is
 * bracketed (a cashflow that is not loan-shaped), rather than inventing a
 * number.
 */
export const irrMonthly = (flows: CashflowEvent[]): number | null => {
  if (flows.length < 2) return null
  let lo = -0.999999
  let hi = 100
  if (npvMonthly(lo, flows) > 0 || npvMonthly(hi, flows) < 0) return null
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2
    if (npvMonthly(mid, flows) < 0) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/**
 * Monthly rate → the nominal p.a. rate a bank prints for a monthly-rested
 * reducing-balance loan (simply ×12). This is the figure that makes an informal
 * quote comparable to a bank's headline rate.
 */
export const nominalAnnual = (monthlyRate: number): number => monthlyRate * 12

/**
 * Monthly rate → annual EFFECTIVE rate, which counts the compounding the
 * headline rate hides: (1 + m)^12 − 1.
 */
export const effectiveAnnual = (monthlyRate: number): number =>
  Math.pow(1 + monthlyRate, 12) - 1
