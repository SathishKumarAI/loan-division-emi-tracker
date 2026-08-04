/**
 * Parser for a bank "Schedule Details" report (pennApps PFS layout).
 *
 * This is the document that settles arguments: the bank's own installment-by-
 * installment schedule, including rate resets and interest capitalization. We
 * parse it so the engine's output can be diffed against it row by row.
 *
 * Pure and DOM-free — it takes already-extracted text, so it runs under jsdom.
 * The pdf.js text extraction that feeds it lives in `pdfParse.ts` (see the
 * DOMMatrix note in CLAUDE.md).
 *
 * The layout has three quirks that a naive column-slicing parser gets wrong:
 *
 *  1. On a rate-change month the period's interest is split across two lines —
 *     a standalone `Interest Calculated` row for the stub before the change,
 *     plus the `Installment` row after it. The period's true interest is the
 *     sum, and only that sum reconciles with the `Capitalized` amount.
 *  2. Broken-period interest (`BPI Calculated`) accrues before installment 1
 *     and is folded into the first capitalization.
 *  3. Column positions drift between pages, so rows are identified by their
 *     event keyword and read by number sequence, not by character offset.
 *
 * Every derived figure is checked against the report's own Summary block by
 * `checkBankSchedule`; a parse that does not reconcile is reported, not
 * silently trusted.
 */
import type { RateChange, MasterLoan, LoanPhase, Payment } from '../engine'

/** Header block of the report. */
export interface BankScheduleHeader {
  loanReference?: string
  loanStatus?: string
  loanType?: string
  currency?: string
  scheduleMethod?: string
  profitDaysBasis?: string
  branch?: string
  customerCif?: string
  /** The report's stated IRR. Recorded as-is; see checkBankSchedule. */
  irrPct?: number
}

/** A rate reset recorded in the schedule. */
export interface BankRateChange {
  /** ISO date the new rate takes effect. */
  date: string
  fromPct?: number
  toPct: number
  /** Benchmark name, e.g. the bank's published lending rate. */
  benchmark?: string
  /** Spread over the benchmark (negative means a discount). */
  spreadPct?: number
}

export type BankEventKind =
  | 'disbursement'
  | 'bpi'
  | 'interestCalculated'
  | 'installment'
  | 'lumpPayment'
  | 'capitalized'

/** One parsed line of the schedule. */
export interface BankRow {
  /** Installment number, or null for events outside the numbered sequence. */
  installmentNo: number | null
  /** ISO date. */
  date: string
  kind: BankEventKind
  /** Interest the bank calculated for the period. */
  calcInterest: number
  /** Fixed amount actually collected during a grace period. */
  fee: number
  /** Interest actually collected. */
  interest: number
  /** Principal repaid. */
  principal: number
  /** Total collected. */
  total: number
  /** Unpaid interest added to the balance (capitalized rows only). */
  capitalized: number
  /** Balance after the event. */
  endingBalance: number
  raw: string
}

/** The report's own Summary block. */
export interface BankSummary {
  totalInterestScheduled: number
  totalGraceInterestScheduled: number
  totalCapitalizedAmount: number
  totalGrossInterest: number
  totalPayment: number
  totalGraceDays: number
  totalDays: number
}

export interface BankSchedule {
  header: BankScheduleHeader
  rateChanges: BankRateChange[]
  rows: BankRow[]
  summary: BankSummary | null
  disbursement: { date: string; amount: number } | null
  warnings: string[]
}

const MONTHS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
}

/** `07-Mar-2022` → `2022-03-07`. Returns null when the shape doesn't match. */
export function parseBankDate(s: string): string | null {
  const m = /(\d{1,2})-([A-Za-z]{3})-(\d{4})/.exec(s)
  if (!m) return null
  const mm = MONTHS[m[2].toLowerCase()]
  if (!mm) return null
  return `${m[3]}-${mm}-${m[1].padStart(2, '0')}`
}

