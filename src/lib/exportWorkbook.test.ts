/**
 * The workbook is the figure people hand to an accountant, so the sheets have
 * to agree with the engine and Excel has to accept the file. Both are checked
 * here: totals against the computed schedule, and the names against Excel's
 * 31-character / illegal-character rules.
 */
import { describe, it, expect } from 'vitest'
import { computePool, poolAsLoanResult, byFiscalYear } from '../engine'
import type { Payment, Settlement } from '../engine'
import { seedLoan, seedBorrowers } from '../store/useLoanStore'
import * as XLSX from 'xlsx'
import { workbookSheets, sheetName, scheduleSheet, buildWorkbook } from './exportWorkbook'

const asOf = '2026-04-01'
const payments: Payment[] = [
  { id: 'p1', borrowerId: seedBorrowers[0].id, date: '2025-02-10', amount: 30000, kind: 'regular', paidTo: 'bank' },
  { id: 'p2', borrowerId: seedBorrowers[1].id, date: '2025-03-10', amount: 20000, kind: 'missed', paidTo: 'bank' },
]
const settlements: Settlement[] = [
  {
    id: 's1',
    fromBorrowerId: seedBorrowers[1].id,
    toBorrowerId: seedBorrowers[0].id,
    date: '2025-03-15',
    amount: 5000,
  },
]

const build = () => {
  const pool = computePool({ loan: seedLoan, borrowers: seedBorrowers, payments })
  const result = poolAsLoanResult(pool, seedLoan, seedBorrowers, asOf)
  return workbookSheets({
    loan: seedLoan,
    borrowers: seedBorrowers,
    payments,
    settlements,
    asOf,
    result,
    years: byFiscalYear(pool),
  })
}

const sheetBy = (name: string) => build().find((s) => s.name === name)!

describe('sheetName', () => {
  it('strips the characters Excel rejects and truncates to 31', () => {
    const name = sheetName('Schedule: A/B [draft] *very* long person name here')
    expect(name).toHaveLength(31)
    expect(name).not.toMatch(/[[\]:*?/\\]/)
  })

  it('never hands Excel two sheets with the same name', () => {
    const taken = new Set<string>()
    const a = sheetName('Schedule - Asha', taken)
    const b = sheetName('Schedule - Asha', taken)
    expect(b).not.toBe(a)
    expect(b.length).toBeLessThanOrEqual(31)
  })
})

describe('workbookSheets', () => {
  it('names every sheet legally and uniquely', () => {
    const names = build().map((s) => s.name)
    expect(new Set(names).size).toBe(names.length)
    for (const n of names) {
      expect(n.length).toBeLessThanOrEqual(31)
      expect(n).not.toMatch(/[[\]:*?/\\]/)
    }
  })

  it('gives every row exactly one cell per column', () => {
    for (const s of build()) {
      expect(s.fmts).toHaveLength(s.head.length)
      for (const row of [...s.rows, ...(s.foot ? [s.foot] : [])]) {
        expect(row).toHaveLength(s.head.length)
      }
    }
  })

  it('carries one schedule sheet per person plus the consolidated one', () => {
    const schedules = build().filter((s) => s.name.startsWith('Schedule - '))
    expect(schedules).toHaveLength(seedBorrowers.length + 1)
  })

  it('totals the schedule to the engine figures, not to a re-added column', () => {
    const pool = computePool({ loan: seedLoan, borrowers: seedBorrowers, payments })
    const result = poolAsLoanResult(pool, seedLoan, seedBorrowers, asOf)
    const sheet = scheduleSheet(result.consolidated, 'S')
    expect(sheet.rows).toHaveLength(result.consolidated.rows.length)
    expect(sheet.foot?.[5]).toBe(result.consolidated.totalInterest)
    expect(sheet.foot?.[6]).toBe(result.consolidated.principal)
  })

  it('counts only money that reached the bank in the running total', () => {
    const timeline = sheetBy('Timeline')
    // Three movements: one real payment, one missed, one reimbursement. Only
    // the first reduces the loan, so the cumulative column stops at 30000.
    expect(timeline.rows).toHaveLength(3)
    expect(timeline.foot?.[6]).toBe(30000)
    expect(timeline.foot?.[4]).toBe(55000)
  })

  it('adds the per-person 80E columns up to the year total', () => {
    const sheet = sheetBy('Section 80E')
    for (const row of sheet.rows) {
      const perPerson = row.slice(1, -1) as number[]
      const total = row[row.length - 1] as number
      expect(perPerson.reduce((a, b) => a + b, 0)).toBeCloseTo(total, 2)
    }
  })
})

describe('the file Excel actually opens', () => {
  const wb = buildWorkbook(XLSX, build())
  const roundTripped = XLSX.read(XLSX.write(wb, { type: 'array', bookType: 'xlsx', cellStyles: true }), {
    cellStyles: true,
    cellDates: true,
  })

  it('keeps every sheet', () => {
    expect(roundTripped.SheetNames).toEqual(wb.SheetNames)
  })

  it('writes money as a number in rupee format, not as text', () => {
    const ws = roundTripped.Sheets['Schedule - everyone']
    const emi = ws.E2
    expect(emi.t).toBe('n')
    expect(emi.z).toContain('₹')
  })

  it('writes due dates as dates, so sorting and filtering work', () => {
    const due = roundTripped.Sheets['Schedule - everyone'].B2
    expect(due.t === 'd' || due.t === 'n').toBe(true)
    expect(due.z).toBe('dd-mmm-yyyy')
  })

  it('sets column widths and a header filter on every sheet', () => {
    for (const name of roundTripped.SheetNames) {
      const ws = roundTripped.Sheets[name]
      expect(ws['!cols']?.length).toBeGreaterThan(0)
      expect(ws['!autofilter']).toBeTruthy()
    }
  })
})
