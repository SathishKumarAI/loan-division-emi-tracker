/**
 * Pooled division — one bank balance, interest re-divided across people.
 *
 * `loan.ts` models the other legitimate arrangement: each person takes a slice
 * of the principal and runs an independent sub-loan. That is not how a real
 * shared bank loan behaves. The bank knows one account and charges interest on
 * one outstanding balance; the split between people is a private arrangement
 * layered on top. This module models that.
 *
 * Each period:
 *   1. the pool is charged interest on its single outstanding balance;
 *   2. that charge is divided across the borrowers in proportion to what each
 *      of them still owes at the start of the period;
 *   3. the period's payment is divided on the same weights;
 *   4. each person's balance moves by their own principal or capitalization.
 *
 * The consequence that makes this worth modelling: someone who repays faster
 * shrinks their share of the balance, so they carry less of every future
 * interest charge. Under `loan.ts` that feedback does not exist.
 *
 * Negative amortization: `amortize()` blocks it outright and that guard is
 * untouched. It is permitted here only inside a `grace` phase that explicitly
 * sets `capitalizeShortfall`, because real moratorium loans genuinely work this
 * way — the token payment does not cover the interest, and the shortfall is
 * added to the principal where it then earns further interest.
 */
import { D, Decimal, round2, money, monthlyRate } from './money'
import { addMonths, cmpISO, days30U360 } from './dates'
import { emi } from './emi'
import { activeAnnualRate } from './amortize'
import { allocate } from './allocation'
import type {
  MasterLoan,
  Borrower,
  Payment,
  LoanPhase,
  RateChange,
  RoundTo,
  RowTrace,
  PoolRow,
  PoolShare,
  PoolResult,
  PoolBorrowerTotals,
  PoolBorrowerToDate,
} from './types'

/** Hard stop so a misconfigured loan can never loop forever. */
const MAX_INSTALLMENTS = 1200

export interface PoolInput {
  loan: MasterLoan
  borrowers: Borrower[]
  /** Recorded real payments. Only those that reached the bank move the balance. */
  payments?: Payment[]
}

/** Round a value to the loan's posting granularity. */
const post = (v: Decimal, mode: RoundTo): Decimal =>
  mode === 'rupee' ? v.toDecimalPlaces(0, Decimal.ROUND_HALF_UP) : round2(v)

/** Smallest postable unit for a granularity. */
const stepFor = (mode: RoundTo): Decimal => (mode === 'rupee' ? D(1) : D('0.01'))

/**
 * Split `total` across `weights` so the parts sum to `total` exactly.
 *
 * Uses the largest-remainder method: floor every share to the posting unit,
 * then hand the leftover units to whoever was rounded down hardest. Splitting
 * proportionally and rounding each part independently would drift away from the
 * pool figure, and that drift is what makes a divided schedule fail to
 * reconcile.
 */
export function distribute(total: Decimal, weights: Decimal[], step: Decimal): Decimal[] {
  const n = weights.length
  if (n === 0) return []
  const totalWeight = weights.reduce((a, w) => a.plus(w), D(0))

  // Nothing to weigh by (e.g. everyone is already at zero): give it all to the
  // first participant rather than silently dropping it.
  if (totalWeight.lte(0)) {
    const out = weights.map(() => D(0))
    out[0] = total
    return out
  }

  const exact = weights.map((w) => total.times(w).div(totalWeight))
  const parts = exact.map((e) => e.div(step).floor().times(step))
  const allocated = parts.reduce((a, p) => a.plus(p), D(0))
  const units = total.minus(allocated).div(step).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber()

  const order = exact
    .map((e, i) => ({ i, frac: e.minus(parts[i]) }))
    .sort((a, b) => b.frac.comparedTo(a.frac))

  for (let u = 0; u < units; u++) {
    const idx = order[u % n].i
    parts[idx] = parts[idx].plus(step)
  }
  return parts
}

/** One stretch of a billing period over which a single rate applied. */
export interface RateSegment {
  from: string
  to: string
  annualRatePct: number
  /** Days under 30U/360; a whole billing period is 30. */
  days: number
  interest: Decimal
}

/**
 * Dates inside a billing period at which accrual must restart.
 *
 * A bank does not apply one rate to a whole month, and it does not wait until
 * the due date to credit a payment. Both events cut the period: interest
 * accrues to the cut on the old terms, then a fresh stretch begins. Applying
 * end-of-period terms to the whole month overstates the charge, and every later
 * balance inherits the error.
 */
