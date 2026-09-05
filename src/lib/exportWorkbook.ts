/**
 * The whole app as one readable Excel workbook.
 *
 * Two halves, deliberately split: `workbookSheets()` is pure — it decides what
 * every sheet contains and is unit-tested — and `writeWorkbook()` is the thin
 * part that dynamic-imports SheetJS and turns those specs into a file.
 *
 * Readability here means Excel doing the work: real number cells with Indian
 * currency formats (not pre-formatted strings nobody can sum), real date cells
 * that sort, per-column widths, and an autofilter on every header row. Cell
 * *styling* — bold, fills — is a SheetJS Pro feature, so it is absent rather
 * than faked.
 */
import type {
  Borrower,
  FiscalYear,
  LoanResult,
  MasterLoan,
  Payment,
  Schedule,
  Settlement,
} from '../engine'
import { activeAnnualRate } from '../engine'
import { buildLedger, withRunningToBank } from './ledger'

export type CellFmt = 'text' | 'int' | 'num' | 'money' | 'pct' | 'date'

/** A value, or a value overriding its column's format — summary sheets need that. */
export type Cell = string | number | null | { v: string | number; fmt: CellFmt }

export interface SheetSpec {
  name: string
  head: string[]
  /** One format per column; drives both the number format and the width. */
  fmts: CellFmt[]
  rows: Cell[][]
  /** Appended below the data — a totals line. */
  foot?: Cell[]
}

/**
 * `#,##,##0.00` is the Indian lakh/crore grouping: Excel repeats the leftmost
 * separator, giving 12,34,567.00 rather than 1,234,567.00.
 */
const NUMFMT: Record<CellFmt, string | undefined> = {
  text: undefined,
  int: '#,##0',
  num: '#,##0.00',
  money: '"₹"#,##,##0.00',
  pct: '0.00"%"',
  date: 'dd-mmm-yyyy',
}

const WIDTH: Record<CellFmt, number> = { text: 20, int: 11, num: 13, money: 16, pct: 9, date: 12 }

const valueOf = (c: Cell) => (c !== null && typeof c === 'object' ? c.v : c)
const fmtOf = (c: Cell, col: CellFmt): CellFmt =>
  c !== null && typeof c === 'object' ? c.fmt : col

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** Local midnight, so the serial Excel stores is the date the user typed. */
const isoToDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m ?? 1) - 1, d ?? 1)
}

/** Excel rejects []:*?/\ in sheet names and truncates past 31 characters. */
export const sheetName = (raw: string, taken: Set<string> = new Set()) => {
  let name = raw.replace(/[[\]:*?/\\]/g, '-').slice(0, 31) || 'Sheet'
  if (taken.has(name)) {
    for (let n = 2; ; n++) {
      const candidate = `${name.slice(0, 30 - String(n).length)} ${n}`
      if (!taken.has(candidate)) {
        name = candidate
        break
      }
    }
  }
  taken.add(name)
  return name
}

const SCHEDULE_HEAD = [
  'Installment',
  'Due date',
  'Rate %',
  'Opening balance',
  'EMI',
  'Interest',
  'Principal',
  'Closing balance',
  'Note',
]
const SCHEDULE_FMTS: CellFmt[] = [
  'int',
  'date',
  'pct',
  'money',
  'money',
  'money',
  'money',
  'money',
  'text',
]

/** One amortization schedule as a sheet, with a totals line under it. */
export function scheduleSheet(schedule: Schedule, name: string): SheetSpec {
  return {
    name,
    head: SCHEDULE_HEAD,
    fmts: SCHEDULE_FMTS,
    rows: schedule.rows.map((r) => [
      r.index,
      r.dueDate,
      r.annualRatePct,
      r.openingBalance,
      r.emi,
      r.interest,
      r.principal,
      r.closingBalance,
      [r.rateChanged ? 'rate change' : '', r.isFinal ? 'final residual' : '']
        .filter(Boolean)
        .join(', '),
    ]),
    foot: [
      'TOTAL',
      null,
      null,
      null,
      schedule.totalPaid,
      schedule.totalInterest,
      schedule.principal,
      null,
      `${schedule.actualTenureMonths} installments`,
    ],
  }
}

export interface WorkbookInput {
  loan: MasterLoan
  borrowers: Borrower[]
  payments: Payment[]
  settlements: Settlement[]
  asOf: string
  result: LoanResult
  years: FiscalYear[]
}