/** Every `1,234.56`-shaped money figure on a line, in order. */
const moneyOn = (line: string): number[] =>
  (line.match(/-?[\d,]+\.\d{2}/g) ?? []).map((n) => Number(n.replace(/,/g, '')))

/** Page furniture that carries no schedule data. */
const isNoise = (line: string): boolean =>
  /^\s*$/.test(line) ||
  /Printed By|Page \d+ of \d+|Report Generated|Schedule Details|Description :|Ins\. No\.|Schedule Enquiry/.test(
    line,
  )

/** Read `Label : value` out of the header block. */
function readHeader(text: string): BankScheduleHeader {
  const field = (label: string): string | undefined => {
    const re = new RegExp(`${label}\\s*:\\s*([^:\\n]+?)\\s{2,}|${label}\\s*:\\s*([^:\\n]+)$`, 'm')
    const m = re.exec(text)
    return (m?.[1] ?? m?.[2])?.trim()
  }
  const irr = /IRR\s*:\s*([\d.]+)\s*%/.exec(text)
  return {
    loanReference: field('Loan Reference'),
    loanStatus: field('Loan Status'),
    loanType: field('Loan Type'),
    currency: field('Currency'),
    scheduleMethod: field('Schedule Method'),
    profitDaysBasis: field('ProfitDays Basis'),
    branch: field('Branch'),
    customerCif: field('Customer CIF'),
    irrPct: irr ? Number(irr[1]) : undefined,
  }
}

/** Pull the Summary block totals. */
function readSummary(text: string): BankSummary | null {
  if (!/Summary/.test(text)) return null
  const money = (label: string): number => {
    const m = new RegExp(`${label}\\s+([\\d,]+\\.\\d{2})`).exec(text)
    return m ? Number(m[1].replace(/,/g, '')) : 0
  }
  const int = (label: string): number => {
    const m = new RegExp(`${label}\\s+([\\d,]+)\\s*$`, 'm').exec(text)
    return m ? Number(m[1].replace(/,/g, '')) : 0
  }
  return {
    totalInterestScheduled: money('Total Interest Scheduled'),
    totalGraceInterestScheduled: money('Total Grace Interest Scheduled'),
    totalCapitalizedAmount: money('Total Capitalized Amount'),
    totalGrossInterest: money('Total Gross Interest'),
    totalPayment: money('Total Payment'),
    totalGraceDays: int('Total Grace Days'),
    totalDays: int('Total Days'),
  }
}

const blank = (): Omit<BankRow, 'kind' | 'date' | 'raw' | 'installmentNo'> => ({
  calcInterest: 0,
  fee: 0,
  interest: 0,
  principal: 0,
  total: 0,
  capitalized: 0,
  endingBalance: 0,
})

/**
 * Parse the extracted text of a Schedule Details report.
 *
 * Never throws on malformed input — unrecognised lines are collected into
 * `warnings` so a partial parse is still inspectable.
 */