export function periodCuts(
  rateTimeline: RateChange[],
  paymentDates: string[],
  from: string,
  to: string,
): string[] {
  const inside = (d: string) => cmpISO(d, from) > 0 && cmpISO(d, to) < 0
  return Array.from(
    new Set([...rateTimeline.map((r) => r.effectiveDate).filter(inside), ...paymentDates.filter(inside)]),
  ).sort(cmpISO)
}

/** The phase in force on a date — the latest one that has started. */
export function activePhase(phases: LoanPhase[] | undefined, onDate: string): LoanPhase | null {
  if (!phases?.length) return null
  let best: LoanPhase | null = null
  for (const p of phases) {
    if (cmpISO(p.startDate, onDate) <= 0) {
      if (!best || cmpISO(p.startDate, best.startDate) >= 0) best = p
    }
  }
  return best
}

/**
 * Payments that move the balance beyond the scheduled installment.
 *
 * Two filters, both of which matter:
 *
 * A `regular` payment IS the scheduled installment, which the phase already
 * charges — replaying it here would repay the loan twice. Only money paid on
 * top of the schedule reduces the balance further. This matches how
 * `toPrepayments` treats the same kinds in `loan.ts`.
 *
 * A reimbursement between borrowers (`paidTo` set to a borrower id) settles a
 * private debt and never reaches the bank, so it cannot reduce the balance
 * either. Payments recorded before `paidTo` existed default to the bank.
 */
const bankFacing = (payments: Payment[]): Payment[] =>
  payments.filter(
    (p) =>
      (p.paidTo ?? 'bank') === 'bank' &&
      (p.kind === 'prepayment' || p.kind === 'partial' || p.kind === 'foreclosure') &&
      p.amount > 0,
  )

/**
 * Simulate the pooled loan.
 *
 * Never throws on bad input — problems are reported through `warnings` so a
 * partial result stays inspectable in the UI.
 */