/** Every sheet of the full export, in reading order. Pure. */
export function workbookSheets(input: WorkbookInput): SheetSpec[] {
  const { loan, borrowers, payments, settlements, asOf, result, years } = input
  const nameOf = (id: string) => borrowers.find((b) => b.id === id)?.name ?? id
  const taken = new Set<string>()
  const sheets: SheetSpec[] = []

  const m = (v: number): Cell => ({ v, fmt: 'money' })
  const t = (v: string | number): Cell => ({ v, fmt: 'text' })

  sheets.push({
    name: sheetName('Summary', taken),
    head: ['Item', 'Value'],
    fmts: ['text', 'text'],
    rows: [
      ['Reference date (as of)', { v: asOf, fmt: 'date' }],
      ['Sanctioned principal', m(loan.principal)],
      ['Disbursement date', { v: loan.startDate, fmt: 'date' }],
      ['Tenure (months)', { v: loan.tenureMonths, fmt: 'int' }],
      ['Installments actually scheduled', { v: result.consolidated.actualTenureMonths, fmt: 'int' }],
      ['Interest method', t(`${loan.interestType} / ${loan.dayCount}`)],
      ['Division basis', t(loan.allocationMode)],
      ['Rate-reset strategy', t(loan.resetStrategy)],
      [
        'Rate in force on the reference date',
        {
          v: activeAnnualRate(loan.rateTimeline, asOf, loan.rateTimeline[0]?.annualRatePct ?? 0),
          fmt: 'pct',
        },
      ],
      ['First EMI (everyone together)', m(result.consolidated.firstEmi)],
      ['Total interest over the tenure', m(result.consolidated.totalInterest)],
      ['Total payable over the tenure', m(result.consolidated.totalPaid)],
      ['Principal repaid so far', m(result.totals.principalRepaid)],
      ['Interest paid so far', m(result.totals.interestPaid)],
      ['Outstanding on the reference date', m(result.totals.outstanding)],
      ['Allocation gap (should be zero)', m(result.allocation.gap)],
      ['Rounding drift vs one undivided loan', m(result.reconciliation.drift)],
      ['People sharing this loan', { v: borrowers.length, fmt: 'int' }],
      ['Movements recorded', { v: payments.length + settlements.length, fmt: 'int' }],
    ],
  })

  sheets.push({
    name: sheetName('People', taken),
    head: [
      'Person',
      'Allocation input',
      'Share of principal',
      'Share %',
      'First EMI',
      'Interest over tenure',
      'Total payable',
      'Installments',
      'Starts',
      'Contact',
    ],
    fmts: ['text', 'num', 'money', 'pct', 'money', 'money', 'money', 'int', 'date', 'text'],
    rows: result.borrowers.map(({ borrower: b, allocatedPrincipal, schedule }) => [
      b.name,
      b.allocation,
      allocatedPrincipal,
      loan.principal ? (allocatedPrincipal / loan.principal) * 100 : 0,
      schedule.firstEmi,
      schedule.totalInterest,
      schedule.totalPaid,
      schedule.actualTenureMonths,
      b.startDate ?? loan.startDate,
      b.contact ?? '',
    ]),
    foot: [
      'TOTAL',
      null,
      result.allocation.totalAllocated,
      null,
      null,
      result.borrowers.reduce((n, b) => n + b.schedule.totalInterest, 0),
      result.borrowers.reduce((n, b) => n + b.schedule.totalPaid, 0),
      null,
      null,
      null,
    ],
  })

  sheets.push({
    name: sheetName('Rate timeline', taken),
    head: ['Effective from', 'Annual rate', 'Note'],
    fmts: ['date', 'pct', 'text'],
    rows: loan.rateTimeline
      .slice()
      .sort((a, b) => (a.effectiveDate < b.effectiveDate ? -1 : 1))
      .map((r) => [r.effectiveDate, r.annualRatePct, r.note ?? '']),
  })

  const ledger = withRunningToBank(buildLedger(borrowers, payments, settlements))
  sheets.push({
    name: sheetName('Timeline', taken),
    head: [
      'Date',
      'From',
      'To',
      'Type',
      'Amount',
      'Reaches the bank',
      'Cumulative to bank',
      'Reference',
      'Note',
    ],
    fmts: ['date', 'text', 'text', 'text', 'money', 'text', 'money', 'text', 'text'],
    rows: ledger.map((e) => [
      e.date,
      e.from,
      e.to,
      e.kind,
      e.amount,
      e.reachesBank ? 'yes' : 'no',
      e.cumulative,
      e.ref ?? '',
      e.note ?? '',
    ]),
    foot: [
      'TOTAL',
      null,
      null,
      `${ledger.length} movements`,
      ledger.reduce((n, e) => n + e.amount, 0),
      null,
      ledger[ledger.length - 1]?.cumulative ?? 0,
      null,
      null,
    ],
  })

  const people = borrowers.map((b) => b.id)
  sheets.push({
    name: sheetName('Financial years', taken),
    head: [
      'Financial year',
      'From',
      'To',
      'Installments',
      'Interest charged',
      'Interest capitalized',
      'Interest paid',
      'Principal repaid',
      'Closing balance',
      ...people.flatMap((id) => [
        `${nameOf(id)} - interest paid`,
        `${nameOf(id)} - principal repaid`,
      ]),
    ],
    fmts: [
      'text',
      'date',
      'date',
      'int',
      'money',
      'money',
      'money',
      'money',
      'money',
      ...people.flatMap((): CellFmt[] => ['money', 'money']),
    ],
    rows: years.map((y) => [
      y.label,
      y.startDate,
      y.endDate,
      y.installments,
      y.interestCharged,
      y.interestCapitalized,
      y.interestPaid,
      y.principalRepaid,
      y.closingBalance,
      ...people.flatMap((id) => {
        const p = y.perBorrower.find((b) => b.borrowerId === id)
        return [p?.interestPaid ?? 0, p?.principalRepaid ?? 0]
      }),
    ]),
    foot: [
      'ALL YEARS',
      null,
      null,
      years.reduce((n, y) => n + y.installments, 0),
      years.reduce((n, y) => n + y.interestCharged, 0),
      years.reduce((n, y) => n + y.interestCapitalized, 0),
      years.reduce((n, y) => n + y.interestPaid, 0),
      years.reduce((n, y) => n + y.principalRepaid, 0),
      null,
      ...people.flatMap((id) => [
        years.reduce(
          (n, y) => n + (y.perBorrower.find((b) => b.borrowerId === id)?.interestPaid ?? 0),
          0,
        ),
        years.reduce(
          (n, y) => n + (y.perBorrower.find((b) => b.borrowerId === id)?.principalRepaid ?? 0),
          0,
        ),
      ]),
    ],
  })

  // 80E is claimed by whoever paid the interest, so capitalized interest is out
  // — `interestPaid` already carries that subtraction.
  sheets.push({
    name: sheetName('Section 80E', taken),
    head: ['Financial year', ...borrowers.map((b) => b.name), 'Total'],
    fmts: ['text', ...borrowers.map((): CellFmt => 'money'), 'money'],
    rows: years.map((y) => [
      y.label,
      ...borrowers.map((b) => y.perBorrower.find((p) => p.borrowerId === b.id)?.interestPaid ?? 0),
      y.interestPaid,
    ]),
    foot: [
      'ALL YEARS',
      ...borrowers.map((b) =>
        years.reduce(
          (n, y) => n + (y.perBorrower.find((p) => p.borrowerId === b.id)?.interestPaid ?? 0),
          0,
        ),
      ),
      years.reduce((n, y) => n + y.interestPaid, 0),
    ],
  })

  sheets.push(scheduleSheet(result.consolidated, sheetName('Schedule - everyone', taken)))
  for (const { borrower: b, schedule } of result.borrowers) {
    sheets.push(scheduleSheet(schedule, sheetName(`Schedule - ${b.name}`, taken)))
  }

  return sheets
}

