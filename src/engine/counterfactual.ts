/**
 * Counterfactuals and cost-driver attribution for a pooled loan.
 *
 * A moratorium loan on a rising rate costs more than a plain fixed-rate loan
 * for two separable reasons:
 *
 *   1. the moratorium — token payments during grace, so interest is
 *      capitalized and then earns further interest;
 *   2. the rate rises — every reset above the opening rate lifts every later
 *      charge.
 *
 * This module re-runs the pool under three what-ifs and splits the extra
 * interest between those two causes. The split is a Shapley decomposition over
 * the 2x2 of {moratorium on/off} x {rate-rise on/off}, which is the only
 * attribution that is order-independent AND adds back exactly to the total
 * excess — the property that keeps the worksheet honest.
 *
 *   A = actual        (moratorium ON,  rate-rise ON)   the real loan
 *   M = noMoratorium  (moratorium OFF, rate-rise ON)
 *   R = fixedRate     (moratorium ON,  rate-rise OFF)
 *   B = baseline      (moratorium OFF, rate-rise OFF)   a plain fixed-rate loan
 *
 *   excess          = A - B
 *   moratoriumShare = ½[(A - R) + (M - B)]
 *   rateRiseShare   = ½[(A - M) + (R - B)]
 *   moratoriumShare + rateRiseShare = A - B  (exactly)
 *
 * Everything is derived from `computePool`; this module never touches money math
 * of its own beyond adding and halving already-computed interest totals.
 */
import { D, money } from './money'
import { activeAnnualRate } from './amortize'
import { computePool, type PoolInput } from './pool'
import type { MasterLoan, RateChange, PoolResult } from './types'

export type ScenarioKey = 'actual' | 'noMoratorium' | 'fixedRate' | 'baseline'

/** One what-if run of the pool. */
export interface Scenario {
  key: ScenarioKey
  label: string
  /** Grace/moratorium phases kept (true) or stripped to plain EMI (false). */
  moratorium: boolean
  /** Full rate timeline kept (true) or flattened to the opening rate (false). */
  rateRises: boolean
  totalInterest: number
  totalCapitalized: number
  totalPaid: number
  peakBalance: number
  actualTenureMonths: number
  /** Interest borne per person under this scenario. */
  perBorrowerInterest: { borrowerId: string; interest: number }[]
}

/** One attributed cause of the interest excess. */
export interface CostDriver {
  key: 'moratorium' | 'rateRises'
  label: string
  /** Shapley-attributed rupees of extra interest. */
  interest: number
  /** Share of the total excess, percent (0 when there is no excess). */
  sharePct: number
}

export interface Counterfactual {
  scenarios: Record<ScenarioKey, Scenario>
  /** actual − baseline: interest paid above a plain fixed-rate, no-moratorium loan. */
  excessInterest: number
  /** moratorium + rateRises; sums to `excessInterest`. */
  drivers: CostDriver[]
  /** The same Shapley split, per borrower. */
  perBorrower: {
    borrowerId: string
    excessInterest: number
    moratorium: number
    rateRises: number
  }[]
  warnings: string[]
}

/** Opening annual rate — what every period would charge with no rises. */
function openingRate(loan: MasterLoan): number {
  return activeAnnualRate(loan.rateTimeline, loan.startDate, loan.rateTimeline[0]?.annualRatePct ?? 0)
}

/** Strip moratorium: no phases means a single EMI regime from disbursement. */
function stripMoratorium(loan: MasterLoan): MasterLoan {
  const { phases: _phases, ...rest } = loan
  return { ...rest }
}

/** Flatten the rate timeline to one entry at the opening rate. */
function stripRateRises(loan: MasterLoan): MasterLoan {
  const flat: RateChange = {
    id: 'cf-flat',
    effectiveDate: loan.startDate,
    annualRatePct: openingRate(loan),
    note: 'counterfactual: rate held flat',
  }
  return { ...loan, rateTimeline: [flat] }
}

const perBorrowerInterest = (r: PoolResult) =>
  r.perBorrower.map((p) => ({ borrowerId: p.borrowerId, interest: p.interestBorne }))

function scenario(
  key: ScenarioKey,
  label: string,
  moratorium: boolean,
  rateRises: boolean,
  r: PoolResult,
): Scenario {
  return {
    key,
    label,
    moratorium,
    rateRises,
    totalInterest: r.totalInterest,
    totalCapitalized: r.totalCapitalized,
    totalPaid: r.totalPaid,
    peakBalance: r.peakBalance,
    actualTenureMonths: r.actualTenureMonths,
    perBorrowerInterest: perBorrowerInterest(r),
  }
}

/**
 * Run the four scenarios and attribute the interest excess.
 *
 * Real recorded payments flow through every scenario unchanged; only the loan's
 * structure (phases, rate timeline) is varied, so the comparison isolates the
 * two structural causes rather than behaviour.
 */