export function parseBankSchedule(text: string): BankSchedule {
  const lines = text.split(/\r?\n/)
  const rows: BankRow[] = []
  const rateChanges: BankRateChange[] = []
  const warnings: string[] = []
  let disbursement: { date: string; amount: number } | null = null

  // Rate lines name the effective rate but not the date; they belong to the
  // most recent dated line above them.
  let lastDate: string | null = null
  let pendingSpread: { benchmark?: string; spreadPct?: number } = {}

  for (const line of lines) {
    if (isNoise(line)) continue

    // The Summary block reuses row keywords ("Total Capitalized Amount"), so
    // stop reading rows once it starts; readSummary handles it separately.
    if (/^\s*Summary\b/.test(line)) break

    const dateOnLine = parseBankDate(line)
    if (dateOnLine) lastDate = dateOnLine

    // `[BENCHMARK,-1.90]10.80%` — captures the spread for the next reset.
    const review = /\[\s*([A-Za-z]+)\s*,\s*(-?[\d.]+)\s*\]\s*([\d.]+)\s*%/.exec(line)
    if (review) {
      pendingSpread = { benchmark: review[1], spreadPct: Number(review[2]) }
      // A "Review Rate" on the disbursement line sets the opening rate.
      if (rateChanges.length === 0 && lastDate) {
        rateChanges.push({
          date: lastDate,
          toPct: Number(review[3]),
          ...pendingSpread,
        })
      }
      continue
    }

    const changed = /Rate Changed from\s+([\d.]+)\s*%\s*to\s+([\d.]+)\s*%/.exec(line)
    if (changed) {
      if (!lastDate) {
        warnings.push(`Rate change with no preceding date: ${line.trim()}`)
        continue
      }
      rateChanges.push({
        date: lastDate,
        fromPct: Number(changed[1]),
        toPct: Number(changed[2]),
        ...pendingSpread,
      })
      continue
    }

    // "New Rate applied…" restates the rate just captured; nothing to add.
    if (/New Rate applied/.test(line)) continue

    const n = moneyOn(line)

    if (/Disbursement/.test(line)) {
      if (!dateOnLine || n.length < 2) {
        warnings.push(`Unreadable disbursement row: ${line.trim()}`)
        continue
      }
      // amount, ending balance
      disbursement = { date: dateOnLine, amount: n[0] }
      rows.push({
        installmentNo: null,
        date: dateOnLine,
        kind: 'disbursement',
        ...blank(),
        principal: n[0],
        total: n[0],
        endingBalance: n[n.length - 1],
        raw: line.trim(),
      })
      continue
    }

    if (/BPI Calculated/.test(line)) {
      // The trailing `:10-Apr-2022` is the period end, not this row's date —
      // take the first date on the line.
      const first = /(\d{1,2}-[A-Za-z]{3}-\d{4})/.exec(line)
      const d = first ? parseBankDate(first[1]) : null
      if (!d || n.length < 1) {
        warnings.push(`Unreadable BPI row: ${line.trim()}`)
        continue
      }
      rows.push({
        installmentNo: null,
        date: d,
        kind: 'bpi',
        ...blank(),
        calcInterest: n[0],
        endingBalance: n.length > 1 ? n[n.length - 1] : 0,
        raw: line.trim(),
      })
      lastDate = d
      continue
    }

    if (/Interest Calculated/.test(line)) {
      if (!dateOnLine || n.length < 1) {
        warnings.push(`Unreadable interest-calculated row: ${line.trim()}`)
        continue
      }
      rows.push({
        installmentNo: null,
        date: dateOnLine,
        kind: 'interestCalculated',
        ...blank(),
        calcInterest: n[0],
        endingBalance: n.length > 1 ? n[n.length - 1] : 0,
        raw: line.trim(),
      })
      continue
    }

    if (/Capitalized/.test(line)) {
      // calcInterest, capitalized amount, ending balance
      if (n.length < 3) {
        warnings.push(`Unreadable capitalized row: ${line.trim()}`)
        continue
      }
      rows.push({
        installmentNo: null,
        date: lastDate ?? '',
        kind: 'capitalized',
        ...blank(),
        calcInterest: n[0],
        capitalized: n[1],
        endingBalance: n[2],
        raw: line.trim(),
      })
      continue
    }

    if (/Installment/.test(line)) {
      if (!dateOnLine) {
        warnings.push(`Installment row with no date: ${line.trim()}`)
        continue
      }
      const insMatch = /^\s*(\d+)\s+\d{1,2}-[A-Za-z]{3}-\d{4}/.exec(line)
      const installmentNo = insMatch ? Number(insMatch[1]) : null
      const row = interpretInstallment(line, n, dateOnLine, installmentNo, warnings)
      if (row) rows.push(row)
      continue
    }
  }

  return {
    header: readHeader(text),
    rateChanges,
    rows,
    summary: readSummary(text),
    disbursement,
    warnings,
  }
}

