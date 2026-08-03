/**
 * Plain-language facts about the loan.
 *
 * Every other view answers "what are the numbers". This one answers "what
 * happened, and why does it cost this much" — for someone who does not read
 * amortization tables. The arithmetic still belongs here rather than in a page,
 * so the sentences the UI writes are auditable like everything else.
 *
 * Nothing is simulated here. Every figure is derived from results the pool,
 * counterfactual and settlement engines already produced.
 */
import { D, money, round2 } from './money'
import { cmpISO } from './dates'
import type { Counterfactual } from './counterfactual'
import type { MasterLoan, PoolResult } from './types'

/** One step in the "where the money went" bridge, in display order. */
export interface MoneyStep {
  key: 'borrowed' | 'baseInterest' | 'moratorium' | 'rateRises'
  label: string
  /**
   * Two-word version for a chart axis. The full `label` is a sentence fragment
   * and five of them collide into an unreadable smear on a narrow screen.
   */
  short: string
  /** Plain-language reason this money is owed. */
  because: string
  amount: number
  /** Share of the total repaid, percent. */
  sharePct: number
}

/** What the rate did over the life of the loan. */
export interface RateJourney {
  startPct: number
  currentPct: number
  minPct: number
  maxPct: number
  /** Number of times the rate actually moved. */
  changes: number
  /** Rate steps as (date, rate), for a stepped chart. */
  steps: { date: string; ratePct: number }[]
}

/** How far along the loan is, as at the reference date. */
export interface Progress {
  /** Money actually paid to the bank on rows due so far. */
  paidSoFar: number
  /** Interest charged so far — not the same as interest paid. */
  interestSoFar: number
  /**
   * Interest charged so far that was added to the debt instead of being paid.
   * On a moratorium loan this is most of it, which is why `paidSoFar` can be
   * far below `interestSoFar` without anything being wrong.
   */
  capitalizedSoFar: number
  outstanding: number
  installmentsDone: number
  installmentsTotal: number
  /**
   * The highest the balance has been up to now. Equals the disbursement on an
   * ordinary loan; on a capitalizing one the debt peaks well above it.
   */
  highWater: number
  /**
   * How far the balance has come down from its high-water mark, percent.
   *
   * Measured against the peak rather than the disbursement on purpose: while
   * interest is capitalizing the balance is *above* what was borrowed, and
   * "principal repaid" against the original loan goes negative — which reads as
   * a bug and tells the borrower nothing.
   */
  clearedPct: number
  /** True while the balance is still above what was originally borrowed. */
  aboveOriginal: boolean
  /** Due date of the final installment. */
  finishDate: string | null
}

export interface Explanation {
  borrowed: number
  totalRepaid: number
  totalInterest: number
  /** Rupees repaid for every rupee borrowed. */
  perRupee: number
  /** Did the balance ever exceed what was borrowed? */
  grew: boolean
  peakBalance: number
  peakDate: string
  /** How far above the original loan the balance climbed. */
  growthAboveBorrowed: number
  /** Interest that was added to the debt instead of being paid off. */
  capitalized: number
  /** Months in a grace/moratorium regime, and the token payment made. */
  graceMonths: number
  gracePayment: number
  /** The bridge from "borrowed" to "total repaid". */
  steps: MoneyStep[]
  rate: RateJourney
  progress: Progress
  /** Installment at which each payment starts repaying more principal than interest. */
  crossoverDate: string | null
  warnings: string[]
}

/**
 * Assemble the story. `cf` is optional — without it the bridge still shows
 * borrowed vs interest, just without splitting the interest by cause.
 */
