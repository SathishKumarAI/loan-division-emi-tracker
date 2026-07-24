/**
 * Early-closure economics — what it costs to close the loan on a given date,
 * and what closing early saves.
 *
 * Two questions people actually ask of a running loan:
 *   1. "If we pay it off today, how much do we hand the bank?"
 *   2. "What do we save by doing that instead of running to term?"
 *
 * Both are answered purely from a computed `PoolResult`, so the numbers are the
 * same ones the schedule shows — no parallel calculation to drift out of sync.
 *
 * Charges: the RBI bars pre-payment / foreclosure charges on floating-rate
 * loans advanced to individuals (and on all floating-rate term loans to
 * individual borrowers for non-business purposes). This engine therefore
 * defaults the charge to zero and treats any charge as an explicit override,
 * with a note, rather than silently applying one.
 */
import { D, money } from './money'
import { cmpISO } from './dates'
import type { PoolResult, PoolRow } from './types'

export interface ClosureInput {
  /** ISO date the loan would be closed (settled in full). */
  date: string
  /**
   * Foreclosure / prepayment charge as a percent of the outstanding.
   * Defaults to 0 — see the RBI note above. Set only if the lender actually
   * levies one (e.g. a fixed-rate or business loan).
   */
  chargePct?: number
  /** Flat charge in rupees, added on top of any percentage charge. */
  chargeFlat?: number
}

/** One person's position if the loan is closed on the chosen date. */
export interface ClosureShare {
  borrowerId: string
  /** Their outstanding balance to clear at closure. */
  payoff: number
  /** Interest they have borne up to the closure date. */
  interestBorneToDate: number
  /** Interest they would have borne over the remaining term if held. */
  interestRemainingIfHeld: number
  /** Interest they avoid by closing now. */
  interestSaved: number
  /** Their share of any foreclosure charge. */
  charge: number
  /** Total they must put in to walk away: payoff + their charge. */
  totalToSettle: number
}

export interface ClosureAnalysis {
  date: string
  /** True when the chosen date is on or after a scheduled installment. */
  anchoredToInstallment: boolean
  /** The installment index the closure falls on or just after. */
  atInstallment: number | null

  /** Pooled outstanding to clear. */
  payoff: number
  /** Everything already paid to the bank up to the closure date. */
  paidToDate: number
  /** Interest charged up to the closure date. */
  interestToDate: number
  /** Interest that would still be charged if the loan ran to term. */
  interestRemainingIfHeld: number
  /** Interest avoided by closing now (before any charge). */
  interestSaved: number

  /** Foreclosure charge applied (0 unless overridden). */
  charge: number
  /** interestSaved − charge: the real benefit of closing. */
  netSaved: number

  /** Total handed to the bank at closure: payoff + charge. */
  totalToClose: number
  /** payoff + charge + everything already paid — the all-in cost of the loan
   *  under this closure. */
  allInCost: number
  /** allInCost − principal: the total cost of credit under this closure. */
  costOfCredit: number

  /** Lifetime interest if the loan is instead held to term. */
  interestIfHeldToTerm: number
  /** Lifetime total paid if held to term. */
  totalIfHeldToTerm: number

  perBorrower: ClosureShare[]
  notes: string[]
}

/** The last installment row on or before a date (or null if before row 1). */
function rowAsOf(rows: PoolRow[], date: string): PoolRow | null {
  let found: PoolRow | null = null
  for (const r of rows) {
    if (cmpISO(r.dueDate, date) <= 0) found = r
    else break
  }
  return found
}

/**
 * Work out the economics of closing the loan on `input.date`.
 *
 * Interest and balances are read as of the last installment on or before the
 * date — a bank settles a mid-month closure with broken-period interest, but
 * for planning the installment granularity the schedule already carries is the
 * honest resolution, and finer accrual is called out in the notes.
 */