/**
 * Read an installment row.
 *
 * The column count varies by regime, and the layout gives no reliable offsets,
 * so the shape is inferred from the arithmetic the bank itself must satisfy:
 * during EMI `interest + principal = total`, and during grace `fee = total`.
 * The final installment closes the loan and prints no ending balance.
 */
function interpretInstallment(
  line: string,
  n: number[],
  date: string,
  installmentNo: number | null,
  warnings: string[],
): BankRow | null {
  const base = {
    installmentNo,
    date,
    raw: line.trim(),
  }
  const near = (a: number, b: number) => Math.abs(a - b) < 0.005

  // A row with no installment number is an ad-hoc payment against the loan:
  // calcInterest, principal, total, ending balance.
  if (installmentNo === null) {
    if (n.length < 4) {
      warnings.push(`Unreadable lump-payment row: ${line.trim()}`)
      return null
    }
    return {
      ...base,
      kind: 'lumpPayment',
      ...blank(),
      calcInterest: n[0],
      principal: n[1],
      total: n[2],
      endingBalance: n[3],
    }
  }

  if (n.length >= 5) {
    // calcInterest, interest, principal, total, ending balance
    const [calcInterest, interest, principal, total, endingBalance] = n
    if (!near(interest + principal, total)) {
      warnings.push(
        `Installment ${installmentNo}: interest + principal ≠ total ` +
          `(${interest} + ${principal} ≠ ${total})`,
      )
    }
    return {
      ...base,
      kind: 'installment',
      ...blank(),
      calcInterest,
      interest,
      principal,
      total,
      endingBalance,
    }
  }

  if (n.length === 4) {
    // Either a grace row (calcInterest, fee, total, balance) or the final EMI
    // row, which omits the zero closing balance (calcInterest, interest,
    // principal, total).
    const [a, b, c, d] = n
    if (near(b + c, d)) {
      return {
        ...base,
        kind: 'installment',
        ...blank(),
        calcInterest: a,
        interest: b,
        principal: c,
        total: d,
        endingBalance: 0,
      }
    }
    if (near(b, c)) {
      return {
        ...base,
        kind: 'installment',
        ...blank(),
        calcInterest: a,
        fee: b,
        total: c,
        endingBalance: d,
      }
    }
    warnings.push(`Installment ${installmentNo}: ambiguous 4-column row: ${line.trim()}`)
    return null
  }

  warnings.push(`Installment ${installmentNo}: unexpected column count (${n.length})`)
  return null
}

/**
 * Interest the bank charged for each numbered installment period.
 *
 * Anything that happens mid-period — a rate reset, an unscheduled payment —
 * makes the bank close off interest to that date and start a fresh accrual on
 * the new balance. The period's real interest is therefore the installment row
 * plus every stub printed since the previous installment: standalone
 * `Interest Calculated` rows, the opening broken-period interest, and the
 * interest line on a lump payment. Only that sum reconciles with `Capitalized`.
 */
export function interestByInstallment(s: BankSchedule): Map<number, number> {
  const out = new Map<number, number>()
  let carry = 0
  for (const r of s.rows) {
    if (r.kind === 'bpi' || r.kind === 'interestCalculated' || r.kind === 'lumpPayment') {
      carry += r.calcInterest
      continue
    }
    if (r.kind === 'installment' && r.installmentNo !== null) {
      out.set(r.installmentNo, r.calcInterest + carry)
      carry = 0
    }
  }
  return out
}

/** Convert the parsed resets into the engine's rate timeline. */
export function toRateTimeline(s: BankSchedule): RateChange[] {
  return s.rateChanges.map((rc, i) => ({
    id: `bank_r${i}`,
    effectiveDate: rc.date,
    annualRatePct: rc.toPct,
    note:
      rc.benchmark && rc.spreadPct !== undefined
        ? `${rc.benchmark} ${rc.spreadPct >= 0 ? '+' : ''}${rc.spreadPct}`
        : undefined,
  }))
}

