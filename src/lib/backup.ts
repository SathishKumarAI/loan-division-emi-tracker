/**
 * Backup file format, validation and migration.
 *
 * The app is local-first: everything lives in this browser's localStorage, so
 * clearing site data takes the loan with it. A backup file is the only way out
 * and the only way back. This module owns the file's shape and the checks an
 * untrusted file must pass before it is allowed to replace live data.
 *
 * Owns: the format, validation, migration between format versions.
 * Does not own: reading/writing the store, downloading, file pickers — that is
 * `components/BackupPanel.tsx`. Nothing here touches the DOM, so it is testable.
 */
import type { PersistedState } from '../store/useLoanStore'
import type { AuditEntry } from '../store/useAuditStore'

export const BACKUP_FORMAT = 'loan-division-tracker/backup'

/**
 * Bump when the shape of `data` changes in a way an older file cannot satisfy,
 * and add a step to `MIGRATIONS`. A file from the future is refused rather than
 * guessed at — importing a shape we don't understand loses data silently.
 */
export const BACKUP_VERSION = 1

export interface BackupFile {
  format: typeof BACKUP_FORMAT
  version: number
  /** ISO datetime the file was written. */
  exportedAt: string
  data: PersistedState
  /** Audit trail is part of the record; absent in hand-made files. */
  audit: AuditEntry[]
}

export type ParseResult =
  | { ok: true; backup: BackupFile }
  | { ok: false; error: string }

/** Wrap live state into a file. `exportedAt` is passed in so this stays pure. */
export function makeBackup(
  data: PersistedState,
  audit: AuditEntry[],
  exportedAt: string,
): BackupFile {
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt, data, audit }
}

/** `loan-backup-2026-08-20.json` — sortable, and unique enough per day. */
export function backupFilename(exportedAt: string): string {
  return `loan-backup-${exportedAt.slice(0, 10)}`
}

/**
 * Migration steps, keyed by the version they upgrade *from*. v1 is current, so
 * the table is empty; it exists so the next format change is a one-line add
 * rather than a rewrite of `parseBackup`.
 */
const MIGRATIONS: Record<number, (b: BackupFile) => BackupFile> = {}

function migrate(b: BackupFile): BackupFile {
  let out = b
  while (out.version < BACKUP_VERSION) {
    const step = MIGRATIONS[out.version]
    if (!step) throw new Error(`no migration from format v${out.version}`)
    out = step(out)
  }
  return out
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * Validate the parts the engine will crash on or, worse, quietly miscompute
 * with. Not a full schema check: unknown extra fields are kept (a backup from a
 * newer minor build should still restore), but every field the schedule is
 * built from must be present and the right type.
 */
function validateState(v: unknown): string | null {
  if (!isObj(v)) return 'no loan data in the file'
  const loan = v.loan
  if (!isObj(loan)) return 'the file has no loan'
  if (!isFiniteNum(loan.principal) || loan.principal <= 0) return 'loan principal is missing or not a number'
  if (typeof loan.startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(loan.startDate))
    return 'loan start date is missing or not a date'
  if (!isFiniteNum(loan.tenureMonths) || loan.tenureMonths <= 0) return 'loan tenure is missing or not a number'
  if (!Array.isArray(loan.rateTimeline)) return 'the loan has no rate timeline'

  if (!Array.isArray(v.borrowers) || v.borrowers.length === 0) return 'the file has no people'
  for (const b of v.borrowers) {
    if (!isObj(b) || typeof b.id !== 'string' || typeof b.name !== 'string')
      return 'a person in the file has no id or name'
    if (!isFiniteNum(b.allocation)) return `allocation for "${String(b.name)}" is not a number`
  }

  if (!Array.isArray(v.payments)) return 'the file has no payments list'
  if (v.settlements !== undefined && !Array.isArray(v.settlements))
    return 'the settlements in the file are not a list'
  return null
}

/**
 * Parse a file the user picked off disk. Lenient about where it came from — a
 * wrapped backup, or a bare state dump from the older JSON export — strict
 * about what the data must contain.
 */
export function parseBackup(text: string): ParseResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'that file is not JSON' }
  }
  if (!isObj(raw)) return { ok: false, error: 'that file is not a backup' }

  // A bare `PersistedState` (the old "export JSON" output) has no envelope.
  const wrapped = raw.format === BACKUP_FORMAT
  if (!wrapped && !isObj(raw.loan)) {
    return { ok: false, error: 'that file is not a Loan Division Tracker backup' }
  }

  const version = wrapped ? raw.version : BACKUP_VERSION
  if (!isFiniteNum(version)) return { ok: false, error: 'the backup has no format version' }
  if (version > BACKUP_VERSION) {
    return {
      ok: false,
      error: `this backup was written by a newer version of the app (format v${version}); update the app first`,
    }
  }

  const data = (wrapped ? raw.data : raw) as unknown
  const problem = validateState(data)
  if (problem) return { ok: false, error: problem }

  const state = data as PersistedState
  const candidate: BackupFile = {
    format: BACKUP_FORMAT,
    version,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
    // `settlements` is optional on the type; normalise so callers never branch.
    data: { ...state, settlements: state.settlements ?? [] },
    audit: Array.isArray(raw.audit) ? (raw.audit as AuditEntry[]) : [],
  }

  try {
    return { ok: true, backup: migrate(candidate) }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'the backup could not be migrated' }
  }
}

/** One line the user can check before overwriting what they have. */
export function describeBackup(b: BackupFile): string {
  const { borrowers, payments, settlements } = b.data
  const bits = [
    `${borrowers.length} ${borrowers.length === 1 ? 'person' : 'people'}`,
    `${payments.length} ${payments.length === 1 ? 'payment' : 'payments'}`,
  ]
  if (settlements?.length) bits.push(`${settlements.length} settlements`)
  if (b.audit.length) bits.push(`${b.audit.length} history entries`)
  return bits.join(' · ')
}
