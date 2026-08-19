/**
 * Domain model for the loan-division engine.
 *
 * One master loan is borrowed from a bank and split among several people.
 * Each person repays their share on an EMI (reducing-balance) basis, under a
 * shared variable interest-rate timeline. Everything the engine produces is
 * derived purely from these inputs so the UI can show the math.
 */

/** How the master principal is divided across people. */
export type AllocationMode = 'amount' | 'percent' | 'shares'

/** Interest accrual method. */
export type InterestType = 'reducing' | 'flat'

/** Day-count convention for reducing-balance interest. */
export type DayCount = 'monthly' | 'daily365'

/**
 * Rounding granularity for each period's money figures.
 * Indian retail banks commonly post whole rupees on the statement; the engine
 * defaults to paise. Set `rupee` when reconciling against such a schedule.
 */
export type RoundTo = 'paise' | 'rupee'

/**
 * What happens to a person's schedule when the rate changes mid-tenure.
 * - TENURE: keep EMI, extend/shorten the number of installments (Indian default)
 * - EMI: keep the tenure, recompute the EMI on the outstanding balance
 * - COMBINATION: extend tenure up to a cap, then raise EMI if the cap is hit
 */
export type ResetStrategy = 'TENURE' | 'EMI' | 'COMBINATION'

/** One entry in the variable-rate timeline. */
export interface RateChange {
  id: string
  /** ISO date (YYYY-MM-DD) this annual rate becomes effective. */
  effectiveDate: string
  /** Annual interest rate, percent (e.g. 8.5). */
  annualRatePct: number
  /** Optional note (e.g. "RBI repo +25bps", parsed from PDF). */
  note?: string
}

/** A person sharing the master loan. */
export interface Borrower {
  id: string
  name: string
  contact?: string
  /**
   * Allocation value, interpreted per the loan's allocationMode:
   * exact rupee amount, a percentage, or a number of shares.
   */
  allocation: number
  /**
   * This allocation is a fact the user entered, not a derived number.
   * Rebalancing leaves locked rows exactly as they are and moves the others
   * instead, so typing a share never gets silently overwritten by a rescale.
   */
  locked?: boolean
  /** Optional per-person disbursement date; falls back to the master start. */
  startDate?: string
  /** Optional per-person tenure override (months). */
  tenureMonthsOverride?: number
}

/** A recorded real payment / event against a person's share. */
export type PaymentKind =
  | 'regular'
  | 'partial'
  | 'prepayment'
  | 'foreclosure'
  | 'missed'

export interface Payment {
  id: string
  borrowerId: string
  date: string
  amount: number
  kind: PaymentKind
  /** For prepayment: how to apply the surplus. */
  applyAs?: ResetStrategy
  note?: string
  /**
   * Where the money actually went. `'bank'` means it hit the loan account; a
   * borrower id means it was a reimbursement routed through that person, who
   * paid the bank on everyone's behalf. Absent is treated as `'bank'` so
   * payments recorded before this field existed keep their meaning.
   */
  paidTo?: 'bank' | string
  /** Bank/UPI reference (UTR, transaction id) for auditability. */
  ref?: string
}

/**
 * A person-to-person reimbursement.
 *
 * When one borrower services the whole bank installment, the others owe them
 * their share. Settlements record those transfers so the app can show who is
 * ahead and who is behind. They never touch the loan balance — only the
 * position between people.
 */
export interface Settlement {
  id: string
  fromBorrowerId: string
  toBorrowerId: string
  date: string
  amount: number
  note?: string
  /** Bank/UPI reference (UTR, transaction id). */
  ref?: string
}

/**
 * A repayment regime covering a contiguous run of installments.
 *
 * Real loans switch regimes mid-life: a moratorium where only a token amount is
 * paid and the unpaid interest is capitalized, followed by full EMI. Phases make
 * that explicit instead of hiding it in the rate timeline.
 */
export interface LoanPhase {
  id: string
  kind: 'grace' | 'emi'
  /** ISO date this phase takes effect. */
  startDate: string
  /**
   * grace: the fixed amount actually paid each period.
   * emi:   the contractual installment, or null to let the engine solve for it.
   */
  fixedPayment: number | null
  /**
   * grace only — interest not covered by `fixedPayment` is added to the
   * principal. This is deliberate negative amortization and is allowed ONLY
   * here; `amortize()` still blocks it outright.
   */
  capitalizeShortfall: boolean
  note?: string
}

/** The master loan configuration. */
export interface MasterLoan {
  principal: number
  startDate: string
  tenureMonths: number
  /** Frequency is monthly for now; kept for future extension. */
  frequency: 'monthly'
  interestType: InterestType
  dayCount: DayCount
  allocationMode: AllocationMode
  /** Default reset strategy applied to every rate change. */
  resetStrategy: ResetStrategy
  /** Cap on total installments for the COMBINATION strategy. */
  maxTenureMonths: number
  rateTimeline: RateChange[]
  /**
   * Repayment regimes in date order. Only the pool engine reads these; when
   * absent the loan behaves exactly as before (single EMI regime throughout).
   */
  phases?: LoanPhase[]
  /** Period rounding granularity. Absent means `'paise'`. */
  roundTo?: RoundTo
  /**
   * Interest accrued between disbursement and the first installment anchor.
   *
   * A loan disbursed on the 7th but billed on the 10th accrues three stub days
   * the regular monthly cycle does not cover. Banks bill that separately (often
   * labelled broken-period interest) and fold it into the first installment.
   * Omitting it makes every later balance drift low.
   */
  brokenPeriodInterest?: number
}

