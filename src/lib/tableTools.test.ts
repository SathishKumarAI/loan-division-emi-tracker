import { describe, it, expect } from 'vitest'
import {
  inRange,
  financialYear,
  fyBounds,
  financialYearsIn,
  resolveQuickRange,
  sortRows,
  nextSort,
} from './tableTools'

describe('inRange', () => {
  it('is inclusive of both bounds', () => {
    expect(inRange('2024-04-01', '2024-04-01', '2025-03-31')).toBe(true)
    expect(inRange('2025-03-31', '2024-04-01', '2025-03-31')).toBe(true)
  })
  it('excludes outside the bounds', () => {
    expect(inRange('2024-03-31', '2024-04-01', '2025-03-31')).toBe(false)
    expect(inRange('2025-04-01', '2024-04-01', '2025-03-31')).toBe(false)
  })
  it('treats missing bounds as open-ended', () => {
    expect(inRange('1999-01-01', undefined, '2025-03-31')).toBe(true)
    expect(inRange('2099-01-01', '2024-04-01', undefined)).toBe(true)
    expect(inRange('2050-01-01')).toBe(true)
  })
})

describe('financialYear', () => {
  it('puts April–December in the year that starts the FY', () => {
    expect(financialYear('2024-04-01')).toEqual({ startYear: 2024, label: 'FY 2024–25' })
    expect(financialYear('2024-12-31')).toEqual({ startYear: 2024, label: 'FY 2024–25' })
  })
  it('puts January–March in the previous FY', () => {
    expect(financialYear('2025-03-31')).toEqual({ startYear: 2024, label: 'FY 2024–25' })
    expect(financialYear('2025-01-01')).toEqual({ startYear: 2024, label: 'FY 2024–25' })
  })
})

describe('fyBounds', () => {
  it('spans 1 April to 31 March', () => {
    expect(fyBounds(2024)).toEqual({ from: '2024-04-01', to: '2025-03-31' })
  })
})

describe('financialYearsIn', () => {
  it('lists distinct FYs ascending, mapping Jan–Mar into the prior FY', () => {
    // 2023-01-10 is in FY 2022–23, not FY 2023–24.
    const fys = financialYearsIn(['2022-04-10', '2023-01-10', '2024-06-10', '2022-05-10'])
    expect(fys.map((f) => f.startYear)).toEqual([2022, 2024])
    const withMarch = financialYearsIn(['2023-04-10', '2024-03-31'])
    expect(withMarch.map((f) => f.startYear)).toEqual([2023])
  })
})

describe('resolveQuickRange', () => {
  const asOf = '2026-07-24' // FY 2026–27
  const start = '2022-03-10'

  it('this FY', () => {
    expect(resolveQuickRange('thisFY', asOf, start)).toEqual({ from: '2026-04-01', to: '2027-03-31' })
  })
  it('last FY', () => {
    expect(resolveQuickRange('lastFY', asOf, start)).toEqual({ from: '2025-04-01', to: '2026-03-31' })
  })
  it('YTD runs from the FY start to today', () => {
    expect(resolveQuickRange('ytd', asOf, start)).toEqual({ from: '2026-04-01', to: asOf })
  })
  it('since start', () => {
    expect(resolveQuickRange('sinceStart', asOf, start)).toEqual({ from: start, to: asOf })
  })
  it('next 12 months', () => {
    expect(resolveQuickRange('next12', asOf, start)).toEqual({ from: asOf, to: '2027-07-24' })
  })
  it('last 12 months', () => {
    expect(resolveQuickRange('last12', asOf, start)).toEqual({ from: '2025-07-24', to: asOf })
  })
  it('all is open-ended', () => {
    expect(resolveQuickRange('all', asOf, start)).toEqual({ from: '', to: '' })
  })
})

describe('sortRows', () => {
  const data = [
    { d: '2024-03-01', n: 30 },
    { d: '2024-01-01', n: 10 },
    { d: '2024-02-01', n: 20 },
  ]
  it('sorts ascending by a string key (ISO dates chronological)', () => {
    expect(sortRows(data, (r) => r.d, 'asc').map((r) => r.n)).toEqual([10, 20, 30])
  })
  it('sorts descending by a numeric key', () => {
    expect(sortRows(data, (r) => r.n, 'desc').map((r) => r.n)).toEqual([30, 20, 10])
  })
  it('is stable for equal keys', () => {
    const ties = [
      { k: 1, id: 'a' },
      { k: 1, id: 'b' },
      { k: 1, id: 'c' },
    ]
    expect(sortRows(ties, (r) => r.k, 'asc').map((r) => r.id)).toEqual(['a', 'b', 'c'])
  })
  it('does not mutate the input', () => {
    const copy = [...data]
    sortRows(data, (r) => r.n, 'asc')
    expect(data).toEqual(copy)
  })
})

describe('nextSort', () => {
  it('starts ascending on a new column', () => {
    expect(nextSort(null, 'date')).toEqual({ key: 'date', dir: 'asc' })
    expect(nextSort({ key: 'amount', dir: 'desc' }, 'date')).toEqual({ key: 'date', dir: 'asc' })
  })
  it('flips direction on the same column', () => {
    expect(nextSort({ key: 'date', dir: 'asc' }, 'date')).toEqual({ key: 'date', dir: 'desc' })
    expect(nextSort({ key: 'date', dir: 'desc' }, 'date')).toEqual({ key: 'date', dir: 'asc' })
  })
})
