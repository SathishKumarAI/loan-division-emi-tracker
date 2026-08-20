/**
 * Optional-backend UI: connection status, access token, and save/load of the
 * whole dataset to the server so a second device can pick it up.
 *
 * Owns nothing about the loan — it hands `lib/backup.ts` shapes to `lib/api.ts`
 * and back. With no backend running this renders a one-line "not connected"
 * and the app stays exactly as local-first as it was.
 */
import { useCallback, useEffect, useState } from 'react'
import { useLoanStore } from '../store/useLoanStore'
import { useAuditStore } from '../store/useAuditStore'
import { useUiStore } from '../store/useUiStore'
import { Button, Input, Field, Banner, Tag } from './ui'
import { Section } from './layout'
import {
  backendHealthy,
  getApiToken,
  setApiToken,
  listDatasets,
  saveDataset,
  getDataset,
  deleteDataset,
} from '../lib/api'
import type { BackendHealth, DatasetMeta } from '../lib/api'
import { makeBackup, parseBackup, describeBackup } from '../lib/backup'

/** One id per browser so repeated saves update a row instead of stacking rows. */
const ID_KEY = 'ldt.datasetId'
const datasetId = () => {
  let id = localStorage.getItem(ID_KEY)
  if (!id) {
    id = `ds_${Math.random().toString(36).slice(2, 10)}`
    localStorage.setItem(ID_KEY, id)
  }
  return id
}

export function BackendPanel() {
  const store = useLoanStore()
  const entries = useAuditStore((s) => s.entries)
  const restoreAudit = useAuditStore((s) => s.restore)
  const toast = useUiStore((s) => s.toast)

  const [health, setHealth] = useState<BackendHealth>({ ok: false })
  const [token, setToken] = useState(getApiToken())
  const [name, setName] = useState('My loan')
  const [rows, setRows] = useState<DatasetMeta[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    const h = await backendHealthy()
    setHealth(h)
    if (!h.ok || !h.storageEnabled || !h.authOk) {
      setRows([])
      return
    }
    try {
      setRows(await listDatasets())
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  // Probing the backend is exactly the sanctioned use of an effect: subscribe
  // to an external system and set state when it answers. The lint rule cannot
  // see that every setState here happens after an await.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh()
  }, [refresh])

  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(`${what}: ${msg}`)
    } finally {
      setBusy(false)
    }
  }

  const push = () =>
    run('Save', async () => {
      const file = makeBackup(
        {
          loan: store.loan,
          borrowers: store.borrowers,
          payments: store.payments,
          settlements: store.settlements,
          asOf: store.asOf,
          theme: store.theme,
        },
        entries,
        new Date().toISOString(),
      )
      await saveDataset(datasetId(), name.trim() || 'My loan', file)
      await refresh()
      toast('Saved to the server', 'success')
    })

  const pull = (id: string) =>
    run('Load', async () => {
      const ds = await getDataset(id)
      // Server data is no more trusted than a file off disk — same validation.
      const parsed = parseBackup(JSON.stringify(ds.data))
      if (!parsed.ok) throw new Error(parsed.error)
      store.importData(parsed.backup.data)
      restoreAudit(parsed.backup.audit)
      localStorage.setItem(ID_KEY, id)
      toast(`Loaded "${ds.name}" — ${describeBackup(parsed.backup)}`, 'success')
    })

  const drop = (id: string) =>
    run('Delete', async () => {
      await deleteDataset(id)
      await refresh()
      toast('Removed from the server', 'info')
    })

  const saveToken = () => {
    setApiToken(token.trim())
    void refresh()
  }

  const storageOff = health.ok && !health.storageEnabled
  const needsToken = health.ok && health.storageEnabled && !health.authOk

  return (
    <Section
      title="Sync to a server (optional)"
      hint="Only if you run the backend yourself. The app never sends anything anywhere on its own."
      actions={
        health.ok ? (
          <Tag color={storageOff || needsToken ? 'yellow' : 'green'}>
            {storageOff
              ? 'storage off'
              : needsToken
                ? 'token needed'
                : `connected · AI ${health.aiMode ?? 'off'}`}
          </Tag>
        ) : (
          <Tag color="overlay0">not connected</Tag>
        )
      }
    >
      {!health.ok ? (
        <p className="text-sm text-subtext0">
          No backend on this machine. Everything works without it — use{' '}
          <strong>Download backup</strong> above to move data between devices.
        </p>
      ) : (
        <div className="space-y-5">
          {storageOff && (
            <Banner kind="info">
              This backend is running but has no <code>API_TOKENS</code> set, so it stores nothing.
              That is the safe default — see <code>docs/DEPLOY.md</code>.
            </Banner>
          )}

          {!storageOff && (
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Access token" hint="Issued by whoever runs the backend. Stored in this browser only.">
                <Input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="paste token"
                  autoComplete="off"
                />
              </Field>
              <Button onClick={saveToken}>Use token</Button>
            </div>
          )}

          {storageOff ? null : needsToken ? (
            <Banner kind="warning">
              This backend requires a token before it will list or store anything.
            </Banner>
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Save this loan as">
                  <Input value={name} onChange={(e) => setName(e.target.value)} />
                </Field>
                <Button variant="primary" onClick={push} disabled={busy}>
                  Save to server
                </Button>
              </div>

              {rows.length > 0 && (
                <ul className="divide-y divide-surface0 rounded-lg border border-surface0">
                  {rows.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                      <span className="min-w-0 flex-1 truncate text-text">{r.name}</span>
                      <span className="text-xs text-subtext0">{r.updated_at.slice(0, 16).replace('T', ' ')}</span>
                      <Button variant="ghost" onClick={() => pull(r.id)} disabled={busy}>
                        Load
                      </Button>
                      <Button variant="danger" onClick={() => drop(r.id)} disabled={busy}>
                        Delete
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {error && <Banner kind="error">{error}</Banner>}
        </div>
      )}
    </Section>
  )
}