/** One row of an amortization schedule — an accountant's worksheet line. */
export interface ScheduleRow {
  index: number
  dueDate: string
  /** Annual rate active for this period (percent). */
  annualRatePct: number
  monthlyRatePct: number
  openingBalance: number
  emi: number
  interest: number
  principal: number
  closingBalance: number
  /** True when the rate changed at this row (reset event). */
  rateChanged: boolean
  /** True for the final, residual-adjusted installment. */
  isFinal: boolean
  /** Cumulative interest and principal paid through this row. */
  cumulativeInterest: number
  cumulativePrincipal: number
}

/** Per-period audit trace — the inputs and steps behind one row. */
export interface RowTrace {
  index: number
  formula: string
  steps: string[]
}

/** A computed amortization schedule plus its rollups. */
export interface Schedule {
  rows: ScheduleRow[]
  traces: RowTrace[]
  principal: number
  totalInterest: number
  totalPaid: number
  /** Installment count actually used (may differ from requested tenure). */
  actualTenureMonths: number
  /** First installment EMI. */
  firstEmi: number
  /** Index (1-based) where cumulative principal first exceeds interest. */
  crossoverIndex: number | null
  warnings: string[]
}

/** Per-person result. */
export interface BorrowerResult {
  borrower: Borrower
  allocatedPrincipal: number
  schedule: Schedule
}

/** Allocation reconciliation against the master principal. */
export interface AllocationReport {
  allocations: { borrowerId: string; amount: number }[]
  totalAllocated: number
  masterPrincipal: number
  /** master − allocated; non-zero is a gap to warn about. */
  gap: number
  ok: boolean
}

/** Top-level computed result for the whole divided loan. */
export interface LoanResult {
  allocation: AllocationReport
  borrowers: BorrowerResult[]
  /** Consolidated schedule = sum of all per-person rows by installment. */
  consolidated: Schedule
  totals: {
    borrowed: number
    repaid: number
    principalRepaid: number
    interestPaid: number
    outstanding: number
    blendedCurrentRatePct: number
  }
  /**
   * Does the split add up? Both figures are the payment-free baseline: this
   * checks the division and its rounding, not repayment history, which moves
   * the two models apart for real reasons.
   */
  reconciliation: {
    /** Reference schedule treating the whole loan as one. */
    referenceTotalInterest: number
    sumOfPersonsInterest: number
    /** Absolute drift between the two (rounding residue). */
    drift: number
    ok: boolean
  }
  warnings: string[]
}

/* ------------------------------------------------------------------------- *
 * Pooled division — one bank balance, interest re-divided across people.
 *
 * The bank charges interest on a single outstanding balance. That charge is
 * split across the borrowers in proportion to what each of them still owes at
 * the start of the period, so whoever repays faster carries less of the future
 * interest. This is a different model from `LoanResult`, where each person runs
 * an independent sub-loan; both are kept because both are legitimate.
 * ------------------------------------------------------------------------- */

/** One borrower's slice of a single pooled period. */
export interface PoolShare {
  borrowerId: string
  openingBalance: number
  /** This person's share of the pool's opening balance, percent. */
  sharePct: number
  /** Pro-rata slice of the pool's interest for the period. */
  interest: number
  /** What this person actually paid towards the period. */
  paid: number
  /** Principal repaid (0 while interest is being capitalized). */
  principal: number
  /** Interest not covered by `paid`, added to this person's balance. */
  capitalized: number
  closingBalance: number
}

/** One pooled period — what the bank charged, and how it divided. */
export interface PoolRow {
  index: number
  dueDate: string
  phaseKind: 'grace' | 'emi'
  annualRatePct: number
  monthlyRatePct: number
  openingBalance: number
  interest: number
  /** Total actually paid this period, across everyone plus any lump sums. */
  payment: number
  /** Net principal reduction; 0 while the balance is growing. */
  principal: number
  capitalized: number
  closingBalance: number
  rateChanged: boolean
  isFinal: boolean
  cumulativeInterest: number
  cumulativePrincipal: number
  cumulativeCapitalized: number
  shares: PoolShare[]
}

/** Lifetime totals for one person under the pooled model. */
export interface PoolBorrowerTotals {
  borrowerId: string
  /** Share of the original disbursement. */
  openingPrincipal: number
  /** Interest charged to this person across the whole schedule. */
  interestBorne: number
  capitalized: number
  principalRepaid: number
  paid: number
  outstanding: number
}

/**
 * One person's position part-way through the loan, as at a reference date.
 *
 * `PoolBorrowerTotals` covers the whole schedule — what this loan will have
 * cost them by the end. This is the same figures cut at a date: what has
 * actually been charged and repaid so far.
 */
export interface PoolBorrowerToDate {
  borrowerId: string
  /** Their share of the original disbursement. */
  openingPrincipal: number
  /** Interest charged to them on rows due on or before the reference date. */
  interestToDate: number
  /** Of that interest, the part added to their balance rather than paid off. */
  capitalizedToDate: number
  /** Principal they have repaid so far. */
  principalRepaid: number
  /** Total attributed to them by the schedule so far (interest + principal). */
  paid: number
  /** What they still owe as at the reference date. */
  outstanding: number
}

/** Top-level result of the pooled simulation. */
export interface PoolResult {
  rows: PoolRow[]
  traces: RowTrace[]
  disbursed: number
  /** Highest the balance ever reached, and when — the capitalization peak. */
  peakBalance: number
  peakBalanceDate: string
  totalInterest: number
  totalCapitalized: number
  totalPaid: number
  actualTenureMonths: number
  perBorrower: PoolBorrowerTotals[]
  reconciliation: {
    /** Per-person balances sum to the pool balance on every row. */
    sharesSumToPool: boolean
    /** Largest absolute drift seen on any row (rounding residue). */
    maxRowDrift: number
    ok: boolean
  }
  warnings: string[]
}