export function analyzeClosure(pool: PoolResult, input: ClosureInput): ClosureAnalysis {
  const notes: string[] = []
  const chargePct = input.chargePct ?? 0
  const chargeFlat = input.chargeFlat ?? 0

  const asOf = rowAsOf(pool.rows, input.date)
  const anchoredToInstallment = asOf !== null && asOf.dueDate === input.date
  const atInstallment = asOf?.index ?? null

  // Outstanding to clear, and everything charged/paid up to the closure point.
  const payoff = asOf ? asOf.closingBalance : pool.disbursed
  const interestToDate = asOf ? asOf.cumulativeInterest : 0
  const interestIfHeldToTerm = pool.totalInterest
  const interestRemainingIfHeld = money(D(interestIfHeldToTerm).minus(interestToDate))

  // Money already handed to the bank by the closure date.
  const paidToDate = pool.rows
    .filter((r) => cmpISO(r.dueDate, input.date) <= 0)
    .reduce((a, r) => a.plus(r.payment), D(0))

  const chargePctAmount = D(payoff).times(chargePct).div(100)
  const charge = money(chargePctAmount.plus(chargeFlat))
  const interestSaved = interestRemainingIfHeld
  const netSaved = money(D(interestSaved).minus(charge))

  const totalToClose = money(D(payoff).plus(charge))
  const allInCost = money(paidToDate.plus(payoff).plus(charge))
  const costOfCredit = money(D(allInCost).minus(pool.disbursed))
  const totalIfHeldToTerm = money(D(pool.disbursed).plus(interestIfHeldToTerm))

  // Per-person, using the same as-of row's share breakdown.
  const shareRow = asOf?.shares ?? []
  const perBorrower: ClosureShare[] = pool.perBorrower.map((b) => {
    const s = shareRow.find((x) => x.borrowerId === b.borrowerId)
    const personPayoff = s ? s.closingBalance : b.openingPrincipal
    const borneToDate = interestBorneToDate(pool.rows, b.borrowerId, input.date)
    const remaining = money(D(b.interestBorne).minus(borneToDate))
    const personCharge =
      payoff > 0 ? money(D(charge).times(personPayoff).div(payoff)) : 0
    return {
      borrowerId: b.borrowerId,
      payoff: money(D(personPayoff)),
      interestBorneToDate: borneToDate,
      interestRemainingIfHeld: remaining,
      interestSaved: remaining,
      charge: personCharge,
      totalToSettle: money(D(personPayoff).plus(personCharge)),
    }
  })

  if (payoff <= 0) {
    notes.push('The loan is already closed on this date — nothing is outstanding.')
  }
  if (!anchoredToInstallment && payoff > 0) {
    notes.push(
      'Closure is measured at the last installment on or before this date. A bank would add ' +
        'broken-period interest for the days since then; the true payoff is marginally higher.',
    )
  }
  if (chargePct === 0 && chargeFlat === 0 && payoff > 0) {
    notes.push(
      'No foreclosure charge applied. The RBI bars pre-payment charges on floating-rate loans to ' +
        'individual borrowers; set a charge only if your lender actually levies one.',
    )
  }
  if (interestSaved > 0 && payoff > 0) {
    notes.push(
      `Closing on ${input.date} avoids ₹${interestRemainingIfHeld.toFixed(2)} of future interest.`,
    )
  }

  return {
    date: input.date,
    anchoredToInstallment,
    atInstallment,
    payoff: money(D(payoff)),
    paidToDate: money(paidToDate),
    interestToDate: money(D(interestToDate)),
    interestRemainingIfHeld,
    interestSaved,
    charge,
    netSaved,
    totalToClose,
    allInCost,
    costOfCredit,
    interestIfHeldToTerm: money(D(interestIfHeldToTerm)),
    totalIfHeldToTerm,
    perBorrower,
    notes,
  }
}

/** Interest one borrower has borne through a date. */
function interestBorneToDate(rows: PoolRow[], borrowerId: string, date: string): number {
  let total = D(0)
  for (const r of rows) {
    if (cmpISO(r.dueDate, date) > 0) break
    const s = r.shares.find((x) => x.borrowerId === borrowerId)
    if (s) total = total.plus(s.interest)
  }
  return money(total)
}

/**
 * The cost of closing on every installment date — a curve for the UI.
 *
 * Each point answers "if we close here, what do we hand over and what do we
 * save?", so the cheapest window to exit is visible at a glance.
 */
export function closureCurve(
  pool: PoolResult,
  opts: { chargePct?: number; chargeFlat?: number } = {},
): {
  date: string
  index: number
  payoff: number
  interestSaved: number
  netSaved: number
  costOfCredit: number
}[] {
  return pool.rows.map((r) => {
    const a = analyzeClosure(pool, {
      date: r.dueDate,
      chargePct: opts.chargePct,
      chargeFlat: opts.chargeFlat,
    })
    return {
      date: r.dueDate,
      index: r.index,
      payoff: a.payoff,
      interestSaved: a.interestSaved,
      netSaved: a.netSaved,
      costOfCredit: a.costOfCredit,
    }
  })
}
