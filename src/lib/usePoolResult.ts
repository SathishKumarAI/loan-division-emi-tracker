/**
 * Derives the pooled-division result and the settlement position from store
 * state, memoized on the inputs.
 *
 * Parallel to `useLoanResult`, not a replacement for it: the two model
 * different arrangements (independent sub-loans vs one shared balance), and the
 * existing pages keep using the original.
 */
import { useMemo } from 'react'
import { computePool, computeSettlement, computeCounterfactual, computeRateShocks } from '../engine'
import type { PoolResult, SettlementReport, Counterfactual, RateShock } from '../engine'
import { useLoanStore } from '../store/useLoanStore'

export function usePoolResult(): PoolResult {
  const loan = useLoanStore((s) => s.loan)
  const borrowers = useLoanStore((s) => s.borrowers)
  const payments = useLoanStore((s) => s.payments)
  return useMemo(
    () => computePool({ loan, borrowers, payments }),
    [loan, borrowers, payments],
  )
}

/** Counterfactual scenarios + Shapley cost-driver split, memoized on inputs. */
export function useCounterfactual(): Counterfactual {
  const loan = useLoanStore((s) => s.loan)
  const borrowers = useLoanStore((s) => s.borrowers)
  const payments = useLoanStore((s) => s.payments)
  return useMemo(
    () => computeCounterfactual({ loan, borrowers, payments }),
    [loan, borrowers, payments],
  )
}

/** Whole-life interest sensitivity under a set of rate shocks. */
export function useRateShocks(bpsList?: number[]): RateShock[] {
  const loan = useLoanStore((s) => s.loan)
  const borrowers = useLoanStore((s) => s.borrowers)
  const payments = useLoanStore((s) => s.payments)
  return useMemo(
    () => computeRateShocks({ loan, borrowers, payments }, bpsList),
    [loan, borrowers, payments, bpsList],
  )
}

export function useSettlementReport(pool: PoolResult): SettlementReport {
  const borrowers = useLoanStore((s) => s.borrowers)
  const payments = useLoanStore((s) => s.payments)
  const settlements = useLoanStore((s) => s.settlements)
  const asOf = useLoanStore((s) => s.asOf)
  return useMemo(
    () => computeSettlement(pool, borrowers, payments, settlements, asOf),
    [pool, borrowers, payments, settlements, asOf],
  )
}

/** Rows up to the reference date — "what has actually happened so far". */
export function usePoolToDate(pool: PoolResult): PoolResult['rows'] {
  const asOf = useLoanStore((s) => s.asOf)
  return useMemo(() => pool.rows.filter((r) => r.dueDate <= asOf), [pool, asOf])
}
