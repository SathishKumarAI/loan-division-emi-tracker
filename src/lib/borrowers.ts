/**
 * Keeping a held borrower id honest.
 *
 * Forms capture "who paid" as an id in local state. People can be removed while
 * that form is on screen, and a `<select>` whose value matches no option shows
 * the first entry while the state still holds the deleted id — so the form looks
 * right and records a payment against someone who no longer exists. Resolving
 * the id on every render keeps what is shown and what is saved the same thing.
 */
export function resolveBorrowerId(id: string, borrowers: { id: string }[]): string {
  return borrowers.some((b) => b.id === id) ? id : (borrowers[0]?.id ?? '')
}
