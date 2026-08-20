/**
 * Application state — the master loan, borrowers, payments, and UI prefs.
 * Persisted to localStorage so a refresh keeps your data; exportable as JSON.
 * No financial math lives here — derived numbers come from `computeLoan`.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { convertAllocations, balanceAllocations } from '../engine'
import type {
  MasterLoan,
  Borrower,
  Payment,
  RateChange,
  Settlement,
  LoanPhase,
  AllocationMode,
  InterestType,
  DayCount,
  ResetStrategy,
} from '../engine'

const uid = (() => {
  let n = 0
  return (p: string) => `${p}_${(++n).toString(36)}_${Math.floor(performance.now())}`
})()

/**
 * Realistic seed: a ₹50L home loan split 3 ways with two rate resets.
 * Exported because `lib/sampleData.ts` compares live state against it to decide
 * whether the user is still looking at the demo — first-run guidance depends on
 * telling the sample apart from a real loan.
 */
export const seedLoan: MasterLoan = {
  principal: 5000000,
  startDate: '2024-04-01',
  tenureMonths: 240,
  frequency: 'monthly',
  interestType: 'reducing',
  dayCount: 'monthly',
  allocationMode: 'percent',
  resetStrategy: 'TENURE',
  maxTenureMonths: 360,
  rateTimeline: [
    { id: 'r0', effectiveDate: '2024-04-01', annualRatePct: 8.5, note: 'Initial sanctioned rate' },
    { id: 'r1', effectiveDate: '2025-02-01', annualRatePct: 9.25, note: 'Repo hike +75bps' },
    { id: 'r2', effectiveDate: '2026-01-01', annualRatePct: 8.75, note: 'Repo cut −50bps' },
  ],
}

export const seedBorrowers: Borrower[] = [
  { id: 'b_asha', name: 'Asha', contact: 'asha@example.com', allocation: 50 },
  { id: 'b_bala', name: 'Bala', contact: 'bala@example.com', allocation: 30 },
  { id: 'b_chitra', name: 'Chitra', contact: 'chitra@example.com', allocation: 20 },
]

export interface PersistedState {
  loan: MasterLoan
  borrowers: Borrower[]
  payments: Payment[]
  /**
   * Reimbursements between borrowers. Optional so datasets exported before
   * settlements existed still import cleanly.
   */
  settlements?: Settlement[]
  /** Reference date for "paid to date" rollups (ISO). */
  asOf: string
  theme: 'light' | 'dark'
}

export interface LoanStore extends PersistedState {
  // loan setup
  setLoanField: <K extends keyof MasterLoan>(k: K, v: MasterLoan[K]) => void
  setAllocationMode: (m: AllocationMode) => void
  /**
   * Make the allocations sum to the control total again by moving only the
   * unlocked rows. With nothing locked this is a proportional rescale; with
   * rows locked it is the repair that does not overwrite what was typed.
   */
  balanceUnlocked: () => void
  /** Pin or release one person's allocation. */
  toggleBorrowerLock: (id: string) => void
  setInterestType: (t: InterestType) => void
  setDayCount: (d: DayCount) => void
  setResetStrategy: (s: ResetStrategy) => void
  // rate timeline
  addRateChange: (rc?: Partial<RateChange>) => void
  updateRateChange: (id: string, patch: Partial<RateChange>) => void
  removeRateChange: (id: string) => void
  replaceRateTimeline: (rows: RateChange[]) => void
  // repayment phases (moratorium / full EMI)
  addPhase: (p?: Partial<LoanPhase>) => void
  updatePhase: (id: string, patch: Partial<LoanPhase>) => void
  removePhase: (id: string) => void
  // borrowers
  addBorrower: (b?: Partial<Borrower>) => void
  updateBorrower: (id: string, patch: Partial<Borrower>) => void
  removeBorrower: (id: string) => void
  /** Re-insert a previously removed borrower (undo support). */
  restoreBorrower: (b: Borrower, index: number) => void
  // payments
  addPayment: (p: Omit<Payment, 'id'>) => void
  updatePayment: (id: string, patch: Partial<Payment>) => void
  removePayment: (id: string) => void
  // settlements between borrowers
  settlements: Settlement[]
  addSettlement: (s: Omit<Settlement, 'id'>) => void
  updateSettlement: (id: string, patch: Partial<Settlement>) => void
  removeSettlement: (id: string) => void
  // misc
  setAsOf: (iso: string) => void
  toggleTheme: () => void
  importData: (data: PersistedState) => void
  /**
   * Load a loan parsed from a bank schedule: merge the loan fields, replace any
   * previously bank-imported lump payments, and keep the current people. Each
   * lump is attributed to the borrower given (the person who fronted it).
   */
  loadBankLoan: (
    loanPatch: Partial<MasterLoan>,
    prepayments: Omit<Payment, 'id' | 'borrowerId'>[],
    fronterId: string,
  ) => void
  resetToSeed: () => void
}

