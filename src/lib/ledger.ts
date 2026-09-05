/**
 * Every recorded movement of money, in one chronological list.
 *
 * Two kinds move here and they are not the same thing: money that reaches the
 * bank and reduces the loan, and money that moves between people to reimburse
 * whoever fronted it. The Ledger page, the timeline chart and the Excel export
 * all need that same list, so it is derived once here rather than three times.
 *
 * Oldest first — the order a running total has to be accumulated in. Callers
 * that show newest first reverse it.
 */
import type { Borrower, Payment, Settlement } from '../engine'

export interface LedgerEntry {
  id: string
  date: string
  /** Ids, so filtering never depends on two people having distinct names. */
  fromId: string
  /** `'bank'` or a borrower id. */
  toId: string
  from: string
  to: string
  amount: number
  /** Payment kind, or `'reimbursement'` for a person-to-person transfer. */
  kind: string
  /** Did this rupee reach the loan account? A missed payment did not. */
  reachesBank: boolean
  note?: string
  ref?: string
}

export function buildLedger(
  borrowers: Borrower[],
  payments: Payment[],
  settlements: Settlement[],
): LedgerEntry[] {
  const nameOf = (id: string) => borrowers.find((b) => b.id === id)?.name ?? id
  const fromPayments: LedgerEntry[] = payments.map((p) => {
    const to = p.paidTo ?? 'bank'
    return {
      id: p.id,
      date: p.date,
      fromId: p.borrowerId,
      toId: to,
      from: nameOf(p.borrowerId),
      to: to === 'bank' ? 'Bank' : nameOf(to),
      amount: p.amount,
      kind: p.kind,
      reachesBank: to === 'bank' && p.kind !== 'missed',
      note: p.note,
      ref: p.ref,
    }
  })
  const fromSettlements: LedgerEntry[] = settlements.map((s) => ({
    id: s.id,
    date: s.date,
    fromId: s.fromBorrowerId,
    toId: s.toBorrowerId,
    from: nameOf(s.fromBorrowerId),
    to: nameOf(s.toBorrowerId),
    amount: s.amount,
    kind: 'reimbursement',
    reachesBank: false,
    note: s.note,
    ref: s.ref,
  }))
  return [...fromPayments, ...fromSettlements].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

/**
 * Each entry tagged with how much had reached the bank by the time it happened.
 *
 * A missed payment and a reimbursement between people both leave the loan
 * untouched, so neither moves the total. The chart and the Excel timeline both
 * draw this line, so it is computed once.
 */
export function withRunningToBank<T extends LedgerEntry>(entries: T[]): (T & { cumulative: number })[] {
  return entries.reduce<(T & { cumulative: number })[]>((acc, e) => {
    const before = acc[acc.length - 1]?.cumulative ?? 0
    acc.push({ ...e, cumulative: e.reachesBank ? before + e.amount : before })
    return acc
  }, [])
}
