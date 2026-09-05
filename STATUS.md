# loan-division-emi-tracker — STATUS

Update this when you STOP working, not when you start.

- **Last touched:** 2026-09-04
- **Branch:** `feat/productionize` — **T-027 and T-028 done, committed, not pushed.** Branched off
  `feat/manual-entry-locks`.
- **Where I stopped (2026-09-04):** T-028 — the Excel export is now ten formatted sheets from one
  builder (`src/lib/exportWorkbook.ts`, Reports → *Export Excel*), and the Ledger page has a
  timeline chart of every movement. 329 Vitest pass, `tsc -b` clean, eslint 0, build green.
  **Trap:** SheetJS community cannot write bold/fills (Pro only) and its own formatter cannot parse
  the Indian `#,##,##0.00` grouping — check number formats by reading `xl/styles.xml`, not with
  `format_cell`. **Next action:** click Export Excel in a browser and open the file; the download
  path is the one thing tests cannot cover, and Chrome automation was unavailable this session.
- **Where I stopped (2026-08-20):** the app is now shippable. Backup/restore (`Your data` tab),
  installable offline PWA, render-error rescue, CI on every push, and a backend that **fails
  closed** (no `API_TOKENS` → 503, per-token data ownership, rate-limited AI). Product and deploy
  decisions written down in `docs/PRODUCT.md` and `docs/DEPLOY.md`.
  **303 Vitest + 14 pytest pass**, `tsc -b` clean, eslint 0/0, build green (sw.js, 67 precache
  entries).
- **Next action:** pick a domain and deploy `dist/` to Cloudflare Pages (settings in
  `docs/DEPLOY.md` §1), then walk the §3 pre-deploy checklist — especially the backup → clear site
  data → restore round trip, which has been tested in Vitest but not in a browser.
- **Verified in a browser (2026-08-20, `vite preview` :4173):** backup downloaded and read back,
  an edited backup restored and the new principal read off the People page, a non-JSON file
  rejected without changing anything, service worker active and controlling with 65 precached
  entries, console clean. Details in `docs/TICKETS.md` T-027.
  Offline confirmed the hard way: preview server killed, page reloaded, worker served the whole
  app and every lazy route. The sample loan is now labelled, and the label clears itself on the
  first real edit.
  Backend checked against a live uvicorn too, not just pytest: token isolation, fail-closed with
  no `API_TOKENS`, and the rate limit all behave as designed (T-027). That probing turned up a real
  bug — a corrupt upload returned 500 — now 400, fixed and tested.
- **Still unverified:** the PWA *installed* to the OS (as opposed to registered and serving
  offline), and the full `docker compose` stack, which has not been brought up on this box.

### Before 2026-08-20

- **Where I stopped:** T-015…T-020 done, then **T-021 Compare tab (stages 0–2, `595c103`)**,
  **T-022 pool-engine migration (`8d328c5`)**, **T-023 financial year + 80E (`832205f`)**,
  **T-024 contribution over time (`639a129`)**, **T-025 the math written out (`3a0eb4b`)** and
  **T-026 "The math" tab (`dd10d87`)**.
  **271 tests pass**, `tsc -b` clean, eslint 0/0, build green.
- **Next action:** review/merge the PR, then T-021 stages 3–6 or T-006 multi-format export /
  data-quality panel.
- **Blocked on:** nothing.
- **Unverified:** the "The math" tab has never been looked at in a browser — the Chrome extension
  was not connected and the devtools profile was locked, so it rests on the build + jsdom render
  tests. Check the wide tables and dark mode before trusting the styling.
- **Standing instruction (2026-08-04):** don't ask which option to take — take the recommendation,
  say so in one line, keep building. Gates in a staged spec are notes, not stops.

## Pending — pick up here (2026-08-04)

### 1. T-021 Compare tab — stages 0–2 DONE, 3–6 not built

What shipped: a **Compare** tab (The money group, after Closure) that converts any quote — "₹2 per
₹100 per month", "% per month", "% p.a." — into the reducing-balance rate that costs the same money.
₹2 per ₹100 per month on ₹1,00,000 over 12 months reads 24% and costs **41.7%**.

- `src/engine/lending/cashflow.ts` — IRR by bisection over **monthly periods** (not ACT/365: XIRR
  reported 9.10% for a loan quoted 9%, and a comparison page cannot restate the tracker's own rate
  wrong), plus nominal-p.a. and annual-effective readings.
- `src/engine/lending/cost.ts` — quote constructors, upfront fees, `costOf`, `compareQuotes`. It
  computes no interest itself: reducing calls `amortize()`, flat calls `amortizeFlat()`. A test
  asserts row-for-row identity with a direct `amortize()` call — that is the one-engine guarantee.
- `src/pages/Compare.tsx` — form, real-cost figure row, plain-English reading, alternatives table,
  worksheet. "Use my loan" prefills principal/tenure/rate-active-at-`asOf`.
- `src/data/rates.ts` — every comparison rate is `null` and renders "not confirmed". **Do not fill
  one in from memory**; set `annualRatePct` + `verifiedOn` + `source` together or leave it null.
- URL state: inputs live in `location.hash` (`#compare?…`) via `replaceState`; `useUiStore` opens on
  Compare when the hash says so; the page clears the hash on unmount. No router was added.

