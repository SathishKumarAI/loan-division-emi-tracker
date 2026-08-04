import { describe, it, expect } from 'vitest'
import { parseDate, parseRate, rowsFromLines } from './pdfParseCore'

describe('parseDate', () => {
  it('parses ISO', () => expect(parseDate('eff 2024-04-01 rate')).toBe('2024-04-01'))
  it('parses "01 Apr 2024"', () => expect(parseDate('w.e.f 01 Apr 2024')).toBe('2024-04-01'))
  it('parses "April 2024" (day defaults to 01)', () => expect(parseDate('April 2024')).toBe('2024-04-01'))
  it('parses DD/MM/YYYY (Indian order)', () => expect(parseDate('01/04/2024')).toBe('2024-04-01'))
  it('parses DD-MM-YY', () => expect(parseDate('15-02-25')).toBe('2025-02-15'))
  // The form Indian schedule reports actually print, trailing marker and all.
  it('parses "05-Jan-2020[R]"', () => expect(parseDate('05-Jan-2020[R] Disbursement')).toBe('2020-01-05'))
  it('parses "10-Apr-2020"', () => expect(parseDate('1 10-Apr-2020 Installment')).toBe('2020-04-10'))
  it('returns null when no date', () => expect(parseDate('no date here')).toBeNull())
})

describe('parseRate', () => {
  it('parses "8.50%"', () => expect(parseRate('ROI 8.50%')).toBe(8.5))
  it('parses "9.25 p.a."', () => expect(parseRate('rate 9.25 p.a.')).toBe(9.25))
  it('parses "8 %"', () => expect(parseRate('8 %')).toBe(8))
  it('rejects implausible values', () => expect(parseRate('year 2024')).toBeNull())
  it('returns null when no rate', () => expect(parseRate('no rate')).toBeNull())
})

describe('rowsFromLines', () => {
  it('extracts and de-dupes (date, rate) rows, sorted by date', () => {
    const rows = rowsFromLines([
      'Sanctioned w.e.f 01 Apr 2024 ROI 8.50%',
      'header noise without anything useful',
      'Reset 01/02/2025 9.25% p.a.',
      'Duplicate 01-02-2025 9.25%', // same date → ignored
    ])
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ effectiveDate: '2024-04-01', annualRatePct: 8.5 })
    expect(rows[1]).toMatchObject({ effectiveDate: '2025-02-01', annualRatePct: 9.25 })
  })

  // A schedule report dates the row, then prints the rate underneath it. Before
  // the date was carried forward this layout yielded nothing at all, so "Just
  // the rates instead" was dead on exactly the PDFs the full-loan path reads.
  it('attaches a rate printed on the lines below its date', () => {
    // Layout copied from a schedule report; every figure here is synthetic.
    const rows = rowsFromLines([
      '05-Jan-2020[R] Disbursement( Seq : 1) 1,000,000.00',
      'Review Rate [BENCH,-1.00]9.00%',
      'New Rate applied for Schedule with 9.00%.',
      '01-Apr-2020[R] Interest Calculated 7,500.00',
      'Review Rate [ BENCH,-1.00 ]9.50%',
      'Rate Changed from 9.00% to 9.50%.',
    ])
    expect(rows).toEqual([
      expect.objectContaining({ effectiveDate: '2020-01-05', annualRatePct: 9 }),
      expect.objectContaining({ effectiveDate: '2020-04-01', annualRatePct: 9.5 }),
    ])
  })

  it('does not attach a percentage far below the last date', () => {
    const rows = rowsFromLines([
      '05-Jan-2020[R] Disbursement',
      'noise',
      'noise',
      'noise',
      'unrelated 9.99% mentioned much later',
    ])
    expect(rows).toHaveLength(0)
  })
})
