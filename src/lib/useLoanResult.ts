/**
 * The full LoanResult, memoized on store state.
 *
 * Computed from the POOL engine and projected into `LoanResult`, so the pages
 * reading this hook — Dashboard, Schedule, People, Payments, Reports — show the
 * same figures as Division, Settlement and Closure. Before this they ran the
 * independent-sub-loan model, and the Dashboard disagreed with the Division
 * worksheet about the same loan on the same screen.
 *
 * `computeLoan` still exists and still models independent sub-loans; nothing
 * reads it for this loan's headline numbers any more.
 */
import { useMemo } from 'react'
import { computePool, poolAsLoanResult } from '../engine'
import type { LoanResult } from '../engine'
import { useLoanStore } from '../store/useLoanStore'

export function useLoanResult(): LoanResult {
  const loan = useLoanStore((s) => s.loan)
  const borrowers = useLoanStore((s) => s.borrowers)
  const asOf = useLoanStore((s) => s.asOf)
  const payments = useLoanStore((s) => s.payments)
  return useMemo(
    () => poolAsLoanResult(computePool({ loan, borrowers, payments }), loan, borrowers, asOf),
    [loan, borrowers, asOf, payments],
  )
}
