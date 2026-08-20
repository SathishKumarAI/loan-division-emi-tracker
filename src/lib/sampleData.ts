/**
 * Is the app still showing the demo loan?
 *
 * The app deliberately opens on a worked example rather than an empty form —
 * an empty finance app teaches nobody anything. The cost is that a first-time
 * user cannot tell Asha's ₹50L from their own data, and every figure on screen
 * is then a lie they have not been told about.
 *
 * Derived rather than stored: no flag to keep in sync, no migration for
 * datasets saved before the flag existed, and no way for the flag to drift out
 * of agreement with the data it describes. Any real edit — a renamed person, a
 * changed principal, one recorded payment — makes this false on the next
 * render, so the notice clears itself.
 */
import { seedLoan, seedBorrowers } from '../store/useLoanStore'
import type { MasterLoan, Borrower, Payment } from '../engine'

/**
 * True only while every part the user would change is still exactly the seed's.
 * Rate timeline and tenure are covered by the same test: editing either is an
 * edit to the loan, and the check is "has anything at all been touched".
 */
export function isSampleLoan(
  loan: MasterLoan,
  borrowers: Borrower[],
  payments: Payment[],
): boolean {
  if (payments.length > 0) return false
  if (loan.principal !== seedLoan.principal) return false
  if (loan.startDate !== seedLoan.startDate) return false
  if (loan.tenureMonths !== seedLoan.tenureMonths) return false
  if (loan.rateTimeline.length !== seedLoan.rateTimeline.length) return false
  if (
    loan.rateTimeline.some(
      (r, i) =>
        r.effectiveDate !== seedLoan.rateTimeline[i].effectiveDate ||
        r.annualRatePct !== seedLoan.rateTimeline[i].annualRatePct,
    )
  ) {
    return false
  }
  if (borrowers.length !== seedBorrowers.length) return false
  return borrowers.every(
    (b, i) =>
      b.id === seedBorrowers[i].id &&
      b.name === seedBorrowers[i].name &&
      b.allocation === seedBorrowers[i].allocation,
  )
}
