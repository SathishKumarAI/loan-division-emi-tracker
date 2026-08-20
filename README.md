# Loan Division & Variable-Rate EMI Tracker

A browser-based React app that manages **one bank loan shared by several people**. The bank charges interest on a single outstanding balance; that charge is re-divided each month by what each person still owes, under a **shared variable interest-rate timeline**. Every figure is shown **like an accountant's worksheet** — expand any number to see the formula, inputs, and steps behind it.

> Local-first: it runs entirely in the browser and persists to localStorage. An **optional** backend adds server-side storage and Claude-powered PDF validation.

## Status

| Stage | Scope | State |
|-------|-------|-------|
| **1 — Core engine** | Decimal-safe reducing-balance EMI, per-person + consolidated schedules, variable-rate resets (tenure / EMI / combination), last-EMI residual, negative-amortization guard, reconciliation invariant | ✅ done |
| **2 — Transparency & UX** | Accountant's-worksheet schedule, KPI cards, charts (balance, principal-vs-interest, crossover), payments + prepayment, CSV/PDF export, RBI-style statement | ✅ done |
| **3 — Import & polish** | Browser PDF ingestion (parse-then-confirm + manual fallback), what-if scenarios + rate-shock slider, audit trail/version history, milestone notifications, .ics reminders | ✅ done |
| **4 — Pooled division** | One bank balance with interest re-divided pro-rata, grace/moratorium phases with deliberate capitalization, 30U/360 mid-period proration, full bank-schedule import, Division / Ledger / Settlement / Closure tabs | ✅ done |
| **5 — Reading the loan** | Explain (plain English), Insights (Shapley cost attribution + rate shocks), Compare (true cost of a quote), financial-year and Section 80E views, contribution over time | ✅ done |
| **6 — The math, documented** | `docs/math/` — every calculation written out, readable in-app under **The math** | ✅ done |
| **7 — Shippable** | Backup/restore, installable PWA that works offline, render-error rescue, CI on every push, token-authenticated backend with per-owner isolation | ✅ done |

**303 Vitest tests + 14 backend pytest tests** · `tsc -b` clean · eslint 0/0 · CI runs all of it.

## Your data

It stays in your browser. There is no account, no upload, and no server involved
unless you deliberately run one yourself.

That means **this browser is the only copy**: clearing site data deletes the
loan. **Your data → Download backup** writes a JSON file with the loan, the
people, every payment and the history; restoring validates it before it
replaces anything. Deploy notes and the optional backend's security rules are in
[`docs/DEPLOY.md`](docs/DEPLOY.md); who this is for and how it might pay is in
[`docs/PRODUCT.md`](docs/PRODUCT.md).

## The two models

Both arrangements are legitimate; the app runs the first, because it is what a shared bank loan actually does.

| | **Pooled** (`computePool`) | **Independent sub-loans** (`computeLoan`) |
|---|---|---|
| The bank sees | One account, one balance, one charge | n/a — a private construction |
| Interest divides on | Each person's share of the balance **that period** | Fixed at disbursement |
| One person prepays | Their share shrinks, so they carry less of every future charge | Only their own sub-loan changes |

Written out in full: [`docs/math/03-division.md`](docs/math/03-division.md).

## Configured conventions (this build)

| Decision | Value |
|----------|-------|
| Currency / locale | **INR ₹ (en-IN)**, lakh/crore grouping, monthly installments |
| Rate-reset default | **Extend tenure first**, raise EMI only if the tenure cap is hit; negative amortization blocked |
| Interest method | **Monthly reducing balance** (daily/365 and flat-interest also supported) |
| Disbursement | **Shared start date** by default, optional per-person override |

