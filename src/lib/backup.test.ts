/**
 * Backup round-trip and rejection tests. Restore overwrites everything the user
 * has, so each test here is named for the loss it prevents.
 */
import { describe, it, expect } from 'vitest'
import {
  makeBackup,
  parseBackup,
  backupFilename,
  describeBackup,
  BACKUP_FORMAT,
  BACKUP_VERSION,
} from './backup'
import type { PersistedState } from '../store/useLoanStore'

const state: PersistedState = {
  loan: {
    principal: 1000000,
    startDate: '2025-01-01',
    tenureMonths: 60,
    frequency: 'monthly',
    interestType: 'reducing',
    dayCount: 'monthly',
    allocationMode: 'percent',
    resetStrategy: 'TENURE',
    maxTenureMonths: 120,
    rateTimeline: [{ id: 'r0', effectiveDate: '2025-01-01', annualRatePct: 9 }],
  },
  borrowers: [
    { id: 'b1', name: 'A', allocation: 60 },
    { id: 'b2', name: 'B', allocation: 40 },
  ],
  payments: [
    { id: 'p1', borrowerId: 'b1', date: '2025-02-01', amount: 5000, kind: 'regular', paidTo: 'bank' },
  ],
  settlements: [],
  asOf: '2026-01-01',
  theme: 'light',
}

const write = (s: PersistedState = state) =>
  JSON.stringify(makeBackup(s, [{ ts: '2026-01-01T00:00:00Z', field: 'principal', detail: 'set' }], '2026-08-20T10:00:00Z'))

describe('backup round trip', () => {
  it('restores every field it exported', () => {
    const r = parseBackup(write())
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.backup.data).toEqual(state)
    expect(r.backup.audit).toHaveLength(1)
    expect(r.backup.format).toBe(BACKUP_FORMAT)
    expect(r.backup.version).toBe(BACKUP_VERSION)
  })

  it('names the file by the day it was exported', () => {
    expect(backupFilename('2026-08-20T10:00:00Z')).toBe('loan-backup-2026-08-20')
  })

  it('summarises what a file holds before it is applied', () => {
    const r = parseBackup(write())
    if (!r.ok) throw new Error(r.error)
    expect(describeBackup(r.backup)).toBe('2 people · 1 payment · 1 history entries')
  })

  it('accepts a bare state dump from the older JSON export', () => {
    const r = parseBackup(JSON.stringify(state))
    expect(r.ok).toBe(true)
  })

  it('fills in settlements missing from a pre-settlement export', () => {
    const older: Record<string, unknown> = JSON.parse(JSON.stringify(state))
    delete older.settlements
    const r = parseBackup(JSON.stringify(older))
    if (!r.ok) throw new Error(r.error)
    expect(r.backup.data.settlements).toEqual([])
  })
})

describe('backup rejection — each of these would silently destroy data', () => {
  const bad = (mutate: (s: Record<string, unknown>) => void, match: RegExp) => {
    const s = JSON.parse(JSON.stringify(state)) as Record<string, unknown>
    mutate(s)
    const r = parseBackup(JSON.stringify(s))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(match)
  }

  it('refuses a file that is not JSON', () => {
    const r = parseBackup('<html>nope</html>')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/not JSON/)
  })

  it('refuses JSON from some other app', () => {
    const r = parseBackup(JSON.stringify({ hello: 'world' }))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/not a Loan Division Tracker backup/)
  })

  it('refuses a format version this build cannot read', () => {
    const r = parseBackup(
      JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION + 1, data: state, audit: [] }),
    )
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/newer version/)
  })

  it('refuses a principal that is not a positive number', () => {
    bad((s) => ((s.loan as Record<string, unknown>).principal = '10 lakh'), /principal/)
    bad((s) => ((s.loan as Record<string, unknown>).principal = 0), /principal/)
  })

  it('refuses a missing start date', () => {
    bad((s) => delete (s.loan as Record<string, unknown>).startDate, /start date/)
  })

  it('refuses a loan with no rate timeline', () => {
    bad((s) => delete (s.loan as Record<string, unknown>).rateTimeline, /rate timeline/)
  })

  it('refuses a person whose allocation is not a number', () => {
    bad((s) => ((s.borrowers as Record<string, unknown>[])[1].allocation = null), /allocation for "B"/)
  })

  it('refuses a file with no people', () => {
    bad((s) => (s.borrowers = []), /no people/)
  })

  it('refuses payments that are not a list', () => {
    bad((s) => (s.payments = { p1: {} }), /payments list/)
  })
})