Not built: chart (the table carries it), per-borrower slice comparison, any verified rate data,
Stage 6's container-query check (would flag the whole Tailwind app — still out of scope).

Standing rules from the brief (still apply if you continue this): one engine; audit before adding;
never present a nominal annual rate as the real cost; every `data/` rate carries a verification date;
factual framing, no scare copy; unsourceable figures are `null`, never invented.

### 2. T-022 pool-engine migration — DONE (2026-08-04)

`src/engine/poolAsLoan.ts` projects a `PoolResult` into `LoanResult`; `useLoanResult` computes
through it. Dashboard, Schedule, People, Payments, Reports and Milestones now show the same figures
as Division / Settlement / Closure. **The two-models inconsistency is gone.**

Left on the old engine on purpose: **Scenarios** (the pool has no `resetStrategy`, so its
TENURE-vs-EMI comparison would collapse into identical rows) and `computeLoan` itself, which still
models independent sub-loans and keeps its tests.

The "Repaid to bank" wording flagged here was fixed under T-023 — the KPIs now read **"Accounted
for"** and **"Interest charged"**.

### 3. T-023 financial year + Section 80E — DONE (2026-08-04)

`src/engine/fiscalYear.ts` cuts the pooled schedule by Indian FY and keeps **interest charged**
separate from **interest paid**. They differ by lakhs on this loan: FY2022-23 charged ₹3.89 L,
₹60,000 was paid, the rest capitalized. **80E is claimed on interest paid** — never report the
charged figure as claimable.

Reports now has "Year by year" (with CSV export incl. the per-person split) and "Section 80E —
interest paid, by person", the latter stating that these are computed figures, not a lender's
certificate.

### 4. T-024 contribution over time — DONE (2026-08-04), Tranche 5 closed

`src/engine/contribution.ts` evaluates the settlement position at every installment up to `asOf` by
calling `computeSettlement` per point — so the series **ends exactly where the Settlement tab sits**,
by construction. `floatPeaks()` names who carried the group and when it peaked. Charted on
Settlement as `FloatOverTimeChart` ("Who has been carrying it").

Note for whoever extends this: `poolCharts.ContributionTimeline` plots what the **schedule
attributes**; `FloatOverTimeChart` plots what people **actually paid**. Different questions, both
wanted.

### 5. T-025 / T-026 the math, written out and readable in-app — DONE (2026-08-04)

`docs/math/` — seven docs plus an index: foundations · EMI and the schedule · dividing the loan ·
who owes whom · closure and scenarios · cost and reporting · invariants. Each carries the formula,
why that formula, a worked example, and the invariant. **Every worked number is asserted in
`src/engine/docs.test.ts`**, so the docs fail the suite if the engine moves under them.

`src/pages/Docs.tsx` + `src/lib/mathDocs.ts` render them in-app (**Setup & data → The math**) with
`marked`, markdown imported `?raw` at build time. Cross-links switch the pane instead of leaving the
app; `Docs.test.tsx` asserts every doc links only to docs the page can open — which caught a real
dead link to `CLAUDE.md`.

Two engine properties the writing surfaced, worth knowing before comparing the models: the pooled
model is **scale-invariant** (a prepayment lowers only the prepayer's interest — Bala's total is
identical to the paisa), and the pool **re-solves the installment each period** rather than fixing
the EMI, so a prepayment shows up as a lower installment, not an earlier finish.

### 6. Not requested, recorded only
- **Tranche 5 is complete** (T-023 + T-024). Still unbuilt from later tranches: T-006 multi-format
  export / backup-restore / data-quality panel, and export from tabs other than Reports.
- **T-008…T-011** backlog, unchanged (cloud sync, penal charges, agreement PDF, PWA).

### 7. Environment
- A dev server was left **running on :5175** (2026-08-04) — 5173 and 5174 were already taken, so
  Vite walked up. `npm run dev` prints the port it actually got; don't assume 5173.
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
0. `Compare tab` — `engine/lending/` (cashflow + IRR + quote costing) and the Compare page, then
   `poolAsLoan.ts` + the `useLoanResult` switch. See the T-021 and T-022 sections above.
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
- `lending/` — quote costing: monthly-period IRR, quote constructors, `costOf`. Feeds Compare.
- `poolAsLoan.ts` — projects a `PoolResult` into `LoanResult`; what `useLoanResult` runs on.
- `fiscalYear.ts` — Indian FY aggregation, interest charged vs paid. Feeds Reports + 80E.
- `contribution.ts` — settlement position at every installment; `floatPeaks`. Feeds Settlement.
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

## Conventions (from CLAUDE.md; one line superseded 2026-08-04)

- Money math only in `src/engine/` (decimal.js, ROUND_HALF_UP). `docs/TICKETS.md` is append-only.
- Negative amortization is blocked in `amortize.ts`; the pool engine allows it ONLY inside a `grace`
  phase with `capitalizeShortfall`. Don't weaken the guard.
- ~~Existing pages (Dashboard/Schedule/Reports) still use the OLD independent-sub-loan engine~~ —
  **superseded by T-022 (2026-08-04)**: they all compute through `poolAsLoanResult` now. Only
  Scenarios still runs `computeLoan`, and on purpose (see §2).
