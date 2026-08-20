/**
 * Backup / restore UI. Owns the file picker, the confirm step and the toasts.
 * The file format, its validation and its migrations live in `lib/backup.ts` —
 * this component only moves bytes between that module and the stores.
 */
import { useRef, useState } from 'react'
import { useLoanStore } from '../store/useLoanStore'
import { useAuditStore } from '../store/useAuditStore'
import { useUiStore } from '../store/useUiStore'
import { Button, Banner } from './ui'
import { Section } from './layout'
import { exportJSON } from '../lib/export'
import { makeBackup, parseBackup, backupFilename, describeBackup } from '../lib/backup'
import type { BackupFile } from '../lib/backup'

export function BackupPanel() {
  const loan = useLoanStore((s) => s.loan)
  const borrowers = useLoanStore((s) => s.borrowers)
  const payments = useLoanStore((s) => s.payments)
  const settlements = useLoanStore((s) => s.settlements)
  const asOf = useLoanStore((s) => s.asOf)
  const theme = useLoanStore((s) => s.theme)
  const importData = useLoanStore((s) => s.importData)
  const resetToSeed = useLoanStore((s) => s.resetToSeed)
  const entries = useAuditStore((s) => s.entries)
  const restoreAudit = useAuditStore((s) => s.restore)
  const toast = useUiStore((s) => s.toast)

  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<BackupFile | null>(null)
  const [error, setError] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)

  const download = () => {
    const at = new Date().toISOString()
    const file = makeBackup(
      { loan, borrowers, payments, settlements, asOf, theme },
      entries,
      at,
    )
    exportJSON(file, backupFilename(at))
    toast('Backup downloaded — keep it somewhere that is not this browser', 'success')
  }

  const pick = async (f: File | undefined) => {
    if (!f) return
    setError('')
    setPending(null)
    const result = parseBackup(await f.text())
    if (!result.ok) {
      setError(result.error)
      return
    }
    setPending(result.backup)
  }

  const apply = () => {
    if (!pending) return
    importData(pending.data)
    restoreAudit(pending.audit)
    setPending(null)
    if (fileRef.current) fileRef.current.value = ''
    toast('Backup restored', 'success')
  }

  return (
    <Section
      title="Backup & restore"
      hint="Your data lives in this browser only. Clearing site data deletes it — a backup file is the only copy that survives."
    >
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={download}>Download backup</Button>
        <Button variant="ghost" onClick={() => fileRef.current?.click()}>
          Restore from file…
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          onChange={(e) => void pick(e.target.files?.[0])}
        />
        <p className="text-xs text-subtext0">
          JSON — the loan, the people, every payment and the history.
        </p>
      </div>

      {error && (
        <div className="mt-4">
          <Banner kind="error">Could not restore: {error}</Banner>
        </div>
      )}

      {pending && (
        <div className="mt-4">
          <Banner kind="warning">
            <div className="space-y-3">
              <p>
                This file holds <strong>{describeBackup(pending)}</strong>
                {pending.exportedAt && <> · exported {pending.exportedAt.slice(0, 10)}</>}.
                Restoring replaces everything currently in this browser.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={apply}>Replace my data</Button>
                <Button variant="ghost" onClick={() => setPending(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          </Banner>
        </div>
      )}

      <div className="mt-6 border-t border-surface0 pt-4">
        {confirmReset ? (
          <Banner kind="warning">
            <div className="space-y-3">
              <p>
                This deletes your loan, people and payments and puts the sample loan back. Download
                a backup first if you might want any of it.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={() => {
                    resetToSeed()
                    setConfirmReset(false)
                    toast('Sample loan restored', 'info')
                  }}
                >
                  Delete and start over
                </Button>
                <Button variant="ghost" onClick={() => setConfirmReset(false)}>
                  Keep my data
                </Button>
              </div>
            </div>
          </Banner>
        ) : (
          <button
            onClick={() => setConfirmReset(true)}
            className="text-xs text-subtext0 underline decoration-dotted underline-offset-4 hover:text-text"
          >
            Start over with the sample loan
          </button>
        )}
      </div>
    </Section>
  )
}