export function computeCounterfactual(input: PoolInput): Counterfactual {
  const { loan, borrowers, payments } = input
  const run = (l: MasterLoan) => computePool({ loan: l, borrowers, payments })

  const A = run(loan)
  const M = run(stripMoratorium(loan))
  const R = run(stripRateRises(loan))
  const B = run(stripRateRises(stripMoratorium(loan)))

  const scenarios: Record<ScenarioKey, Scenario> = {
    actual: scenario('actual', 'As it happened', true, true, A),
    noMoratorium: scenario('noMoratorium', 'No moratorium', false, true, M),
    fixedRate: scenario('fixedRate', 'Rate held flat', true, false, R),
    baseline: scenario('baseline', 'Plain fixed-rate loan', false, false, B),
  }

  // Shapley split of the total interest excess (A − B).
  const shapley = (a: number, m: number, r: number, b: number) => ({
    excess: a - b,
    // Moratorium's marginal = removing it (actual→noMoratorium, and fixedRate→baseline).
    moratorium: ((a - m) + (r - b)) / 2,
    // Rate-rise's marginal = flattening it (actual→fixedRate, and noMoratorium→baseline).
    rateRises: ((a - r) + (m - b)) / 2,
  })

  const top = shapley(A.totalInterest, M.totalInterest, R.totalInterest, B.totalInterest)
  const excess = money(D(top.excess))
  const moratorium = money(D(top.moratorium))
  const rateRises = money(D(top.rateRises))

  const drivers: CostDriver[] = [
    {
      key: 'moratorium',
      label: 'Moratorium (capitalized interest)',
      interest: moratorium,
      sharePct: excess !== 0 ? (moratorium / excess) * 100 : 0,
    },
    {
      key: 'rateRises',
      label: 'Rate rises',
      interest: rateRises,
      sharePct: excess !== 0 ? (rateRises / excess) * 100 : 0,
    },
  ]

  const interestOf = (s: Scenario, id: string) =>
    s.perBorrowerInterest.find((p) => p.borrowerId === id)?.interest ?? 0

  const perBorrower = borrowers.map((b) => {
    const s = shapley(
      interestOf(scenarios.actual, b.id),
      interestOf(scenarios.noMoratorium, b.id),
      interestOf(scenarios.fixedRate, b.id),
      interestOf(scenarios.baseline, b.id),
    )
    return {
      borrowerId: b.id,
      excessInterest: money(D(s.excess)),
      moratorium: money(D(s.moratorium)),
      rateRises: money(D(s.rateRises)),
    }
  })

  return {
    scenarios,
    excessInterest: excess,
    drivers,
    perBorrower,
    warnings: [...new Set([...A.warnings, ...M.warnings, ...R.warnings, ...B.warnings])],
  }
}

/* ------------------------------------------------------------------------- *
 * Rate-shock stress test.
 * ------------------------------------------------------------------------- */

/** One repriced run of the pool under a uniform rate shock. */
export interface RateShock {
  /** Shift applied to every rate, basis points (100 = +1.00%). */
  deltaBps: number
  label: string
  totalInterest: number
  /** totalInterest − actual totalInterest. */
  totalInterestDelta: number
  totalPaid: number
  peakBalance: number
  actualTenureMonths: number
  /** Extra interest each person bears versus the unshocked loan. */
  perBorrowerInterestDelta: { borrowerId: string; delta: number }[]
}

/** Shift every rate in the timeline by `bps` basis points (floored at 0). */
function shockLoan(loan: MasterLoan, bps: number): MasterLoan {
  const delta = bps / 100
  const rateTimeline = loan.rateTimeline.map((r) => ({
    ...r,
    annualRatePct: Math.max(0, r.annualRatePct + delta),
  }))
  return { ...loan, rateTimeline }
}

/**
 * Reprice the whole loan at a range of rate shocks and report the interest
 * sensitivity. A whole-life uniform shift answers "how exposed is total cost to
 * the rate level" — the question a variable-rate borrower actually carries.
 */
export function computeRateShocks(
  input: PoolInput,
  bpsList: number[] = [100, 200, 300],
): RateShock[] {
  const { loan, borrowers, payments } = input
  const base = computePool({ loan, borrowers, payments })
  const baseBy = new Map(base.perBorrower.map((p) => [p.borrowerId, p.interestBorne]))

  return bpsList.map((bps) => {
    const r = computePool({ loan: shockLoan(loan, bps), borrowers, payments })
    const sign = bps >= 0 ? '+' : ''
    return {
      deltaBps: bps,
      label: `${sign}${(bps / 100).toFixed(2)}%`,
      totalInterest: r.totalInterest,
      totalInterestDelta: money(D(r.totalInterest).minus(base.totalInterest)),
      totalPaid: r.totalPaid,
      peakBalance: r.peakBalance,
      actualTenureMonths: r.actualTenureMonths,
      perBorrowerInterestDelta: r.perBorrower.map((p) => ({
        borrowerId: p.borrowerId,
        delta: money(D(p.interestBorne).minus(baseBy.get(p.borrowerId) ?? 0)),
      })),
    }
  })
}
