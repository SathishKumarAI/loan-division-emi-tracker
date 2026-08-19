/**
 * Restoring the allocation control total after a manual edit.
 *
 * Owns: deciding which allocation values are allowed to move, and splitting the
 * residue across the ones that are. Owns nothing about schedules or interest.
 *
 * Typing one person's share breaks the invariant `sum(allocations) = principal`.
 * The repair must not silently rewrite the number the user just typed, which is
 * exactly what a proportional rescale does. So each borrower carries a `locked`
 * flag: locked values are facts and never move, and the residue is spread across
 * the unlocked ones by largest remainder so the parts still sum exactly.
 *
 * Lives here rather than in `allocation.ts` because it reuses `distribute` from
 * `pool.ts`, and `pool.ts` already imports `allocation.ts` — putting it there
 * would close an import cycle.
 */
import { D } from './money'
import { distribute } from './pool'
import type { Borrower, AllocationMode, RoundTo } from './types'

/** Why a rebalance could not be performed. */
export type BalanceFailure = 'no-control-total' | 'all-locked' | 'locked-exceeds-total'

export interface BalanceResult {
  /** New allocation values aligned to `borrowers`. Unchanged when `ok` is false. */
  values: number[]
  ok: boolean
  reason?: BalanceFailure
  /** The control total the values were made to sum to (principal, or 100). */
  target: number
  /** Amount that was spread across the unlocked rows. */
  residue: number
  /** How many rows were free to move. */
  unlockedCount: number
}

/**
 * The number every allocation must add up to in a given mode.
 * `shares` is a pure weight mode — there is nothing to tie to — so it has none.
 */
export function controlTotal(masterPrincipal: number, mode: AllocationMode): number | null {
  if (mode === 'amount') return masterPrincipal
  if (mode === 'percent') return 100
  return null
}

/**
 * Re-derive the unlocked allocations so everything sums to the control total,
 * leaving every locked value exactly as the user entered it.
 *
 * Unlocked rows keep their relative proportions. When they are all zero there is
 * nothing to weigh by, so the residue is split evenly rather than dumped on the
 * first row.
 */
export function balanceAllocations(
  borrowers: Borrower[],
  masterPrincipal: number,
  mode: AllocationMode,
  /**
   * Posting granularity for rupee allocations. A loan that posts whole rupees
   * must not be handed a share ending in paise — the split would not match the
   * statement it is being reconciled against. Percentages always carry two
   * places; they are a ratio, not money.
   */
  roundTo: RoundTo = 'paise',
): BalanceResult {
  const values = borrowers.map((b) => b.allocation)
  const target = controlTotal(masterPrincipal, mode)
  const fail = (reason: BalanceFailure, unlockedCount = 0): BalanceResult => ({
    values,
    ok: false,
    reason,
    target: target ?? 0,
    residue: 0,
    unlockedCount,
  })

  if (target === null) return fail('no-control-total')

  const free: number[] = []
  let lockedSum = D(0)
  borrowers.forEach((b, i) => {
    if (b.locked) lockedSum = lockedSum.plus(D(Math.max(0, b.allocation)))
    else free.push(i)
  })

  if (free.length === 0) return fail('all-locked')

  const residue = D(target).minus(lockedSum)
  // Locked rows already spend more than the loan. Refusing is the honest move:
  // the fix is to unlock or retype one of them, not to write negative shares.
  if (residue.isNegative()) return fail('locked-exceeds-total', 0)

  const weights = free.map((i) => D(Math.max(0, values[i])))
  const anyWeight = weights.some((w) => w.greaterThan(0))
  const step = mode === 'amount' && roundTo === 'rupee' ? D(1) : D('0.01')
  const parts = distribute(residue, anyWeight ? weights : weights.map(() => D(1)), step)

  const out = [...values]
  free.forEach((idx, k) => {
    out[idx] = parts[k].toNumber()
  })

  return {
    values: out,
    ok: true,
    target,
    residue: residue.toNumber(),
    unlockedCount: free.length,
  }
}