/**
 * Reconcile the parse against the report's own Summary block.
 *
 * Returns a list of problems; empty means the parse is internally consistent
 * with what the bank printed. Never trust a parse that fails this.
 */
export function checkBankSchedule(s: BankSchedule): string[] {
  const problems: string[] = []
  const { summary, disbursement } = s
  if (!summary) return ['No Summary block found — cannot verify the parse.']
  if (!disbursement) problems.push('No disbursement row found.')

  const sum = (pick: (r: BankRow) => number) => s.rows.reduce((a, r) => a + pick(r), 0)
  const near = (a: number, b: number, tol = 1) => Math.abs(a - b) <= tol

  const capitalized = sum((r) => r.capitalized)
  if (!near(capitalized, summary.totalCapitalizedAmount)) {
    problems.push(
      `Capitalized rows total ₹${capitalized.toFixed(2)} but Summary says ` +
        `₹${summary.totalCapitalizedAmount.toFixed(2)}.`,
    )
  }

  const graceCollected = sum((r) => r.fee)
  if (!near(graceCollected, summary.totalGraceInterestScheduled)) {
    problems.push(
      `Grace payments total ₹${graceCollected.toFixed(2)} but Summary says ` +
        `₹${summary.totalGraceInterestScheduled.toFixed(2)}.`,
    )
  }

  const grossParts =
    summary.totalInterestScheduled +
    summary.totalGraceInterestScheduled +
    summary.totalCapitalizedAmount
  if (!near(grossParts, summary.totalGrossInterest)) {
    problems.push(
      `Summary is not self-consistent: interest + grace + capitalized = ` +
        `₹${grossParts.toFixed(2)} ≠ gross ₹${summary.totalGrossInterest.toFixed(2)}.`,
    )
  }

  if (disbursement) {
    const expected = disbursement.amount + summary.totalGrossInterest
    if (!near(expected, summary.totalPayment)) {
      problems.push(
        `Disbursement + gross interest = ₹${expected.toFixed(2)} ≠ total payment ` +
          `₹${summary.totalPayment.toFixed(2)}.`,
      )
    }
  }

  return problems
}

/** One month back from an ISO date, clamping the day to the month end. */
function monthBefore(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const target = new Date(Date.UTC(y, m - 2, 1))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(d, lastDay))
  return target.toISOString().slice(0, 10)
}

/** What `bankScheduleToLoan` produces, ready to load into the store. */
export interface ImportedLoan {
  /** Loan fields to merge over the current master loan. */
  loan: Pick<
    MasterLoan,
    | 'principal'
    | 'startDate'
    | 'tenureMonths'
    | 'interestType'
    | 'dayCount'
    | 'rateTimeline'
    | 'phases'
    | 'roundTo'
    | 'brokenPeriodInterest'
  >
  /** Unscheduled lump payments the bank recorded, as bank-facing prepayments. */
  prepayments: Omit<Payment, 'id' | 'borrowerId'>[]
  /** Human-readable account of what was read, for the review step. */
  facts: {
    disbursedOn: string
    disbursed: number
    installments: number
    graceInstallments: number
    graceFixedPayment: number | null
    emiInstallments: number
    emiAmount: number | null
    brokenPeriodInterest: number
    rateChanges: number
    firstRatePct: number | null
    lastRatePct: number | null
    lumpPayments: number
    totalPayment: number | null
    grossInterest: number | null
  }
}

/**
 * Turn a parsed bank schedule into a loan the engine can run.
 *
 * This is the same reconstruction the reconciliation harness uses to reproduce
 * the bank's schedule to the rupee, made reusable so the UI import produces an
 * identical model. Deriving everything from the document — never from hard-coded
 * numbers — is what keeps the real figures out of the committed code.
 *
 * Returns null when the text is not a recognisable schedule (no disbursement or
 * no installments), so the caller can fall back to the rate-only import.
 */
