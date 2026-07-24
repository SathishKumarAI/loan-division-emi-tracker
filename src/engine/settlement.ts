/**
 * Who owes whom, between the people sharing the loan.
 *
 * This is a separate question from what the bank is owed, and it only exists
 * because of how the loan is actually serviced: one person pays the bank the
 * whole installment and the others reimburse them. The bank sees a settled
 * account; between the three people someone is carrying a float.
 *
 * Three quantities per person:
 *   fair share  — what the pooled schedule says their part of everything paid
 *                 to date came to (see `pool.ts`)
 *   to the bank — what they personally sent the loan account
 *   transfers   — reimbursements they sent to, or received from, the others
 *
 * Anyone who has put in more than their fair share is owed money; anyone who
 * has put in less owes it. The netting then reduces those positions to the
 * fewest transfers that square everyone up.
 */
import { D, money, round2 } from './money'
import { cmpISO } from './dates'
import { distribute } from './pool'
import type { Borrower, Payment, Settlement, PoolResult } from './types'

/** One person's position against the group. */
export interface SettlementPosition {
  borrowerId: string
  /**
   * Their share of the money that has actually reached the bank so far,
   * apportioned on the schedule's weights. Deliberately measured against what
   * was really paid, not what was scheduled: settlement is a question about who
   * is ahead of whom, and an incomplete payment record must not turn everyone
   * into a debtor with nobody to pay.
   */
  fairShare: number
  /** The weight used to apportion the pot, percent. */
  sharePct: number
  /** What they personally sent the loan account. */
  paidToBank: number
  /** Reimbursements they sent to other borrowers. */
  reimbursedOut: number
  /** Reimbursements they received from other borrowers. */
  reimbursedIn: number
  /** Positive: they are ahead and owed money. Negative: they owe. */
  net: number
}

/** A single transfer that moves the group towards square. */
export interface Transfer {
  fromBorrowerId: string
  toBorrowerId: string
  amount: number
}

export interface SettlementReport {
  asOf: string
  positions: SettlementPosition[]
  /** Fewest transfers that settle everyone. */
  transfers: Transfer[]
  /** Total still to change hands between people. */
  outstandingBetweenPeople: number
  /** True when nobody is more than a rupee away from square. */
  balanced: boolean
  /** Total the schedule required by the reference date. */
  scheduledToDate: number
  /** Total actually recorded as reaching the bank — the pot being divided. */
  recordedToBank: number
  /** Positions must sum to zero; anything else is a bug, and is warned about. */
  netSum: number
  warnings: string[]
}

/**
 * How the group's obligation to date divides between them.
 *
 * Used as weights, not as amounts — see `SettlementPosition.fairShare`.
 */
function obligationWeights(pool: PoolResult, asOf: string): Map<string, number> {
  const out = new Map<string, number>()
  for (const row of pool.rows) {
    if (cmpISO(row.dueDate, asOf) > 0) break
    for (const s of row.shares) {
      out.set(s.borrowerId, (out.get(s.borrowerId) ?? 0) + s.paid)
    }
  }
  return out
}

/**
 * Reduce the positions to the fewest transfers that settle them.
 *
 * Repeatedly matches the largest debtor against the largest creditor. With n
 * people this needs at most n−1 transfers, which is the minimum possible.
 */
export function minimalTransfers(positions: SettlementPosition[]): Transfer[] {
  // Per-period rounding leaves paise-level dust in the weights. Asking someone
  // to transfer ₹0.90 is noise, not a debt.
  const TOL = 1
  const debtors = positions
    .filter((p) => p.net < -TOL)
    .map((p) => ({ id: p.borrowerId, amount: -p.net }))
    .sort((a, b) => b.amount - a.amount)
  const creditors = positions
    .filter((p) => p.net > TOL)
    .map((p) => ({ id: p.borrowerId, amount: p.net }))
    .sort((a, b) => b.amount - a.amount)

  const transfers: Transfer[] = []
  let i = 0
  let j = 0
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].amount, creditors[j].amount)
    if (amount > TOL) {
      transfers.push({
        fromBorrowerId: debtors[i].id,
        toBorrowerId: creditors[j].id,
        amount: round2(amount).toNumber(),
      })
    }
    debtors[i].amount -= amount
    creditors[j].amount -= amount
    if (debtors[i].amount <= TOL) i++
    if (creditors[j].amount <= TOL) j++
  }
  return transfers
}