export function computePool(input: PoolInput): PoolResult {
  const { loan, borrowers } = input
  const roundTo: RoundTo = loan.roundTo ?? 'paise'
  const step = stepFor(roundTo)
  const warnings: string[] = []
  const rows: PoolRow[] = []
  const traces: RowTrace[] = []

  if (loan.principal <= 0 || borrowers.length === 0) {
    return emptyResult(loan, borrowers, warnings)
  }

  // Opening split of the disbursement. Reuses the same allocation rules (and
  // reconciliation) as the independent-sub-loan model.
  const opening = allocate(borrowers, loan.principal, loan.allocationMode)
  const openingMap = new Map(opening.map((a) => [a.borrowerId, a.amount]))
  const balances = new Map<string, Decimal>(borrowers.map((b) => [b.id, D(openingMap.get(b.id) ?? 0)]))

  // Lifetime accumulators, per person.
  const acc = new Map<string, { interest: Decimal; capitalized: Decimal; principal: Decimal; paid: Decimal }>(
    borrowers.map((b) => [b.id, { interest: D(0), capitalized: D(0), principal: D(0), paid: D(0) }]),
  )

  let pending = [...bankFacing(input.payments ?? [])].sort((a, b) => cmpISO(a.date, b.date))
  const firstRate = activeAnnualRate(loan.rateTimeline, loan.startDate, loan.rateTimeline[0]?.annualRatePct ?? 0)

  let cumInterest = D(0)
  let cumPrincipal = D(0)
  let cumCapitalized = D(0)
  let prevAnnual = firstRate
  let peak = D(loan.principal)
  let peakDate = loan.startDate
  let capitalizingPeriods = 0
  let remaining = loan.tenureMonths

  let prevDate = loan.startDate

  for (let k = 1; k <= MAX_INSTALLMENTS; k++) {
    const dueDate = addMonths(loan.startDate, k)
    const annual = activeAnnualRate(loan.rateTimeline, dueDate, firstRate)
    const rateChanged = annual !== prevAnnual
    const i = monthlyRate(annual)

    const openingBalances = borrowers.map((b) => balances.get(b.id) ?? D(0))
    const poolOpening = openingBalances.reduce((a, v) => a.plus(v), D(0))
    if (poolOpening.lte(0)) break

    // Walk the period stretch by stretch, restarting accrual at every rate
    // change and every payment that lands mid-period. Each stretch is rounded
    // to the posting unit before being summed — that is what a bank prints, and
    // summing raw then rounding once drifts by a rupee.
    const midPayments = pending.filter(
      (p) => cmpISO(p.date, prevDate) > 0 && cmpISO(p.date, dueDate) < 0,
    )
    const bounds = [
      prevDate,
      ...periodCuts(loan.rateTimeline, midPayments.map((p) => p.date), prevDate, dueDate),
      dueDate,
    ]

    const segments: RateSegment[] = []
    const interestShares = borrowers.map(() => D(0))
    const midPeriodByBorrower = new Map<string, Decimal>()
    let poolInterest = D(0)
    let midPeriodPrincipal = D(0)

    for (let j = 0; j < bounds.length - 1; j++) {
      const segFrom = bounds[j]
      const segTo = bounds[j + 1]
      const segBalances = borrowers.map((b) => balances.get(b.id) ?? D(0))
      const segPool = segBalances.reduce((a, v) => a.plus(v), D(0))
      if (segPool.lte(0)) break

      const segAnnual = activeAnnualRate(loan.rateTimeline, segFrom, firstRate)
      const days = days30U360(segFrom, segTo)
      const segInterest = post(segPool.times(segAnnual).div(1200).times(days).div(30), roundTo)
      distribute(segInterest, segBalances, step).forEach((s, idx) => {
        interestShares[idx] = interestShares[idx].plus(s)
      })
      poolInterest = poolInterest.plus(segInterest)
      segments.push({ from: segFrom, to: segTo, annualRatePct: segAnnual, days, interest: segInterest })

      // Credit payments landing on this cut before the next stretch accrues, so
      // the payer stops being charged on money they have already repaid.
      if (segTo !== dueDate) {
        for (const p of midPayments.filter((x) => x.date === segTo)) {
          const bal = balances.get(p.borrowerId)
          if (bal === undefined) {
            warnings.push(`Payment on ${p.date} references an unknown borrower; ignored.`)
            continue
          }
          const applied = p.kind === 'foreclosure' ? bal : Decimal.min(D(p.amount), bal)
          if (applied.lte(0)) continue
          balances.set(p.borrowerId, bal.minus(applied))
          midPeriodPrincipal = midPeriodPrincipal.plus(applied)
          midPeriodByBorrower.set(
            p.borrowerId,
            (midPeriodByBorrower.get(p.borrowerId) ?? D(0)).plus(applied),
          )
          const a = acc.get(p.borrowerId)!
          a.principal = a.principal.plus(applied)
          a.paid = a.paid.plus(applied)
        }
      }
    }
    pending = pending.filter((p) => !midPayments.includes(p))

    // Stub days between disbursement and the first billing anchor, billed with
    // the first installment exactly as a bank does.
    const bpi = k === 1 && loan.brokenPeriodInterest ? post(D(loan.brokenPeriodInterest), roundTo) : D(0)
    if (bpi.gt(0)) {
      poolInterest = poolInterest.plus(bpi)
      distribute(bpi, openingBalances, step).forEach((s, idx) => {
        interestShares[idx] = interestShares[idx].plus(s)
      })
    }

    // Balances as they stand now that any mid-period payment has been credited.
    const currentBalances = borrowers.map((b) => balances.get(b.id) ?? D(0))
    const poolNow = currentBalances.reduce((a, v) => a.plus(v), D(0))

    const phase = activePhase(loan.phases, dueDate)
    const capitalizing = phase?.kind === 'grace' && phase.capitalizeShortfall

    // What the pool pays this period.
    let poolPayment: Decimal
    if (phase?.fixedPayment != null) {
      poolPayment = post(D(phase.fixedPayment), roundTo)
    } else if (capitalizing) {
      poolPayment = D(0)
    } else {
      poolPayment = post(emi(poolNow, i, Math.max(1, remaining)), roundTo)
    }

    // The closing installment settles whatever is left rather than overshooting.
    const dueNow = poolNow.plus(poolInterest)
    const isFinal = !capitalizing && (poolPayment.gte(dueNow) || remaining <= 1)
    if (isFinal) poolPayment = dueNow

    const paymentShares = distribute(poolPayment, openingBalances, step)

    // Apply the period to each person.
    const shares: PoolShare[] = []
    let poolPrincipal = midPeriodPrincipal
    let poolCapitalized = D(0)

    borrowers.forEach((b, idx) => {
      // Shares are weighted on the period's opening balance, but the balance
      // that actually moves is the one left after any mid-period payment.
      const periodOpening = openingBalances[idx]
      const open = currentBalances[idx]
      const midPaid = midPeriodByBorrower.get(b.id) ?? D(0)
      const interest = interestShares[idx]
      let paid = paymentShares[idx]
      const a = acc.get(b.id)!

      let principal = D(0)
      let capitalized = D(0)
      let closing: Decimal

      if (isFinal) {
        // The final installment clears the loan. Each person repays their whole
        // remaining balance, so nobody is left carrying rounding dust that would
        // otherwise spawn a spurious extra period. Their payment is that balance
        // plus the interest just charged.
        principal = open
        paid = open.plus(interest)
        closing = D(0)
      } else {
        if (paid.gte(interest)) {
          principal = paid.minus(interest)
        } else if (capitalizing) {
          capitalized = interest.minus(paid)
        } else {
          // Outside a capitalizing phase this must not happen: it would mean the
          // installment cannot even service the interest. Report it rather than
          // silently growing the balance.
          capitalized = interest.minus(paid)
          warnings.push(
            `Installment ${k} (${dueDate}): ${b.name}'s share of the payment ` +
              `(₹${paid.toFixed(2)}) does not cover their interest (₹${interest.toFixed(2)}).`,
          )
        }

        closing = open.plus(capitalized).minus(principal)
        if (closing.lt(0)) {
          // A residual installment can overshoot by a rounding unit.
          principal = principal.plus(closing)
          closing = D(0)
        }
      }

      balances.set(b.id, closing)
      a.interest = a.interest.plus(interest)
      a.capitalized = a.capitalized.plus(capitalized)
      a.principal = a.principal.plus(principal)
      a.paid = a.paid.plus(paid)
      poolPrincipal = poolPrincipal.plus(principal)
      poolCapitalized = poolCapitalized.plus(capitalized)

      shares.push({
        borrowerId: b.id,
        openingBalance: money(periodOpening),
        sharePct: poolOpening.gt(0) ? periodOpening.div(poolOpening).times(100).toNumber() : 0,
        interest: money(interest),
        paid: money(paid.plus(midPaid)),
        principal: money(principal.plus(midPaid)),
        capitalized: money(capitalized),
        closingBalance: money(closing),
      })
    })

    // Fold in real payments dated on or before this installment as extra
    // principal against the payer's own balance.
    let extra = D(0)
    while (pending.length && cmpISO(pending[0].date, dueDate) <= 0) {
      const p = pending.shift()!
      const bal = balances.get(p.borrowerId)
      if (bal === undefined) {
        warnings.push(`Payment on ${p.date} references an unknown borrower; ignored.`)
        continue
      }
      const applied = p.kind === 'foreclosure' ? bal : Decimal.min(D(p.amount), bal)
      if (applied.lte(0)) continue
      balances.set(p.borrowerId, bal.minus(applied))
      const a = acc.get(p.borrowerId)!
      a.principal = a.principal.plus(applied)
      a.paid = a.paid.plus(applied)
      extra = extra.plus(applied)

      const s = shares.find((x) => x.borrowerId === p.borrowerId)
      if (s) {
        s.principal = money(D(s.principal).plus(applied))
        s.paid = money(D(s.paid).plus(applied))
        s.closingBalance = money(bal.minus(applied))
      }
    }
    poolPrincipal = poolPrincipal.plus(extra)

    const closingPool = borrowers.reduce((a, b) => a.plus(balances.get(b.id) ?? D(0)), D(0))
    if (poolCapitalized.gt(0)) capitalizingPeriods++
    cumInterest = cumInterest.plus(poolInterest)
    cumPrincipal = cumPrincipal.plus(poolPrincipal)
    cumCapitalized = cumCapitalized.plus(poolCapitalized)
    if (closingPool.gt(peak)) {
      peak = closingPool
      peakDate = dueDate
    }

    rows.push({
      index: k,
      dueDate,
      phaseKind: phase?.kind ?? 'emi',
      annualRatePct: annual,
      monthlyRatePct: i.times(100).toNumber(),
      openingBalance: money(poolOpening),
      interest: money(poolInterest),
      payment: money(poolPayment.plus(extra).plus(midPeriodPrincipal)),
      principal: money(poolPrincipal),
      capitalized: money(poolCapitalized),
      closingBalance: money(closingPool),
      rateChanged,
      isFinal: isFinal || closingPool.lte(0),
      cumulativeInterest: money(cumInterest),
      cumulativePrincipal: money(cumPrincipal),
      cumulativeCapitalized: money(cumCapitalized),
      shares,
    })

    traces.push(
      buildTrace(k, {
        borrowers,
        shares,
        annual,
        poolOpening,
        poolInterest,
        poolPayment,
        capitalizing,
        rateChanged,
        isFinal,
        brokenPeriodInterest: bpi,
        segments,
      }),
    )

    prevAnnual = annual
    prevDate = dueDate
    remaining -= 1
    if (closingPool.lte(0)) break
  }

  const lastPool = rows.length ? rows[rows.length - 1].closingBalance : loan.principal
  if (lastPool > 0) {
    warnings.push(
      `Schedule did not close within ${MAX_INSTALLMENTS} installments — check the phases and rates.`,
    )
  }
  if (capitalizingPeriods > 0) {
    warnings.push(
      `Negative amortization: interest was capitalized in ${capitalizingPeriods} period(s). ` +
        `The balance grew from ₹${money(D(loan.principal)).toFixed(2)} to a peak of ` +
        `₹${money(peak).toFixed(2)} on ${peakDate}.`,
    )
  }

  const perBorrower: PoolBorrowerTotals[] = borrowers.map((b) => {
    const a = acc.get(b.id)!
    return {
      borrowerId: b.id,
      openingPrincipal: openingMap.get(b.id) ?? 0,
      interestBorne: money(a.interest),
      capitalized: money(a.capitalized),
      principalRepaid: money(a.principal),
      paid: money(a.paid),
      outstanding: money(balances.get(b.id) ?? D(0)),
    }
  })

  // Every row's per-person balances must add up to the pool balance.
  let maxRowDrift = 0
  for (const r of rows) {
    const sum = r.shares.reduce((a, s) => a + s.closingBalance, 0)
    maxRowDrift = Math.max(maxRowDrift, Math.abs(sum - r.closingBalance))
  }

  return {
    rows,
    traces,
    disbursed: money(D(loan.principal)),
    peakBalance: money(peak),
    peakBalanceDate: peakDate,
    totalInterest: money(cumInterest),
    totalCapitalized: money(cumCapitalized),
    totalPaid: money(rows.reduce((a, r) => a.plus(r.payment), D(0))),
    actualTenureMonths: rows.length,
    perBorrower,
    reconciliation: {
      sharesSumToPool: maxRowDrift < 0.01,
      maxRowDrift,
      ok: maxRowDrift < 0.01 && lastPool <= 0,
    },
    warnings,
  }
}

