# CLAUDE.md — Loan Division Tracker

Project memo for future Claude Code sessions. Read this first to continue work.

## What this is
Browser-based React app managing **one bank loan divided among several people**, each repaying their
share on **reducing-balance EMI** under a **shared variable interest-rate timeline**. Every figure is
auditable ("show the math" worksheet). Local-first; an **optional backend** adds server-side storage
and **Claude-powered PDF validation**.

Repo: https://github.com/SathishKumarAI/loan-division-tracker (public). Branch: `main`.

## Locked conventions (don't re-litigate)
- Currency **INR ₹ (en-IN)**, lakh/crore, monthly installments.
- Rate reset default **extend tenure first**, raise EMI only at the tenure cap; **negative amortization blocked**.
- **Monthly reducing balance** default (daily/365 + flat also supported).
- **Shared disbursement date**, optional per-person override.
- AI: **Claude CLI** (host subscription) default; Anthropic API via `AI_MODE` switch. Storage: **backend SQLite on a volume**. PDF sent as **text + page images**.

## Architecture (the one rule that matters)
**All money math lives in the pure, unit-tested engine `src/engine/` — the UI never computes inline.**
That's what makes numbers auditable and the engine testable. UI imports computed results only.

```
src/
  engine/      pure calc core (decimal.js, ROUND_HALF_UP). See engine/README.md.
               emi · amortize (variable-rate, prepayments) · flat · allocation ·
               prepayment · loan (computeLoan: per-person + consolidated + rollups + reconcile)
  store/       Zustand: useLoanStore (persisted data), useUiStore (tabs/toasts/palette,
               ephemeral), useAuditStore (persisted audit log)
  lib/         useLoanResult (memoized computeLoan) · format · export (dynamic-imported
               xlsx/jspdf) · pdfParse(+Core) · scenarios · milestones · api (backend client,
               bearer token) · backup (backup-file format, validation, migrations — pure)
  components/  ui primitives · KpiCard · charts · ScheduleTable (table + mobile cards) ·
               Toasts · CommandPalette · Milestones · ErrorBoundary ·
               BackupPanel / BackendPanel (composed by pages/Data)
  pages/       Dashboard · Story(Explain) · Schedule · Division · Insights · Scenarios ·
               Closure · Compare · People · Ledger · Settlement · Payments ·
               LoanSetup · Import · Data · Reports · History · Docs(renders docs/math via marked)
               (all lazy-loaded in App.tsx; nav model in lib/nav.ts feeds sidebar + ⌘K)
backend/       FastAPI: db.py (SQLite datasets+findings, every query owner-scoped) ·
               auth.py (bearer tokens → owner hash; no tokens = storage OFF, 503) ·
               limits.py (per-owner AI rate limit) · pdf.py (PyMuPDF text+PNGs) ·
               ai.py (Claude CLI / Anthropic API) · main.py (routes) · tests/ (pytest)
```

Stack: React 19 + TS + Vite · Tailwind v4 (Catppuccin Latte/Mocha) · Zustand · Recharts ·
decimal.js · SheetJS + jsPDF (lazy) · pdf.js · Vitest. Backend: FastAPI + PyMuPDF + SQLite.

## Run
```bash
npm install && npm run dev      # http://localhost:5173
npm test                        # 303 Vitest tests (engine + pdf parsers + doc examples + backup)
npm run build                   # tsc -b && vite build (also emits the service worker)
python -m pytest backend/tests -q   # 14 backend tests (auth, ownership, limits, migration)

docker compose up -d --build    # web http://localhost:8090  + backend 127.0.0.1:8000
```
CI (`.github/workflows/ci.yml`) runs exactly these on every push.
- AI backend defaults to `AI_MODE=claude_cli`, reusing the host `~/.claude` login (mounted read-only).
  For the API: copy `.env.example`→`.env`, set `AI_MODE=anthropic_api` + `ANTHROPIC_API_KEY`.
- App is **local-first**: with the backend off, Import falls back to the in-browser regex parser and
  storage stays in localStorage.

## Shipping shape (decided, don't re-litigate)
- The **product is the static app**: no accounts, no server, nothing uploaded. Storing loan data
  server-side makes you a DPDP data fiduciary and buys the user nothing a backup file doesn't.
  `docs/PRODUCT.md` (positioning, who it's for, how it could pay) · `docs/DEPLOY.md` (how to ship).
- The backend is a **self-host option**, not part of the product. It **fails closed**: no
  `API_TOKENS` → data routes 503. Never "open by default", and never trust the peer IP to decide —
  behind Docker or a proxy every request looks local.
- **`AI_MODE=claude_cli` cannot run on a server** — it reuses a host `~/.claude` login.

## Gotchas
- **Ports:** 8080/8081 on this host are taken by the `bujo` stack — web uses **8090**.
- Tailwind v4: a `@theme` colour named `base` collides with the `text-base` font-size utility — use
  the `text-oncolor` token for light-on-primary text (see `src/index.css`).
- pdf.js pulls in DOMMatrix/canvas (absent in jsdom) — pure PDF parsers live in `pdfParseCore.ts`
  (DOM-free, tested) split from `pdfParse.ts`.
- `xlsx` is the official SheetJS CDN tarball, not the vulnerable npm package.
- Vite scripts can't use `Date.now()`/`Math.random()` in workflow contexts (n/a here, just FYI).
- Deletes are deny-listed in the workspace; never `rm` — overwrite or `mv`.

## Workflow / docs
- **Tickets:** `docs/TICKETS.md` is **append-only** — never edit/delete lines; append dated status updates. T-001…T-014 done; T-008..T-011 backlog.
- **Worklog:** run `/document` (or append) to `docs/WORKLOG.md` at task end.
- **The math:** `docs/math/` — seven docs covering every engine calculation (formula, why, worked
  example, invariants). Numbers in them are asserted by `src/engine/docs.test.ts`; update both together.
- **Design notes:** `docs/AI-AND-BACKEND.md` (backend/AI options), `docs/UI-UX-APPLIED.md` (UX checklist mapping), `src/engine/README.md` (module map + how to validate vs a real bank schedule).
- Commit trailer: `Co-Authored-By: Claude <model> <noreply@anthropic.com>` — name the model that
  actually wrote the commit (`Claude Opus 5`, …). History up to d1f8f7f says "Claude Opus 4.8 (1M
  context)" because that model wrote it; don't retrofit the name onto later work.
- **Not deployed** — local Docker only, by request.

## Where to continue (backlog)
T-009 penal-charge engine (RBI 2024, non-capitalized) · T-010 per-person agreement PDF.
Plus: Claude validating a *stated* EMI against the computed schedule; the Section 80E pack as a
packaged PDF (see `docs/PRODUCT.md` — the strongest paid candidate).
Done under T-027: T-008 (sync, as token-scoped self-host) and T-011 (PWA).
