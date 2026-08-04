# loan-division-emi-tracker — STATUS

Update this when you STOP working, not when you start.

- **Last touched:** 2026-08-03
- **Branch:** `feat/shared-pool-division` (NOT pushed, NOT merged to `main` — do not push until asked)
- **Where I stopped:** T-015/016/017/018/019 done, then T-020 (whole-app redesign, 4 commits).
  Currently **parked at GATE 0 of T-021 (Compare tab)** — audit finished, four decisions outstanding.
  **219 tests pass**, `tsc -b` clean, eslint 0/0, build green. 5 commits this session, nothing pushed.
- **Next action:** answer the four GATE 0 questions in T-021 below, then build Stage 1.
- **Blocked on:** GATE 0 decisions (user). Everything else is unblocked.

## Pending — pick up here (2026-08-03)

### 1. T-021 Compare tab — BLOCKED at GATE 0 (four decisions needed)

Spec: a Compare tab costing an informally-quoted loan (e.g. ₹2 per ₹100 per month) against regulated
alternatives. Staged 0–6 with a gate after each stage. **Stage 0 (audit) is done — no code written.**

Standing rules from the brief (do not drift from these):
- One engine. If the tracker and Compare disagree by a rupee, the refactor failed.
- Audit before adding — grep first, never re-implement what exists.
- Never present a nominal annual rate as the real cost.
- Every rate figure in `data/` carries a verification date and renders it.
- Factual framing. No "trap", no "predator", no scare copy.
- Any figure that can't be sourced is `null` and renders "not confirmed". Never invent a number.

Stage 0 findings: all money math already lives in `src/engine/` (219 tests); no `irr`/`npv`/`pmt`
anywhere; no `Loan` type — the model is a singleton `MasterLoan` whose rate is a
`rateTimeline: { effectiveDate, annualRatePct }[]` (a timeline, not a scalar), with
`interestType: 'reducing' | 'flat'` + `phases[]` carrying structure; no router, no shadcn, no
`src/components/ui/` directory — tabs are a `Tab` string union in `useUiStore` plus a conditional
render in `App.tsx`, zero URL state; charts are Recharts; `formatINR` already exists (display only —
there is no currency **input** with Indian digit grouping).

**The four open questions:**
1. **Engine location.** Spec says `src/domain/lending/`; CLAUDE.md says money math lives only in
   `src/engine/`. Proposal: `src/engine/lending/`.
2. **Stage 1 framing.** There is nothing scattered to extract. `reducing-balance` would *call* the
   existing `amortize()`/`emi()` as its compatibility anchor, making Stage 1 additive (cashflow + IRR
   + a product registry). Confirm — if so, GATE 1's regression snapshots are identical by
   construction, and I'll still produce them.
3. **"From a tracked loan".** One loan per dataset, so the loan picker has nothing to list.
   Proposal: a single "Use my loan" prefill, rate taken as the one active at `asOf`. Alternative:
   compare per-borrower slices.
4. **URL state.** Stage 2 wants shareable state but forbids a second routing style, and no router
   exists. Proposal: `history.replaceState` + `location.hash`, scoped to the Compare tab only.

Also flagged: Stage 6's container-query check would flag the whole app (Tailwind breakpoints
throughout) — out of scope unless you want it.
Proposed attachment: new `compare` tab, labelled **Compare**, in the **"The money"** nav group,
after `Closure`.

### 2. Not requested, recorded only
- **Pool-engine migration.** Dashboard / Schedule / Reports still run the OLD independent-sub-loan
  engine, so their totals differ from Division / Settlement / Closure on this loan. Expected, not a
  bug — but it is the largest remaining inconsistency in the app.
- **Tranche 5 (data analyst)** — period-over-period + YoY interest, contribution-over-time,
  current-view export. Pure code into `src/engine/`, then surface on Division/Reports.
- **T-008…T-011** backlog, unchanged (cloud sync, penal charges, agreement PDF, PWA).

### 3. Environment
- Dev server on :5173 is **stopped** — `npm run dev` to bring it back.
- If a change doesn't appear in the browser: check what Vite **serves**
  (`curl localhost:5173/src/…`), not just the file on disk. Two dev servers running at once served a
  stale module through a hard reload; kill all node processes and clear `node_modules/.vite`.

## Windows box notes (2026-08-03)

- `node_modules` carried over from Linux was partial (no `.bin`) — `npm install` repairs it.
- Plain `npm test` works here (no memory pressure); the heap-capped invocation below is Linux-only.
- chrome-devtools MCP: if the profile is locked, kill the Chrome processes whose command line
  contains `chrome-devtools-mcp\chrome-profile` (PowerShell: `Get-CimInstance Win32_Process`) —
  that is the MCP's own cache Chrome, not the user's browser.

## What's built (all on this branch, committed)