// Honor the OS colour-scheme on first ever load (before any stored preference).
const prefersDark =
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-color-scheme: dark)').matches

// `settlements` is optional on PersistedState so older exports import cleanly,
// but the live store always has the array.
const initial: PersistedState & { settlements: Settlement[] } = {
  loan: seedLoan,
  borrowers: seedBorrowers,
  payments: [],
  settlements: [],
  asOf: '2026-06-18',
  theme: prefersDark ? 'dark' : 'light',
}

export const useLoanStore = create<LoanStore>()(
  persist(
    (set) => ({
      ...initial,

      setLoanField: (k, v) => set((s) => ({ loan: { ...s.loan, [k]: v } })),
      // Convert the numbers into the new unit, otherwise "50%" silently becomes
      // "₹50" and the allocation stops covering the principal.
      setAllocationMode: (m) =>
        set((s) => {
          const values = convertAllocations(s.borrowers, s.loan.principal, s.loan.allocationMode, m)
          return {
            loan: { ...s.loan, allocationMode: m },
            borrowers: s.borrowers.map((b, i) => ({ ...b, allocation: values[i] })),
          }
        }),
      balanceUnlocked: () =>
        set((s) => {
          const r = balanceAllocations(
            s.borrowers,
            s.loan.principal,
            s.loan.allocationMode,
            s.loan.roundTo,
          )
          // A refusal (all locked / locked over budget / shares mode) leaves the
          // data alone; the page reads the same result to explain why.
          if (!r.ok) return {}
          return { borrowers: s.borrowers.map((b, i) => ({ ...b, allocation: r.values[i] })) }
        }),
      toggleBorrowerLock: (id) =>
        set((s) => ({
          borrowers: s.borrowers.map((b) => (b.id === id ? { ...b, locked: !b.locked } : b)),
        })),
      setInterestType: (t) => set((s) => ({ loan: { ...s.loan, interestType: t } })),
      setDayCount: (d) => set((s) => ({ loan: { ...s.loan, dayCount: d } })),
      setResetStrategy: (st) => set((s) => ({ loan: { ...s.loan, resetStrategy: st } })),

      addRateChange: (rc) =>
        set((s) => ({
          loan: {
            ...s.loan,
            rateTimeline: [
              ...s.loan.rateTimeline,
              {
                id: uid('r'),
                effectiveDate: rc?.effectiveDate ?? s.loan.startDate,
                annualRatePct: rc?.annualRatePct ?? 9,
                note: rc?.note,
              },
            ].sort((a, b) => (a.effectiveDate < b.effectiveDate ? -1 : 1)),
          },
        })),
      updateRateChange: (id, patch) =>
        set((s) => ({
          loan: {
            ...s.loan,
            rateTimeline: s.loan.rateTimeline
              .map((r) => (r.id === id ? { ...r, ...patch } : r))
              .sort((a, b) => (a.effectiveDate < b.effectiveDate ? -1 : 1)),
          },
        })),
      removeRateChange: (id) =>
        set((s) => ({
          loan: { ...s.loan, rateTimeline: s.loan.rateTimeline.filter((r) => r.id !== id) },
        })),
      replaceRateTimeline: (rows) =>
        set((s) => ({ loan: { ...s.loan, rateTimeline: rows } })),

      // Phases are kept sorted by date because the pool engine reads them in
      // order to decide which regime a period falls under.
      addPhase: (p) =>
        set((s) => ({
          loan: {
            ...s.loan,
            phases: [
              ...(s.loan.phases ?? []),
              {
                id: uid('ph'),
                kind: p?.kind ?? 'emi',
                startDate: p?.startDate ?? s.loan.startDate,
                fixedPayment: p?.fixedPayment ?? null,
                capitalizeShortfall: p?.capitalizeShortfall ?? p?.kind === 'grace',
                note: p?.note,
              },
            ].sort((a, b) => (a.startDate < b.startDate ? -1 : 1)),
          },
        })),
      updatePhase: (id, patch) =>
        set((s) => ({
          loan: {
            ...s.loan,
            phases: (s.loan.phases ?? [])
              .map((p) => (p.id === id ? { ...p, ...patch } : p))
              .sort((a, b) => (a.startDate < b.startDate ? -1 : 1)),
          },
        })),
      removePhase: (id) =>
        set((s) => ({
          loan: { ...s.loan, phases: (s.loan.phases ?? []).filter((p) => p.id !== id) },
        })),

      addBorrower: (b) =>
        set((s) => ({
          borrowers: [
            ...s.borrowers,
            {
              id: uid('b'),
              name: b?.name ?? `Person ${s.borrowers.length + 1}`,
              contact: b?.contact,
              allocation: b?.allocation ?? 0,
              startDate: b?.startDate,
              tenureMonthsOverride: b?.tenureMonthsOverride,
            },
          ],
        })),
      updateBorrower: (id, patch) =>
        set((s) => ({
          borrowers: s.borrowers.map((b) => (b.id === id ? { ...b, ...patch } : b)),
        })),
      removeBorrower: (id) =>
        set((s) => ({
          borrowers: s.borrowers.filter((b) => b.id !== id),
          // Drop reimbursements on either side of the departing person, and any
          // payment that was routed through them. A payment whose `paidTo` is a
          // person who no longer exists never reaches the bank and never
          // settles — it would sit in the ledger as money in limbo.
          payments: s.payments.filter((p) => p.borrowerId !== id && p.paidTo !== id),
          settlements: s.settlements.filter(
            (x) => x.fromBorrowerId !== id && x.toBorrowerId !== id,
          ),
        })),
      restoreBorrower: (b, index) =>
        set((s) => {
          const next = [...s.borrowers]
          next.splice(Math.min(index, next.length), 0, b)
          return { borrowers: next }
        }),

      addPayment: (p) =>
        set((s) => ({
          // Default to the bank so a payment recorded without a destination
          // still means what it always meant.
          payments: [...s.payments, { paidTo: 'bank' as const, ...p, id: uid('p') }],
        })),
      updatePayment: (id, patch) =>
        set((s) => ({
          payments: s.payments.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        })),
      removePayment: (id) => set((s) => ({ payments: s.payments.filter((p) => p.id !== id) })),

      addSettlement: (st) =>
        set((s) => ({ settlements: [...s.settlements, { ...st, id: uid('st') }] })),
      updateSettlement: (id, patch) =>
        set((s) => ({
          settlements: s.settlements.map((x) => (x.id === id ? { ...x, ...patch } : x)),
        })),
      removeSettlement: (id) =>
        set((s) => ({ settlements: s.settlements.filter((x) => x.id !== id) })),

      setAsOf: (iso) => set({ asOf: iso }),
      toggleTheme: () => set((s) => ({ theme: s.theme === 'light' ? 'dark' : 'light' })),
      // Datasets exported before settlements existed have no such field.
      importData: (data) => set({ ...data, settlements: data.settlements ?? [] }),

      loadBankLoan: (loanPatch, prepayments, fronterId) =>
        set((s) => {
          // Drop any lump payments a previous bank import added, so re-importing
          // does not stack duplicates; keep everything the user entered by hand.
          const IMPORT_NOTE = 'Lump payment (from bank schedule)'
          const kept = s.payments.filter((p) => p.note !== IMPORT_NOTE)
          const added: Payment[] = prepayments.map((p) => ({
            ...p,
            id: uid('imp'),
            borrowerId: fronterId,
            // The note lets the next import find and replace these.
            note: p.note ?? IMPORT_NOTE,
          }))
          return {
            loan: { ...s.loan, ...loanPatch },
            payments: [...kept, ...added],
          }
        }),
      resetToSeed: () => set({ ...initial }),
    }),
    {
      name: 'loan-division-tracker',
      // Older persisted state predates settlements; rehydrate it as empty
      // rather than leaving the array undefined.
      merge: (persisted, current) => ({
        ...current,
        ...(persisted as Partial<LoanStore>),
        settlements: (persisted as Partial<LoanStore>)?.settlements ?? [],
      }),
    },
  ),
)