These map to RBI floating-rate guidance (borrower's choice of EMI-up / tenure-up / combination; no negative amortization).

## Run

```bash
npm install
npm run dev        # start the app
npm test           # run the engine test suite (Vitest)
npm run build      # type-check + production build to dist/
```

### Run with Docker

```bash
docker compose up -d --build      # web → http://localhost:8090
```

This brings up two services:

- **web** — the static SPA (nginx). Local-first; works on its own, data in the browser.
- **backend** — FastAPI for **server-side storage** (SQLite on a named volume) and **Claude-powered PDF validation**. Optional and additive — the calculator works without it.

The backend defaults to `AI_MODE=claude_cli`, reusing your host Claude Code login via a read-only `~/.claude` mount (no API key, no per-token billing). To use the API instead, copy `.env.example` → `.env` and set `AI_MODE=anthropic_api` + `ANTHROPIC_API_KEY`. Design and trade-offs: [`docs/AI-AND-BACKEND.md`](docs/AI-AND-BACKEND.md).

**The backend stores nothing until you give it tokens.** Set `API_TOKENS` (one
secret per person, `openssl rand -hex 24`) in `.env`; without it every data
route answers `503`, because the alternative — serving openly when
unconfigured — turns one forgotten variable into a public dump of everyone's
loans. Each token is an identity and sees only its own datasets. Full rules,
including what must be true before exposing it on a network:
[`docs/DEPLOY.md`](docs/DEPLOY.md).

When the backend is up and a token is set, the **Import PDF** tab sends the document to Claude — which extracts the rate timeline *and reasons about it* (flags out-of-order dates, implausible jumps, missing interest-type/day-count/penalty terms), pre-filling the parse-then-confirm screen — and **Your data → Sync to a server** can save/load the dataset. With the backend down, Import falls back to the in-browser regex parser and storage stays local.

## Architecture

- **React + TypeScript + Vite**, **Tailwind v4** (Catppuccin theme), **Zustand** state, **Recharts**, **decimal.js** for money, **SheetJS / jsPDF** for export, **pdf.js** for PDF ingestion.
- **All financial logic lives in a pure, unit-tested engine** at [`src/engine`](src/engine/README.md). The UI never does math inline — it imports computed results from the engine. This is what makes the numbers auditable.

```
src/
  engine/     pure calculation core (see engine/README.md, docs/math/)
  store/      Zustand state + localStorage persistence
  components/ reusable UI (KPI cards, schedule table, charts, worksheet)
  pages/      Dashboard · Explain · Schedule · Division · Insights · Scenarios ·
              Closure · Compare · People · Ledger · Settlement · Payments ·
              Loan setup · Import (PDF) · Reports · History · The math
  lib/        export, formatting, PDF parsing, the nav model
```

## UI/UX & accessibility

⌘K command palette, toast feedback with undo-on-delete, inline form validation, skip-link + focus management, OS light/dark + `prefers-reduced-motion`, and WCAG-minded labels/landmarks throughout. The full mapping against the general UI/UX checklist is in [`docs/UI-UX-APPLIED.md`](docs/UI-UX-APPLIED.md). Work items are tracked in the append-only [`docs/TICKETS.md`](docs/TICKETS.md).

Heavy libraries (Recharts, pdf.js, SheetJS, jsPDF) are code-split and lazy-loaded, so the main bundle is ~85 KB gzip and those chunks download only when their page/export is used. Recorded payments (prepayment / partial / foreclosure) fold into each person's amortization and the as-of rollups.

## Where the formulas live

[`docs/math/`](docs/math/README.md) is the written form of the engine — one doc per group of modules, each with the formula, why that formula and not another, a worked example, and the invariant it has to satisfy. **The same docs are readable inside the app**, under **Setup & data → The math**.

| Doc | Answers |
|---|---|
| [Foundations](docs/math/01-foundations.md) | Money, rounding, dates and rates before any interest is charged |
| [EMI and the schedule](docs/math/02-emi-and-schedule.md) | The formula, rate resets, the residual last installment, prepayments, flat interest |
| [Dividing the loan](docs/math/03-division.md) | Allocation, the pooled model, and how the two models differ |
| [Who owes whom](docs/math/04-settlement.md) | Fair share, net position, minimal transfers, carrying the float |
| [Closure and scenarios](docs/math/05-closure-and-scenarios.md) | Closing early, Shapley cost attribution, rate shocks |
| [Cost and reporting](docs/math/06-cost-and-reporting.md) | True cost of a quote, financial years and 80E, the bank-PDF import |
| [Invariants](docs/math/07-invariants.md) | What must always hold, the tolerances, how to validate against a bank schedule |

Every worked number in those docs is real engine output, asserted in `src/engine/docs.test.ts` — a doc that drifts from the code fails the suite. [`src/engine/README.md`](src/engine/README.md) is the quick module map.

## License

MIT