export function bankScheduleToLoan(s: BankSchedule): ImportedLoan | null {
  const installments = s.rows.filter((r) => r.kind === 'installment' && r.installmentNo !== null)
  if (!s.disbursement || installments.length === 0) return null

  const graceRows = installments.filter((r) => r.fee > 0)
  const emiRows = installments.filter((r) => r.interest > 0)

  // Installment 1 falls one month after the schedule anchor; the anchor is the
  // billing day in the month before it. With no grace rows the loan is EMI from
  // the start, so anchor off the first installment either way.
  const firstInstallmentDate = installments[0].date
  const anchor = monthBefore(firstInstallmentDate)

  const bpi = s.rows.find((r) => r.kind === 'bpi')?.calcInterest ?? 0
  const timeline = toRateTimeline(s)

  const phases: LoanPhase[] = []
  if (graceRows.length > 0) {
    phases.push({
      id: 'grace',
      kind: 'grace',
      startDate: s.disbursement.date,
      fixedPayment: graceRows[0].fee,
      capitalizeShortfall: true,
      note: 'Moratorium — token payment, interest capitalized',
    })
  }
  if (emiRows.length > 0) {
    phases.push({
      id: 'emi',
      kind: 'emi',
      startDate: emiRows[0].date,
      fixedPayment: emiRows[0].total,
      capitalizeShortfall: false,
      note: 'Full EMI',
    })
  }

  const prepayments: Omit<Payment, 'id' | 'borrowerId'>[] = s.rows
    .filter((r) => r.kind === 'lumpPayment' && r.principal > 0)
    .map((r) => ({
      date: r.date,
      amount: r.principal,
      kind: 'prepayment' as const,
      paidTo: 'bank' as const,
      note: 'Lump payment (from bank schedule)',
    }))

  return {
    loan: {
      principal: s.disbursement.amount,
      startDate: anchor,
      tenureMonths: installments.length,
      interestType: 'reducing',
      // 30U/360 collapses to the simple monthly convention for whole periods;
      // the engine prorates rate-change months on a 30/360 basis internally.
      dayCount: 'monthly',
      rateTimeline: timeline,
      phases: phases.length ? phases : undefined,
      roundTo: 'rupee',
      brokenPeriodInterest: bpi || undefined,
    },
    prepayments,
    facts: {
      disbursedOn: s.disbursement.date,
      disbursed: s.disbursement.amount,
      installments: installments.length,
      graceInstallments: graceRows.length,
      graceFixedPayment: graceRows[0]?.fee ?? null,
      emiInstallments: emiRows.length,
      emiAmount: emiRows[0]?.total ?? null,
      brokenPeriodInterest: bpi,
      rateChanges: timeline.length,
      firstRatePct: timeline[0]?.annualRatePct ?? null,
      lastRatePct: timeline[timeline.length - 1]?.annualRatePct ?? null,
      lumpPayments: prepayments.length,
      totalPayment: s.summary?.totalPayment ?? null,
      grossInterest: s.summary?.totalGrossInterest ?? null,
    },
  }
}

/** Headline figures for the cost-of-credit view. */
export function costOfCredit(s: BankSchedule): {
  borrowed: number
  repaid: number
  extra: number
  scheduledInterest: number
  graceInterest: number
  capitalized: number
} | null {
  if (!s.summary || !s.disbursement) return null
  return {
    borrowed: s.disbursement.amount,
    repaid: s.summary.totalPayment,
    extra: s.summary.totalGrossInterest,
    scheduledInterest: s.summary.totalInterestScheduled,
    graceInterest: s.summary.totalGraceInterestScheduled,
    capitalized: s.summary.totalCapitalizedAmount,
  }
}