export function explainLoan(
  loan: MasterLoan,
  pool: PoolResult,
  asOf: string,
  cf?: Counterfactual,
): Explanation {
  const borrowed = pool.disbursed
  const totalRepaid = money(D(borrowed).plus(pool.totalInterest))
  const grew = pool.peakBalance > borrowed + 0.01

  // The interest a plain fixed-rate loan with no moratorium would have charged;
  // whatever the real loan charges beyond that is attributable to those two.
  const baseInterest = cf ? cf.scenarios.baseline.totalInterest : pool.totalInterest
  const moratorium = cf?.drivers.find((d) => d.key === 'moratorium')?.interest ?? 0
  const rateRises = cf?.drivers.find((d) => d.key === 'rateRises')?.interest ?? 0

  const share = (n: number) =>
    totalRepaid > 0 ? round2(D(n).times(100).div(totalRepaid)).toNumber() : 0

  const steps: MoneyStep[] = [
    {
      key: 'borrowed',
      label: 'The money you borrowed',
      short: 'Borrowed',
      because: 'The amount the bank actually handed over.',
      amount: borrowed,
      sharePct: share(borrowed),
    },
    {
      key: 'baseInterest',
      label: 'Interest any loan would charge',
      short: 'Base interest',
      because:
        'The cost of borrowing this much for this long, even at the opening rate with no pause in payments.',
      amount: baseInterest,
      sharePct: share(baseInterest),
    },
  ]
  if (moratorium > 0.01) {
    steps.push({
      key: 'moratorium',
      label: 'Extra, because payments were paused',
      short: 'Paused',
      because:
        'During the pause the monthly payment did not cover the interest. The shortfall was added to the debt, and then charged interest itself.',
      amount: moratorium,
      sharePct: share(moratorium),
    })
  }
  if (rateRises > 0.01) {
    steps.push({
      key: 'rateRises',
      label: 'Extra, because the interest rate went up',
      short: 'Rate rises',
      because: 'The rate is not fixed. Every rise applies to the whole outstanding balance.',
      amount: rateRises,
      sharePct: share(rateRises),
    })
  }

  return {
    borrowed,
    totalRepaid,
    totalInterest: pool.totalInterest,
    perRupee: borrowed > 0 ? round2(D(totalRepaid).div(borrowed)).toNumber() : 0,
    grew,
    peakBalance: pool.peakBalance,
    peakDate: pool.peakBalanceDate,
    growthAboveBorrowed: money(D(pool.peakBalance).minus(borrowed)),
    capitalized: pool.totalCapitalized,
    graceMonths: pool.rows.filter((r) => r.phaseKind === 'grace').length,
    gracePayment: pool.rows.find((r) => r.phaseKind === 'grace')?.payment ?? 0,
    steps,
    rate: rateJourney(loan, pool, asOf),
    progress: progressAsOf(pool, asOf),
    crossoverDate: pool.rows.find((r) => r.principal > r.interest)?.dueDate ?? null,
    warnings: pool.warnings,
  }
}

/** The rate's path, deduplicated to the points where it actually moved. */
function rateJourney(loan: MasterLoan, pool: PoolResult, asOf: string): RateJourney {
  const steps: { date: string; ratePct: number }[] = []
  for (const row of pool.rows) {
    const last = steps[steps.length - 1]
    if (!last || last.ratePct !== row.annualRatePct) {
      steps.push({ date: row.dueDate, ratePct: row.annualRatePct })
    }
  }
  // An empty schedule still has a sanctioned rate to report.
  if (steps.length === 0 && loan.rateTimeline.length > 0) {
    steps.push({
      date: loan.rateTimeline[0].effectiveDate,
      ratePct: loan.rateTimeline[0].annualRatePct,
    })
  }
  const rates = steps.map((s) => s.ratePct)
  const current = pool.rows.filter((r) => cmpISO(r.dueDate, asOf) <= 0).at(-1)?.annualRatePct

  return {
    startPct: rates[0] ?? 0,
    currentPct: current ?? rates.at(-1) ?? 0,
    minPct: rates.length ? Math.min(...rates) : 0,
    maxPct: rates.length ? Math.max(...rates) : 0,
    changes: Math.max(0, steps.length - 1),
    steps,
  }
}

/** Where the loan stands at the reference date. */
function progressAsOf(pool: PoolResult, asOf: string): Progress {
  const done = pool.rows.filter((r) => cmpISO(r.dueDate, asOf) <= 0)
  const interest = done.reduce((a, r) => a.plus(r.interest), D(0))
  const capitalized = done.reduce((a, r) => a.plus(r.capitalized), D(0))
  const paid = done.reduce((a, r) => a.plus(r.payment), D(0))
  const outstanding = done.at(-1)?.closingBalance ?? pool.disbursed

  // The peak the debt has actually reached so far, never below what was lent.
  const highWater = done.reduce(
    (hi, r) => Math.max(hi, r.openingBalance, r.closingBalance),
    pool.disbursed,
  )
  const cleared = D(highWater).minus(outstanding)

  return {
    paidSoFar: money(paid),
    interestSoFar: money(interest),
    capitalizedSoFar: money(capitalized),
    outstanding: money(D(outstanding)),
    installmentsDone: done.length,
    installmentsTotal: pool.rows.length,
    highWater: money(D(highWater)),
    clearedPct:
      highWater > 0 ? Math.max(0, round2(cleared.times(100).div(highWater)).toNumber()) : 0,
    aboveOriginal: outstanding > pool.disbursed + 0.01,
    finishDate: pool.rows.at(-1)?.dueDate ?? null,
  }
}