/**
 * Sheet specs into a SheetJS workbook. Takes the module rather than importing
 * it so the test can drive this without the browser download path.
 */
export function buildWorkbook(XLSX: typeof import('xlsx'), sheets: SheetSpec[]) {
  const wb = XLSX.utils.book_new()
  for (const spec of sheets) {
    const body = [...spec.rows, ...(spec.foot ? [spec.foot] : [])]
    // A label in a money or date column ("TOTAL") keeps its column's width but
    // not its number format — handing SheetJS a Date built from "TOTAL" writes
    // an Invalid Date and the file will not open.
    const cells = body.map((row) =>
      row.map((cell, i) => {
        const fmt = fmtOf(cell, spec.fmts[i] ?? 'text')
        const raw = valueOf(cell)
        if (raw === null || raw === '') return { v: null, z: undefined }
        if (fmt === 'date') {
          return typeof raw === 'string' && ISO_DATE.test(raw)
            ? { v: isoToDate(raw), z: NUMFMT.date }
            : { v: raw, z: undefined }
        }
        return { v: raw, z: typeof raw === 'number' ? NUMFMT[fmt] : undefined }
      }),
    )
    const ws = XLSX.utils.aoa_to_sheet(
      [spec.head, ...cells.map((row) => row.map((c) => c.v))],
      { cellDates: true },
    )
    cells.forEach((row, r) => {
      row.forEach((cell, c) => {
        const ref = XLSX.utils.encode_cell({ r: r + 1, c })
        if (cell.z && ws[ref]) ws[ref].z = cell.z
      })
    })
    ws['!cols'] = spec.fmts.map((f, i) => ({
      wch: Math.max(WIDTH[f], (spec.head[i]?.length ?? 0) + 2),
    }))
    ws['!autofilter'] = {
      ref: XLSX.utils.encode_range({
        s: { r: 0, c: 0 },
        e: { r: spec.rows.length, c: Math.max(spec.head.length - 1, 0) },
      }),
    }
    XLSX.utils.book_append_sheet(wb, ws, spec.name)
  }
  return wb
}

/** Turn sheet specs into an .xlsx and hand it to the browser. */
export async function writeWorkbook(sheets: SheetSpec[], filename: string) {
  const XLSX = await import('xlsx')
  XLSX.writeFile(buildWorkbook(XLSX, sheets), `${filename}.xlsx`)
}

/** Everything the app knows, one workbook. */
export const exportWorkbookXLSX = (input: WorkbookInput, filename: string) =>
  writeWorkbook(workbookSheets(input), filename)
