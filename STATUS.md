# loan-division-emi-tracker — STATUS

Update this when you STOP working, not when you start.

- **Last touched:** 2026-08-03
- **Branch:** `feat/shared-pool-division` (NOT pushed, NOT merged to `main` — do not push until asked)
- **Where I stopped:** T-015/016/017 done — bring-up on the Windows box, a stale-dependent-state
  audit across every page (allocation unit conversion + rescale, settlements dropped from backups,
  payments routed to a removed person, self-reimbursement, dangling borrower ids in forms, ledger
  filter by name), a per-person **to-date** table on the Dashboard off the pool engine, a filtered
  total on the Division worksheet, and the standing lint errors + the dead rate-only PDF path.
  Then T-019: a plain-English **Explain** tab (2nd in the nav) — `engine/explain.ts` + a waterfall
  and a rate staircase in `components/storyCharts.tsx`, answering "why do we owe more than we
  borrowed / where did the money go / where are we now" off the imported PDF data.
  **219 tests pass**, `tsc -b` clean, eslint 0/0, build green.
- **Next action:** Tranche 5 (data analyst) — period-over-period + YoY
  interest, contribution-over-time, current-view export. Add to `src/engine/` (pure) then surface on
  Division/Reports or a new view. (feature-doc T5.)
- **Blocked on:** nothing.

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