/**
 * Cut the pooled result at a date: what each person has actually been charged
 * and has repaid so far, rather than what the whole schedule will cost them.
 *
 * Rows are summed rather than read off a running total because the pool rows
 * carry cumulative figures for the *pool*, not per person.
 */
export function poolTotalsAsOf(pool: PoolResult, asOf: string): PoolBorrowerToDate[] {
  const upTo = pool.rows.filter((r) => cmpISO(r.dueDate, asOf) <= 0)
  const ids = pool.perBorrower.map((t) => t.borrowerId)

  return ids.map((id) => {
    const opening = pool.perBorrower.find((t) => t.borrowerId === id)?.openingPrincipal ?? 0
    let interest = D(0)
    let capitalized = D(0)
    let principal = D(0)
    let paid = D(0)
    // No rows yet: they still owe exactly what they started with.
    let outstanding = D(opening)

    for (const row of upTo) {
      const share = row.shares.find((s) => s.borrowerId === id)
      if (!share) continue
      interest = interest.plus(share.interest)
      capitalized = capitalized.plus(share.capitalized)
      principal = principal.plus(share.principal)
      paid = paid.plus(share.paid)
      outstanding = D(share.closingBalance)
    }

    return {
      borrowerId: id,
      openingPrincipal: opening,
      interestToDate: money(interest),
      capitalizedToDate: money(capitalized),
      principalRepaid: money(principal),
      paid: money(paid),
      outstanding: money(outstanding),
    }
  })
}