Commits on top of `main`:
1. `shared-pool division` — engine + Division/Ledger/Settlement tabs + full-loan PDF import.
2. `early-closure economics` — Closure tab + table filtering/sorting.
3. `feature analysis 200+` — `docs/FEATURE-ANALYSIS.md` (204 features, 5 lenses).
4. `counterfactual + Insights` (T4) — `engine/counterfactual.ts`: `computeCounterfactual` (Shapley
   split of interest excess over a plain loan, moratorium vs rate-rise, 2x2 of what-ifs) +
   `computeRateShocks` (whole-life uniform reprice). `pages/Insights.tsx`, two charts in
   `poolCharts.tsx` (`ScenarioInterestBars`, `RateShockBars`), `useCounterfactual`/`useRateShocks`
   hooks. Real loan: the interest excess split ~half moratorium / ~half rate-rise, reconciles to
   the rupee (drivers add back exactly; per-person splits sum to totals).

**Engine (`src/engine/`, pure + tested):**
- `pool.ts` — one pooled balance, interest re-divided pro-rata by each person's outstanding.
  Grace/EMI phases, deliberate capitalization (moratorium), 30U/360 mid-period rate proration,
  mid-period payment proration, broken-period interest. Reproduces the real bank schedule to the rupee.
- `settlement.ts` — who-owes-whom; positions divide what actually reached the bank, always net to zero.
- `closure.ts` — early-closure economics: payoff, interest saved, per-person settlement, RBI charge note.
- `types.ts` — LoanPhase, Settlement, RoundTo, pool + closure types; phases/roundTo/brokenPeriodInterest
  on MasterLoan; paidTo on Payment.
- `dates.ts` — `days30U360`.

**UI (`src/pages/`, `src/components/`):**
- Division (re-division worksheet + charts + filtering/sorting), Ledger (two-sided), Settlement,
  Closure. Registered in `App.tsx` TABS, `useUiStore` Tab, CommandPalette.
- `components/poolCharts.tsx`, `components/TableToolbar.tsx`, `lib/tableTools.ts`, `lib/usePoolResult.ts`.

**Import:** `lib/bankSchedule.ts` parses a bank "Schedule Details" report and
`bankScheduleToLoan()` builds a MasterLoan; `Import.tsx` detects it and loads the whole loan into
localStorage after a review step. `pdfParse.ts` fixed to de-rotate `/Rotate 90` pages.

## What's next (from docs/FEATURE-ANALYSIS.md build order)

- **T4 (data scientist):** counterfactuals + cost-driver attribution + rate-shock stress → Insights tab.
- **T5 (data analyst):** period-over-period, YoY interest, contribution-over-time, current-view export.
- **T6 (data engineer):** multi-format export (CSV/XLSX/tidy), backup/restore, data-quality panel.
- **T7 (accountant tax):** 80E interest-certificate pack (this is an education loan — high value).
- Keep committing after each tested tranche. Don't push.

## How to resume (important — machine + test setup)

- **Tests:** the box was memory-starved (a `reels-scrap` process ~7 GB, Chrome ~12 GB). Run tests with
  a heap cap and single worker:
  `NODE_OPTIONS="--max-old-space-size=768" ./node_modules/.bin/vitest run --pool=threads --no-file-parallelism`
  Vanilla `npm test` may fail to spawn workers when RAM is tight.
- **Committed suites use synthetic fixtures.** Real-loan reconciliation lives in gitignored
  `*.localcheck.ts`, run via `npm run test:local` (config: `vitest.local.config.ts`) with
  `BANK_SCHEDULE_TXT=<path>` pointing at extracted PDF text:
  `pdftotext -layout "docs/ref_files/<report>.pdf" /tmp/chart.txt` first.
  (The extracted text file is transient — regenerate it after a session clear.)
- **Browser:** `npm run dev` → http://localhost:5173/. The real loan is already loaded into
  localStorage (via Import → "Load this loan"). Drive it with the chrome-devtools MCP. If the MCP says
  the profile is locked, a stale MCP browser is holding it — `pkill -f chrome-devtools-mcp/chrome-profile`
  (that is the MCP's own cache-dir Chrome, not the user's).

## PII / privacy (do not break this)

- The real loan is an education loan; `docs/ref_files/` (screenshots + the schedule PDF + the audit
  summary `REFERENCE-FILES.md`) is **gitignored**, as is `*.localcheck.ts`. This repo is **public**.
- **Never put real figures, the account number, CIF, or the customer name into any committed file**
  (including this one). Committed code/tests/docs use synthetic placeholders only.
- Sweep staged files for PII before every commit.

## Conventions (unchanged, from CLAUDE.md)

- Money math only in `src/engine/` (decimal.js, ROUND_HALF_UP). `docs/TICKETS.md` is append-only.
- Negative amortization is blocked in `amortize.ts`; the pool engine allows it ONLY inside a `grace`
  phase with `capitalizeShortfall`. Don't weaken the guard.
- Existing pages (Dashboard/Schedule/Reports) still use the OLD independent-sub-loan engine and will
  show different numbers / a drift warning for this loan — that's expected, not a bug. Migrating them
  to the pool engine is a possible later task, not yet requested.
