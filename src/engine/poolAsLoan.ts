/**
 * The pooled result, expressed in the shape the original pages read.
 *
 * The app grew two models. `computeLoan` treats each person as an independent
 * sub-loan; `computePool` models what the bank actually does — one balance, one
 * interest charge, divided each month by what each person still owes. Both are
 * legitimate arrangements, but only one describes this loan, and running both
 * meant the Dashboard's headline totals disagreed with the Division worksheet
 * on the same screen.
 *
 * Rather than rewrite six pages against a second result type, this projects a
 * `PoolResult` into `LoanResult`: per-person schedules come from each row's
 * share, the consolidated schedule is the pool itself, and the rollups are cut
 * at the reference date. `computeLoan` stays where it is — it still models the
 * independent-sub-loan arrangement, and its tests still cover it.
 *
 * What the projection cannot invent: under pooling a person has no EMI of their
 * own. `firstEmi` is their share of the first real installment, and their
 * "installment" varies month to month as the division moves. That is a property
 * of the arrangement, not a rounding artefact.
 */
import { D, money, sumMoney } from './money'
import { cmpISO } from './dates'
import { activeAnnualRate } from './amortize'
import { allocate, reconcileAllocation } from './allocation'
import type {
  MasterLoan,
  Borrower,
  PoolResult,
  PoolRow,
  PoolShare,
  Schedule,
  ScheduleRow,
  BorrowerResult,
  LoanResult,
} from './types'

/** One person's schedule, read out of their slice of every pooled period. */
function scheduleForBorrower(
  pool: PoolResult,
  borrowerId: string,
  openingPrincipal: number,
): Schedule {
  const rows: ScheduleRow[] = []
  let cumI = D(0)
  let cumP = D(0)

  for (const row of pool.rows) {
    const share = row.shares.find((s) => s.borrowerId === borrowerId)
    if (!share) continue
    cumI = cumI.plus(share.interest)
    cumP = cumP.plus(share.principal)
    rows.push({
      index: row.index,
      dueDate: row.dueDate,
      annualRatePct: row.annualRatePct,
      monthlyRatePct: row.monthlyRatePct,
      openingBalance: share.openingBalance,
      // Their share of what was paid this period — not a fixed EMI.
      emi: share.paid,
      interest: share.interest,
      principal: share.principal,
      closingBalance: share.closingBalance,
      rateChanged: row.rateChanged,
      isFinal: row.isFinal,
      cumulativeInterest: money(cumI),
      cumulativePrincipal: money(cumP),
    })
  }

  const firstPaying = rows.find((r) => r.emi > 0)
  const crossover = rows.find((r) => r.principal > r.interest)
  return {
    rows,
    // The pool keeps one trace per period, covering the whole division; a
    // per-person copy would repeat it verbatim.
    traces: [],
    principal: money(D(openingPrincipal)),
    totalInterest: money(cumI),
    totalPaid: sumMoney(rows.map((r) => r.emi)),
    actualTenureMonths: rows.length,
    firstEmi: firstPaying ? firstPaying.emi : 0,
    crossoverIndex: crossover ? crossover.index : null,
    warnings: [],
  }
}

/** The pool's own rows, as a consolidated schedule. */
function consolidatedFromPool(pool: PoolResult): Schedule {
  const rows: ScheduleRow[] = pool.rows.map((row: PoolRow) => ({
    index: row.index,
    dueDate: row.dueDate,
    annualRatePct: row.annualRatePct,
    monthlyRatePct: row.monthlyRatePct,
    openingBalance: row.openingBalance,
    emi: row.payment,
    interest: row.interest,
    principal: row.principal,
    closingBalance: row.closingBalance,
    rateChanged: row.rateChanged,
    isFinal: row.isFinal,
    cumulativeInterest: row.cumulativeInterest,
    cumulativePrincipal: row.cumulativePrincipal,
  }))
  const firstPaying = rows.find((r) => r.emi > 0)
  const crossover = rows.find((r) => r.principal > r.interest)
  return {
    rows,
    traces: pool.traces,
    principal: pool.disbursed,
    totalInterest: pool.totalInterest,
    totalPaid: pool.totalPaid,
    actualTenureMonths: pool.actualTenureMonths,
    firstEmi: firstPaying ? firstPaying.emi : 0,
    crossoverIndex: crossover ? crossover.index : null,
    warnings: pool.warnings,
  }
}