interface TraceCtx {
  borrowers: Borrower[]
  shares: PoolShare[]
  annual: number
  poolOpening: Decimal
  poolInterest: Decimal
  poolPayment: Decimal
  capitalizing: boolean
  rateChanged: boolean
  isFinal: boolean
  brokenPeriodInterest: Decimal
  segments: RateSegment[]
}

/** The worksheet behind one period — how the pool charge became three charges. */
function buildTrace(index: number, c: TraceCtx): RowTrace {
  const nameOf = (id: string) => c.borrowers.find((b) => b.id === id)?.name ?? id
  const steps: string[] = []

  if (c.rateChanged) steps.push(`Rate reset → ${c.annual}% p.a. applied to the pooled balance.`)

  if (c.segments.length > 1) {
    // The rate moved mid-period, so the bank charges each stretch separately.
    steps.push(
      `Rate changed mid-period — interest charged per stretch on a 30/360 basis: ` +
        c.segments
          .map(
            (s) =>
              `${s.from}→${s.to} (${s.days}d @ ${s.annualRatePct}%) = ₹${s.interest.toFixed(2)}`,
          )
          .join(' + '),
    )
  } else {
    steps.push(
      `Pool interest = balance × (annual%/12/100) = ₹${c.poolOpening.toFixed(2)} × ` +
        `${(c.annual / 12).toFixed(4)}% = ₹${c.segments[0]?.interest.toFixed(2) ?? '0.00'}`,
    )
  }
  if (c.brokenPeriodInterest.gt(0)) {
    steps.push(
      `Plus broken-period interest for the stub days before the first billing ` +
        `date: ₹${c.brokenPeriodInterest.toFixed(2)}`,
    )
  }
  steps.push(`Pool interest for the period = ₹${c.poolInterest.toFixed(2)}`)

  steps.push(
    'Divided by each person’s share of the opening balance: ' +
      c.shares
        .map((s) => `${nameOf(s.borrowerId)} ${s.sharePct.toFixed(2)}% → ₹${s.interest.toFixed(2)}`)
        .join(' · '),
  )

  if (c.capitalizing) {
    steps.push(
      `Paid ₹${c.poolPayment.toFixed(2)}, which is less than the interest — the shortfall is ` +
        `added to the principal (negative amortization):`,
    )
    steps.push(
      c.shares
        .map(
          (s) =>
            `${nameOf(s.borrowerId)}: interest ₹${s.interest.toFixed(2)} − paid ₹${s.paid.toFixed(2)} ` +
            `= ₹${s.capitalized.toFixed(2)} capitalized → balance ₹${s.closingBalance.toFixed(2)}`,
        )
        .join(' · '),
    )
  } else {
    steps.push(
      c.shares
        .map(
          (s) =>
            `${nameOf(s.borrowerId)}: principal = paid ₹${s.paid.toFixed(2)} − interest ` +
            `₹${s.interest.toFixed(2)} = ₹${s.principal.toFixed(2)} → balance ₹${s.closingBalance.toFixed(2)}`,
        )
        .join(' · '),
    )
  }

  if (c.isFinal) steps.push('Final installment — the residual clears the balance to ₹0.00.')

  return {
    index,
    formula: c.capitalizing
      ? 'interest = balance·i; each person’s share ∝ their opening balance; unpaid interest is capitalized'
      : 'interest = balance·i; each person’s share ∝ their opening balance; principal = paid − interest',
    steps,
  }
}

function emptyResult(loan: MasterLoan, borrowers: Borrower[], warnings: string[]): PoolResult {
  return {
    rows: [],
    traces: [],
    disbursed: money(D(Math.max(0, loan.principal))),
    peakBalance: money(D(Math.max(0, loan.principal))),
    peakBalanceDate: loan.startDate,
    totalInterest: 0,
    totalCapitalized: 0,
    totalPaid: 0,
    actualTenureMonths: 0,
    perBorrower: borrowers.map((b) => ({
      borrowerId: b.id,
      openingPrincipal: 0,
      interestBorne: 0,
      capitalized: 0,
      principalRepaid: 0,
      paid: 0,
      outstanding: 0,
    })),
    reconciliation: { sharesSumToPool: true, maxRowDrift: 0, ok: false },
    warnings: [...warnings, 'Nothing to compute — set a principal and at least one borrower.'],
  }
}
