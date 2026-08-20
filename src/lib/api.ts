/**
 * Thin client for the optional backend (server-side storage + Claude PDF
 * analysis). The app is local-first: every call is guarded, and callers fall
 * back to local behaviour when the backend is absent. Base URL is build-time
 * configurable via VITE_API_URL (defaults to the compose backend on :8000).
 */
const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8000'

/**
 * Access token for a backend that has `API_TOKENS` configured. Kept in
 * localStorage rather than the loan store: it is a credential, it is per
 * browser, and it must never travel inside an exported backup file.
 * A build-time `VITE_API_TOKEN` is the fallback for a single-tenant self-host.
 */
const TOKEN_KEY = 'ldt.apiToken'

export function getApiToken(): string {
  if (typeof localStorage === 'undefined') return ''
  return localStorage.getItem(TOKEN_KEY) ?? (import.meta.env.VITE_API_TOKEN as string | undefined) ?? ''
}

export function setApiToken(token: string): void {
  if (typeof localStorage === 'undefined') return
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

/** Bearer header when a token is set; nothing when the backend is open. */
function auth(extra: HeadersInit = {}): HeadersInit {
  const t = getApiToken()
  return t ? { ...extra, Authorization: `Bearer ${t}` } : extra
}

/** 401/403 mean "your token", not "the server broke" — say which. */
async function fail(r: Response, what: string): Promise<never> {
  if (r.status === 401 || r.status === 403) throw new Error('backend rejected the access token')
  if (r.status === 429) throw new Error('rate limit reached — try again later')
  const detail = await r.json().catch(() => ({}))
  throw new Error(detail.detail ?? `${what} failed (${r.status})`)
}

export interface AiValidation {
  level: 'info' | 'warning' | 'error'
  message: string
}
export interface AiConventions {
  interestType: string
  dayCount: string
  prepaymentCharges: string
  penalty: string
}
export interface PdfAnalysis {
  finding_id: string
  file_name: string
  pages: number
  ai_mode: string
  timeline: { effectiveDate: string; annualRatePct: number; note?: string }[]
  conventions: AiConventions
  validation: AiValidation[]
  summary: string
}

export interface BackendHealth {
  ok: boolean
  aiMode?: string
  /** Server-side storage is configured (the backend has tokens). */
  storageEnabled?: boolean
  /** True when a token is set and the backend accepted it. */
  authOk?: boolean
}

/** Is the backend reachable? Resolves false on any error (offline / static-only). */
export async function backendHealthy(timeoutMs = 1500): Promise<BackendHealth> {
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), timeoutMs)
    // `/api/health` is deliberately unauthenticated, but we send the token so
    // one round trip answers both "is it up?" and "is my token good?".
    const r = await fetch(`${BASE}/api/health`, { signal: ctrl.signal, headers: auth() })
    clearTimeout(t)
    if (!r.ok) return { ok: false }
    const j = await r.json()
    return { ok: true, aiMode: j.ai_mode, storageEnabled: j.storage_enabled, authOk: j.auth_ok }
  } catch {
    return { ok: false }
  }
}

export async function analyzePdf(file: File): Promise<PdfAnalysis> {
  const form = new FormData()
  form.append('file', file)
  const r = await fetch(`${BASE}/api/pdf/analyze`, { method: 'POST', body: form, headers: auth() })
  if (!r.ok) return fail(r, 'analysis')
  return r.json()
}

// --- dataset storage ---
export interface DatasetMeta {
  id: string
  name: string
  updated_at: string
}

export async function listDatasets(): Promise<DatasetMeta[]> {
  const r = await fetch(`${BASE}/api/datasets`, { headers: auth() })
  if (!r.ok) return fail(r, 'list')
  return r.json()
}

export async function saveDataset(id: string, name: string, data: unknown): Promise<DatasetMeta> {
  const r = await fetch(`${BASE}/api/datasets/${id}`, {
    method: 'PUT',
    headers: auth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ name, data }),
  })
  if (!r.ok) return fail(r, 'save')
  return r.json()
}

export async function getDataset(id: string): Promise<{ id: string; name: string; data: unknown }> {
  const r = await fetch(`${BASE}/api/datasets/${id}`, { headers: auth() })
  if (!r.ok) return fail(r, 'get')
  return r.json()
}

export async function deleteDataset(id: string): Promise<void> {
  const r = await fetch(`${BASE}/api/datasets/${id}`, { method: 'DELETE', headers: auth() })
  if (!r.ok) await fail(r, 'delete')
}