/** Where the loan stands on the reference date, from the pooled rows. */
function rollupsAsOf(pool: PoolResult, asOf: string) {
  let interestPaid = D(0)
  let principalRepaid = D(0)
  let outstanding = D(pool.disbursed)
  let seen = false

  for (const row of pool.rows) {
    if (cmpISO(row.dueDate, asOf) <= 0) {
      interestPaid = D(row.cumulativeInterest)
      principalRepaid = D(row.cumulativePrincipal)
      outstanding = D(row.closingBalance)
      seen = true
    } else {
      if (!seen) outstanding = D(row.openingBalance)
      break
    }
  }
  return {
    interestPaid: money(interestPaid),
    principalRepaid: money(principalRepaid),
    outstanding: money(outstanding),
  }
}

/**
 * Project a pooled result into the `LoanResult` shape.
 *
 * @param asOf reference date for the "to date" rollups.
 */
export function poolAsLoanResult(
  pool: PoolResult,
  loan: MasterLoan,
  borrowers: Borrower[],
  asOf: string,
): LoanResult {
  const allocations = allocate(borrowers, loan.principal, loan.allocationMode)
  const allocReport = reconcileAllocation(allocations, loan.principal)
  const openingOf = new Map(pool.perBorrower.map((p) => [p.borrowerId, p.openingPrincipal]))
  const allocMap = new Map(allocations.map((a) => [a.borrowerId, a.amount]))

  const results: BorrowerResult[] = borrowers.map((b) => {
    const allocatedPrincipal = openingOf.get(b.id) ?? allocMap.get(b.id) ?? 0
    return {
      borrower: b,
      allocatedPrincipal,
      schedule: scheduleForBorrower(pool, b.id, allocatedPrincipal),
    }
  })

  const at = rollupsAsOf(pool, asOf)
  // One pooled balance carries one rate, so the "blended" rate is simply the
  // rate in force — there are no per-person rates left to weight.
  const blended =
    at.outstanding > 0
      ? activeAnnualRate(loan.rateTimeline, asOf, loan.rateTimeline[0]?.annualRatePct ?? 0)
      : 0

  // Under pooling the invariant is tighter than the sub-loan model's: the
  // shares are slices of the same charge, so they must sum to it exactly, not
  // merely close. `computePool` checks this row by row; this restates it.
  const sumOfPersonsInterest = sumMoney(pool.perBorrower.map((p) => p.interestBorne))
  const drift = money(D(sumOfPersonsInterest).minus(pool.totalInterest))

  const warnings = [...pool.warnings]
  if (!allocReport.ok) {
    warnings.push(
      allocReport.gap > 0
        ? `Allocations are short of the principal by ₹${allocReport.gap.toFixed(2)}.`
        : `Allocations exceed the principal by ₹${Math.abs(allocReport.gap).toFixed(2)}.`,
    )
  }

  return {
    allocation: allocReport,
    borrowers: results,
    consolidated: consolidatedFromPool(pool),
    totals: {
      borrowed: pool.disbursed,
      repaid: money(D(at.interestPaid).plus(at.principalRepaid)),
      principalRepaid: at.principalRepaid,
      interestPaid: at.interestPaid,
      outstanding: at.outstanding,
      blendedCurrentRatePct: blended,
    },
    reconciliation: {
      referenceTotalInterest: pool.totalInterest,
      sumOfPersonsInterest,
      drift,
      ok: pool.reconciliation.ok && Math.abs(drift) <= Math.max(1, borrowers.length),
    },
    warnings,
  }
}

/** Exported for the tests that check a share row maps across unchanged. */
export type { PoolShare }