/**
 * Work out each person's position and the transfers that would square them.
 *
 * @param asOf reference date; anything dated after it is ignored
 */
export function computeSettlement(
  pool: PoolResult,
  borrowers: Borrower[],
  payments: Payment[],
  settlements: Settlement[],
  asOf: string,
): SettlementReport {
  const warnings: string[] = []
  const weights = obligationWeights(pool, asOf)

  const upTo = <T extends { date: string }>(rows: T[]) =>
    rows.filter((r) => cmpISO(r.date, asOf) <= 0)

  // Everything the person actually sent the loan account, whatever the kind —
  // a missed payment moved no money and is excluded.
  const bankPayments = upTo(payments).filter(
    (p) => (p.paidTo ?? 'bank') === 'bank' && p.kind !== 'missed' && p.amount > 0,
  )
  const transfersMade = upTo(settlements)

  const scheduledToDate = money(
    Array.from(weights.values()).reduce((a: ReturnType<typeof D>, v) => a.plus(v), D(0)),
  )
  // The pot is what has actually gone to the bank. Dividing this — rather than
  // the scheduled total — is what makes the positions sum to zero, so every
  // debtor has a creditor to pay.
  const pot = bankPayments.reduce((a, p) => a.plus(p.amount), D(0))
  const recordedToBank = money(pot)

  const weightVals = borrowers.map((b) => D(weights.get(b.id) ?? 0))
  const totalWeight = weightVals.reduce((a, w) => a.plus(w), D(0))
  const fairShareVals = distribute(pot, weightVals, D('0.01'))

  const positions: SettlementPosition[] = borrowers.map((b, idx) => {
    const fairShare = money(fairShareVals[idx])
    const sharePct = totalWeight.gt(0)
      ? weightVals[idx].div(totalWeight).times(100).toNumber()
      : 0
    const paidToBank = money(
      bankPayments.filter((p) => p.borrowerId === b.id).reduce((a, p) => a.plus(p.amount), D(0)),
    )
    const reimbursedOut = money(
      transfersMade.filter((t) => t.fromBorrowerId === b.id).reduce((a, t) => a.plus(t.amount), D(0)),
    )
    const reimbursedIn = money(
      transfersMade.filter((t) => t.toBorrowerId === b.id).reduce((a, t) => a.plus(t.amount), D(0)),
    )
    const net = money(
      D(paidToBank).plus(reimbursedOut).minus(reimbursedIn).minus(fairShare),
    )
    return { borrowerId: b.id, fairShare, sharePct, paidToBank, reimbursedOut, reimbursedIn, net }
  })

  // Without recorded bank payments every position collapses to "everyone is
  // behind", which is an artefact of missing data, not a real debt.
  if (recordedToBank === 0 && scheduledToDate > 0) {
    warnings.push(
      'No payments to the bank have been recorded, so everyone looks behind. ' +
        'Record who actually paid each installment to get a real settlement position.',
    )
  } else if (recordedToBank > 0 && recordedToBank < scheduledToDate * 0.5) {
    warnings.push(
      `Only ${((recordedToBank / scheduledToDate) * 100).toFixed(0)}% of the scheduled ` +
        'amount is recorded as reaching the bank. Positions will be off until the rest is entered.',
    )
  }

  const transfers = minimalTransfers(positions)
  const outstanding = money(transfers.reduce((a, t) => a.plus(t.amount), D(0)))

  // Positions must sum to zero: every rupee one person is ahead is a rupee
  // another is behind. If this ever drifts the report is not trustworthy, and
  // saying so is better than rendering a confident wrong answer.
  const netSum = money(positions.reduce((a, p) => a.plus(p.net), D(0)))
  if (Math.abs(netSum) > 1) {
    warnings.push(
      `Positions do not net to zero (off by ₹${netSum.toFixed(2)}). Treat the settlement as unreliable.`,
    )
  }

  return {
    asOf,
    positions,
    transfers,
    outstandingBetweenPeople: outstanding,
    // Square means nobody is meaningfully out of pocket — not merely that no
    // transfer could be computed.
    balanced: positions.every((p) => Math.abs(p.net) <= 1),
    scheduledToDate,
    recordedToBank,
    netSum,
    warnings,
  }
}
