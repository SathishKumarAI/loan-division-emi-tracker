# Ticket Ledger

Append-only log of work items. **Never edit or delete existing lines** — record
status changes by appending a new dated update beneath the ticket. Newest tickets
at the bottom.

Status keys: `OPEN` · `IN PROGRESS` · `DONE` · `WON'T DO`

---

### T-001 — Decimal-safe variable-rate loan-division engine
- 2026-06-18 OPENED — Stage 1 core: reducing-balance EMI, variable-rate resets, reconciliation.
- 2026-06-18 DONE — `src/engine/*`, 29 unit tests incl. 3-person / 2-reset reconciliation. Commit 6f38a59.

### T-002 — Transparent multi-borrower UI
- 2026-06-18 OPENED — Stage 2: dashboard, people, loan setup, schedule worksheet, payments, reports.
- 2026-06-18 DONE — 6 pages, accountant's-worksheet expand, charts, CSV/PDF export, RBI statement. Commit bdcc5f5.

### T-003 — Import, scenarios, audit, milestones
- 2026-06-18 OPENED — Stage 3.
- 2026-06-18 DONE — browser PDF parse-then-confirm, rate-shock scenarios, audit trail, dashboard milestones; +12 tests (41 total). Commit 5753a8d.

### T-004 — Apply general UI/UX best-practice checklist
- 2026-06-18 OPENED — apply `~/coding/docs/features/UI-UX-FEATURES.md`.
- 2026-06-18 DONE — ⌘K palette, aria-live toasts + undo-on-delete, form label/id association + inline validation, skip-link/focus-mgmt/landmarks, prefers-reduced-motion + prefers-color-scheme. Doc: `docs/UI-UX-APPLIED.md`. Commit 0aab821.

### T-005 — Wire recorded payments into the as-of rollups
- 2026-06-18 OPENED — rollups were projection-based; recorded prepayments/partials/foreclosures didn't affect schedules.
- 2026-06-18 IN PROGRESS — thread per-borrower payments → engine prepayments.
- 2026-06-18 DONE — `computeLoan`/`computeBorrowerSchedule` accept `payments`; prepayment/partial/foreclosure fold into amortization (foreclosure clears the balance); rollups & schedules now reflect them. `useLoanResult` passes `payments`. +2 engine tests (43 total).

### T-006 — Code-split heavy libraries (trim main bundle)
- 2026-06-18 OPENED — single ~1.4 MB chunk (gzip ~449 KB) from xlsx/jspdf/pdfjs/recharts in the main path.
- 2026-06-18 DONE — `export.ts` loads SheetJS/jsPDF via dynamic `import()`; route pages lazy-loaded with a Suspense skeleton, splitting Recharts (Dashboard) and pdf.js (Import) into on-demand chunks. Main bundle now ~255 KB (gzip ~85 KB); chunk-size warning gone.

### T-007 — Card-per-row schedule on phones
- 2026-06-18 OPENED — schedule was a horizontal-scroll table on mobile (checklist flags this).
- 2026-06-18 DONE — `ScheduleTable` renders the dense table on md+ and a card-per-row layout under md, both with the expandable "show the math" worksheet. Verified at 390px. No horizontal-scroll table on phones.

---

### T-012 — Full-feature test pass + fixes
- 2026-06-18 OPENED — exercise every page/feature in-browser, fix anything broken.
- 2026-06-18 DONE — all 9 pages load (lazy chunks) with a clean console. Fixes:
  (a) **Prepayment "New EMI" bug** — the what-if reported the lump-inflated installment (regular EMI + prepaid amount, e.g. ₹5,22,092) instead of the steady-state EMI; `simulatePrepayment` now reports the first regular installment after the fold (₹22,092). +1 regression assertion.
  (b) **autocomplete notice** — `Input`/`Select` default to `autocomplete="off"` (loan figures aren't profile fields); cleared the Chrome console notice.
  Verified: recorded ₹5L prepayment shortens Asha's schedule 240→149 installments in the People view (T-005 live). 43 tests green; main bundle ~85 KB gzip.

### T-013 — Dockerize the app
- 2026-06-18 OPENED — containerized build + run.
- 2026-06-18 DONE — multi-stage `Dockerfile` (node build → nginx static), `nginx.conf` (SPA fallback + immutable asset caching + gzip), `.dockerignore`, `docker-compose.yml`. Built (77 MB) and verified serving at host :8090 (8080/8081 taken by the bujo stack); container app renders the dashboard. `docker compose up -d`.

### T-014 — Backend + AI PDF validation + server-side storage
- 2026-06-18 OPENED — add a FastAPI backend that (a) persists datasets + AI "findings" to SQLite on a Docker volume, (b) sends bank PDFs to Claude (CLI subscription by default, Anthropic API as a switch) to extract + validate the rate timeline & conventions, feeding the parse-then-confirm UI. Design + options written to `docs/AI-AND-BACKEND.md`.
- 2026-06-18 BLOCKED — awaiting user decision on AI mode (Claude CLI vs Anthropic API) and storage (backend SQLite vs keep local-only). Compose already scaffolds the `backend` service + volume + `AI_MODE`.
- 2026-06-18 DECIDED — Claude CLI (subscription) · backend SQLite (volume) · PDF sent as text + page images.
- 2026-06-18 DONE — FastAPI backend (`backend/`): SQLite datasets + findings on a volume; `/api/pdf/analyze` extracts text (PyMuPDF) + renders page PNGs and sends both to Claude via the CLI for a structured, *reasoned* rate timeline + conventions + validation, persisted as a finding. Frontend: `src/lib/api.ts` client; Import tab uses AI with graceful local-regex fallback and shows Claude's summary/validation/conventions (applied on accept); Reports gains Save/Load to server. Compose runs web+backend; `.env.example` added. Verified end-to-end in the container: uploaded sample PDF → Claude returned 3-row timeline + flagged missing interest-type/day-count/principal/prepayment terms; dataset saved to and reloaded from the backend.

### T-015 — Stale-dependent-state audit: allocation unit, dangling borrower ids, dropped settlements
- 2026-08-03 OPENED — People showed an "Under-allocated by …" banner after a bank-schedule import. Root cause: `setAllocationMode` swapped the *unit* but not the *numbers*, so percent 50/30/20 was reinterpreted as ₹50/₹30/₹20 and the gap was exactly `principal − 100`. Nothing to do with the PDF import. Swept every page for the same class — state changed in one place, dependent state left stale or reinterpreted.
- 2026-08-03 DONE — six fixes, all browser-verified against the imported bank loan:
  (a) **Allocation unit conversion** — `engine/allocation.ts` gains `convertAllocations()` (into `amount`: materialise the rupee split with residue on the last person; into `percent`/`shares`: normalise weights to 100) and `rescaleAmounts()` (proportional rescale onto a changed principal). `setAllocationMode` now converts borrower values; new `rescaleAllocations()` store action; People shows a "Rescale to …" button on the gap banner. percent→amount→percent round-trips to 50/30/20 and reconciles at every step. This also makes **allocate-by-amount usable** — the mode existed but switching into it produced garbage.
  (b) **Backup dropped every reimbursement** — `Reports.tsx` `snapshotData()` and Export JSON both omitted `settlements` (optional on `PersistedState`, so `tsc` never complained). Export → re-import silently lost all person-to-person transfers. Both paths now go through one snapshot that includes them.
  (c) **Money in limbo on person removal** — `removeBorrower` filtered payments by `borrowerId` only; a payment with `paidTo: <removed id>` survived, never reaching the bank (`pool.ts:161`) and never settleable. Its own comment already claimed to drop these. Now filters `p.paidTo !== id`.
  (d) **Self-reimbursement** — Ledger: pick "Paid to: X", then set "Who paid" to X. The option list drops X but state kept the id, so the select displayed "The bank" while X→X was recorded. `paidTo` now falls back to `bank`.
  (e) **Forms outliving the people they name** — new `lib/borrowers.ts::resolveBorrowerId`, applied at render *and* on save in Ledger (×4 fields), Payments, and the Import fronter, so a `<select>`'s displayed value and the saved id can never diverge.
  (f) **Ledger filter matched on display name** — two people sharing a name collided; entries now carry `fromId`/`toId` and filter by id.
  Tests 190→197 (mode conversion + rescale + removal filter + `resolveBorrowerId`); `tsc -b` clean; build green. Pre-existing lint errors in `CommandPalette.tsx` / `counterfactual.ts` left untouched.

### T-016 — Per-person paid / interest to date on the Dashboard
- 2026-08-03 OPENED — Dashboard KPIs were consolidated only, and its "Per-person comparison" chart shows *lifetime* principal/interest from the old independent-sub-loan engine, which disagrees with the pool engine on this loan. Per-person actuals were only reachable on Settlement (paid to bank) and Division (lifetime interest borne) — neither answered "what has each person paid, and what has it cost them, so far".
- 2026-08-03 DONE — `engine/pool.ts::poolTotalsAsOf(pool, asOf)` (new, pure) cuts the pooled result at a date: per person opening principal, interest to date, capitalized to date, principal repaid, paid, outstanding. Type `PoolBorrowerToDate`. New `components/PerPersonToDate.tsx` renders it on the Dashboard with a totals row, pulling `paidToBank` from the settlement report so the table carries both *what they actually sent* and *what the schedule charges them*; a banner spells out the difference. Also added a `<tfoot>` total to the Division re-division worksheet — over the **filtered** range, not the paged-in rows, so "Show 36 more" cannot change it. +7 tests (204).
- 2026-08-03 VERIFIED — totals cross-check the rest of the app exactly: interest-to-date total equals Division's "interest charged to date", outstanding total equals Division's "outstanding now" and the Closure payoff, share total equals the principal, paid-to-bank equals the Ledger. Worksheet total for all periods equals the bank report's gross interest and its per-person columns sum to it.

### T-017 — Clear the standing lint errors + revive the rate-only PDF path
- 2026-08-03 OPENED — 4 eslint errors predating this work, plus: the rate-only fallback parser found **0** `(date, rate)` rows on the same schedule PDF the full-loan parser reads 6 rate steps from, so "Just the rates instead" was dead on exactly the files the other path handles.
- 2026-08-03 DONE —
  (a) `pdfParseCore.ts::parseDate` did not recognise `07-Mar-2022` — the hyphenated `DD-Mon-YYYY` form Indian statements print. The month regex required a space or comma around the month; it now accepts a hyphen or slash too.
  (b) `rowsFromLines` required date and rate on the *same* line, but schedule reports date a row and print the rate underneath (`01-Apr-2020 …` / `Review Rate [BENCH,-1.00]9.50%`). The last seen date now carries forward up to `DATE_CARRY_LINES` (2), close enough to catch the block and far enough not to attach a stray percentage further down. +4 parser tests including the negative case.
  (c) `CommandPalette.tsx` split into an outer component owning the ⌘K listener and an inner `Palette` that mounts on open — query/selection start empty by construction, deleting both `set-state-in-effect` errors. Selection now resets in the input's `onChange` rather than an effect. Its "Export data backup (JSON)" command **also** omitted `settlements` — third instance of the T-015(b) bug, fixed.
  (d) `poolCharts.tsx::CrossoverChart` accumulated running totals into component-body `let`s during render (`react-hooks/immutability`); rebuilt as a memoized `reduce`.
  (e) `counterfactual.ts::stripMoratorium` — dropped the unused-destructure trick for `{ ...loan, phases: undefined }`.
  `npx eslint src/` is now clean: **0 errors, 0 warnings**.

### T-018 — "Reconciliation drift" fired on every recorded prepayment
- 2026-08-03 OPENED — Dashboard showed a red `Reconciliation drift of −₹…` banner on the imported loan. The check (`loan.ts`) compares the sum of each person's lifetime interest against the whole loan amortized once as a reference, tolerating only `max(1, people)` rupees — it is meant to catch rounding residue.
- 2026-08-03 DIAGNOSED — the reference was built from the loan terms alone, with **no payments**, while the per-person schedules fold recorded prepayments in. Confirmed empirically: deleting the single imported lump payment made the banner disappear entirely. So the "drift" was the interest that prepayment saved, reported as an error.
- 2026-08-03 DONE — first attempt (fold the same prepayments into the reference) still failed, and correctly so: a lump against one person's slice shortens their small schedule far more than the same lump shortens the whole master balance, so the two models are genuinely incomparable once payments exist. The reconciliation now compares the **payment-free baseline** on both sides — which is the question it was built to answer (is the split and its rounding right?) and is independent of repayment history. Per-person baselines are only re-derived when payments exist. +2 tests (206): reconciles with a prepayment recorded, and still fails on a real allocation gap while payments exist.
- 2026-08-03 NOTE — per-person `startDate` / `tenureMonthsOverride` still move the two sides apart, legitimately; the banner text already tells you to check overrides. Unchanged.

### T-019 — "Explain" tab: the loan in plain English
- 2026-08-03 OPENED — every tab assumes the reader can read an amortization table. Wanted a layman's view answering the questions people actually ask: why do we owe more than we borrowed, where did the extra money go, what did the rate rises cost, when does it start shrinking, where are we now — with the visualisations those questions need, off the imported PDF data.
- 2026-08-03 DONE —
  - `engine/explain.ts` (new, pure): `explainLoan(loan, pool, asOf, cf?)` assembles the narrative facts — headline totals and rupees-repaid-per-rupee-borrowed, the moratorium/peak story, a `MoneyStep[]` bridge from borrowed to total repaid, the rate journey, and progress as at the reference date. Nothing is simulated; every figure is derived from pool/counterfactual results that already existed. +13 tests.
  - `components/storyCharts.tsx` (new): **MoneyBridge**, a waterfall — the question is how the total is *built up* cause by cause, which a pie cannot show; and **RateJourneyChart**, a staircase (`stepAfter`) because a rate holds flat until it is reset and a sloping line would imply it drifted. `lib/storyColors.ts` holds the fixed hue order.
  - `pages/Story.tsx` (new), registered as the **Explain** tab (2nd position), in the command palette, and in `useUiStore`'s `Tab` union. Reuses `PoolBalanceChart` for the growth story and cross-links to Insights / Settlement / Closure / Division.
- 2026-08-03 COLOUR — palette validated with the dataviz validator rather than by eye. `blue → peach → mauve → teal`, fixed order, never cycled. Light passes every check. Dark passes CVD separation (ΔE 11.3 deutan / 9.4 tritan) and the normal-vision floor (18.2) but fails the lightness band — as does every Catppuccin Mocha pastel, so it is a property of the locked design system, not of the selection. Compensated as the method requires: a direct value label on every bar, plus the same figures repeated in full as a text list under the chart, so identity never rests on colour.
- 2026-08-03 THREE BUGS CAUGHT BY READING THE RENDERED PAGE (not by tests) —
  (a) **"−21.3% of the borrowed amount has been repaid."** `principalRepaid = disbursed − outstanding` goes negative whenever capitalization has pushed the balance above the disbursement, which is most of this loan's life. Progress is now measured against the **high-water mark** (`clearedPct`), which degenerates to the ordinary meaning on a loan that never capitalizes. Regression test asserts it never goes negative mid-moratorium and still behaves normally on a plain loan.
  (b) **"₹13.71 L has been paid, of which ₹20.38 L went on interest"** — "of which" was false; the interest was charged, not paid, and the difference was capitalized. Reworded, and the claim is now conditional: an early draft asserted interest always exceeds payments, which is only true while the moratorium dominates. A test pins both directions.
  (c) **"avoids 100% of the interest still to come"** — trivially true of any closure and therefore useless. Now expressed as the saving against the held-to-term total.
- 2026-08-03 RESPONSIVE — at 390px the bridge's five sentence-length axis labels collided into an unreadable smear. `MoneyStep` gained a `short` label for the axis; the full wording stays in the list below. Verified at 390px in both themes, no horizontal overflow.

## Backlog (OPEN — not yet started)
- 2026-06-18 OPEN — T-008: Optional cloud sync / multi-device (needs a backend; currently local-only by design).
- 2026-06-18 OPEN — T-009: Configurable penal-charge engine (separate non-capitalized charges, per RBI 2024 rules).
- 2026-06-18 OPEN — T-010: Per-person legally-formatted share agreement PDF.
- 2026-06-18 OPEN — T-011: PWA offline/installable (service worker + manifest).

### T-020 — Whole-app redesign: real typography, figure treatment, grouped nav
- 2026-08-03 OPENED — brief: redesign all 15 pages for better design and readability; layout
  restructure allowed. Diagnosis in `docs/REDESIGN-PLAN.md`: the declared fonts were never loaded
  (every page rendered in `system-ui`), there was no type scale, every block was the same card,
  15 flat tabs in an overflowing row, money was set at body size and weight, and each table was
  hand-rolled with its own padding.
- 2026-08-03 DONE — commits `fb03daf` (foundation), `7964301` (batches 2–4), `98fe44e` (tables).
  IBM Plex Sans + Plex Mono self-hosted via `@fontsource` (no CDN — the app is local-first);
  type scale + figure classes in `index.css`; `components/layout.tsx` (`PageHeader` / `Section` /
  `Figure` / `FigureRow` / `DataTable` / `Th` / `Num` / `Cell` / `Amount`); `lib/nav.ts` as the one
  nav model, rendered by `components/Nav.tsx` as a grouped sidebar + mobile drawer and reused by the
  command palette. All 15 pages converted off `Card` onto ruled `Section`s. The two interactive
  tables (`ScheduleTable`, the Division worksheet) keep their own markup and take the treatment
  directly, so every table matches cell for cell; `aria-sort` moved onto the `<th>`.
- 2026-08-03 NOTE — `@fontsource-variable/ibm-plex-mono` does not exist; used the static
  `@fontsource/ibm-plex-mono` 400/500/600.
- 2026-08-03 NOTE — a change can be on disk and still not served: two `vite` processes were running
  and one served a stale `ScheduleTable.tsx` through a hard reload with cache ignored. Verify with
  `curl localhost:5173/src/…`, not by re-reading the file.

### T-021 — "Compare" tab: informally-quoted loans vs regulated alternatives
- 2026-08-03 OPENED — spec staged 0–6 with a gate after each stage. Compare the cost of an
  informally-quoted loan (e.g. ₹2 per ₹100 per month) against regulated alternatives, on true cost
  rather than nominal annual rate. Standing rules: one engine (tracker and Compare must not disagree
  by a rupee); audit before adding; never present a nominal annual rate as the real cost; every rate
  figure in `data/` carries a verification date and renders it; factual framing only; any figure that
  can't be sourced is `null` and renders "not confirmed".
- 2026-08-03 STAGE 0 DONE (audit only, no code, nothing installed) — all money math already lives in
  `src/engine/`; no `irr`/`npv`/`pmt` anywhere; no `Loan` type (the model is a singleton `MasterLoan`
  with `rateTimeline: { effectiveDate, annualRatePct }[]`, plus `interestType` and `phases[]`); no
  router, no shadcn, no `src/components/ui/` directory — tabs are a `Tab` union in `useUiStore` and a
  conditional render in `App.tsx`, with zero URL state; Recharts for charts; `formatINR` exists but
  there is no currency *input* with Indian digit grouping.
- 2026-08-03 BLOCKED AT GATE 0 — four decisions outstanding before Stage 1:
  (1) engine location — spec says `src/domain/lending/`, CLAUDE.md says money math lives only in
  `src/engine/`; proposed `src/engine/lending/`.
  (2) Stage 1 framing — nothing scattered to extract, so `reducing-balance` would call the existing
  `amortize()`/`emi()` as its anchor and Stage 1 becomes additive (cashflow + IRR + registry).
  (3) "from a tracked loan" — one loan per dataset, so the picker has nothing to list; proposed a
  single "Use my loan" prefill using the rate active at `asOf`.
  (4) URL state — Stage 2 wants shareable state but forbids a second routing style and no router
  exists; proposed `history.replaceState` + `location.hash` scoped to the Compare tab.
  Also: Stage 6's container-query check would flag the whole Tailwind-breakpoint app.
  Proposed attachment: `compare` tab in the "The money" nav group, after `Closure`.
- 2026-08-04 GATE 0 CLEARED — all four decisions taken as proposed: (1) engine at
  `src/engine/lending/`, keeping CLAUDE.md's one money-math root; (2) Stage 1 additive — the
  reducing path calls the existing `amortize()`, the flat path `amortizeFlat()`, and a test asserts
  the schedule is row-for-row identical to calling `amortize()` directly, which is the regression
  anchor GATE 1 asked for; (3) a single "Use my loan" prefill using the rate active at `asOf`, no
  picker; (4) `history.replaceState` + `location.hash`, scoped to this page, with `useUiStore`
  opening on Compare when the hash says so and the page clearing the hash on unmount.
- 2026-08-04 STAGES 1-2 DONE — `src/engine/lending/`: `cashflow.ts` (monthly-period IRR by
  bisection, nominal p.a. and annual effective readings) and `cost.ts` (quote constructors for
  ₹-per-₹100-per-month / % per month / % p.a., upfront fees, `costOf`, `compareQuotes`). 12 new
  tests, 231 total. UI: `pages/Compare.tsx` in the "The money" group after Closure; `data/rates.ts`
  ships every comparison rate as `null` rendering "not confirmed" — no rate is written from memory.
  Verified in the browser: ₹2 per ₹100 per month on ₹1,00,000 over 12 months reports 41.7% real
  against its 24% headline; "Use my loan" prefills the tracked loan and reports its quoted rate back
  unchanged, which is the one-engine check.
- 2026-08-04 NOTE — the IRR solver works in monthly periods, not ACT/365 days. XIRR returned 9.10%
  for a loan actually quoted 9%, purely from 30-vs-31-day months; a comparison page cannot report
  the tracker's own rate back wrong. Monthly rests are also how Indian lenders state a rate.
- 2026-08-04 REMAINING on T-021 — stages 3-6 not built: no chart (the table carries the comparison),
  no per-borrower slice comparison, and `data/rates.ts` has no verified rates in it yet. Stage 6's
  container-query check still out of scope.

### T-022 — one engine: Dashboard/Schedule/People/Payments/Reports move to the pool
- 2026-08-04 DONE — the app ran two models at once and the Dashboard disagreed with itself: headline
  outstanding ₹24.78 L against ₹37.90 L in the per-person table directly beneath it (that table was
  already pooled). `src/engine/poolAsLoan.ts` projects a `PoolResult` into the `LoanResult` shape —
  per-person schedules from each row's shares, consolidated = the pool, rollups cut at `asOf`,
  blended rate = the rate in force. `useLoanResult` computes through it, so six consumers move
  without editing any page. 7 tests (238 total), tsc clean, eslint 0/0, verified in the browser:
  Schedule's lifetime interest now equals the Dashboard's, Reports' per-person figures equal
  Division's.
- 2026-08-04 NOT MIGRATED, deliberately — Scenarios stays on `computeLoan`: the pool engine has no
  `resetStrategy`, so its TENURE-vs-EMI comparison would collapse into identical rows. `computeLoan`
  itself stays too (it still models independent sub-loans and keeps its tests); nothing reads it for
  this loan's headline numbers any more.
- 2026-08-04 SURFACED, not caused — the Dashboard now shows the pool's negative-amortization warning
  (real: this loan capitalized interest through a 36-month moratorium), and the "Repaid to bank" KPI
  still means serviced-by-schedule rather than cash sent, which reads oddly beside the table's
  "Paid to bank" (₹25.73 L vs ₹1,99,330). Pre-existing wording, worth a rename.

### T-023 — financial-year view + Section 80E interest table
- 2026-08-04 DONE — `src/engine/fiscalYear.ts` groups the pooled schedule by Indian financial year
  (1 Apr – 31 Mar) and separates **interest charged** from **interest paid**, per year and per
  person. On this loan they differ by lakhs: FY2022-23 charged ₹3.89 L and ₹60,000 was paid, the
  rest capitalized through the moratorium. 80E is claimed on interest *paid*, so reporting the
  charged figure would overstate every claim. 8 tests (246 total).
- 2026-08-04 UI — Reports gains "Year by year" (CSV export includes the per-person split, via
  `exportFiscalYearCSV`) and "Section 80E — interest paid, by person". The 80E section states
  plainly that the figures are computed here, not issued by the lender — file the bank's own
  certificate and use this to check it or split a year between people. The capitalized column is
  conditional on any year having capitalized.
- 2026-08-04 ALSO — Dashboard KPI rename, closing the wording flagged under T-022: "Repaid to bank"
  → **"Accounted for"** (it read ₹25.73 L beside a table saying ₹1,99,330 actually paid) and
  "Interest paid" → **"Interest charged"**, caption "to date, paid or capitalized".
- 2026-08-04 COVERS part of Tranche 5 — the year-on-year interest view and a current-view export.
  Still open from that tranche: contribution-over-time, and export from other tabs.

### T-024 — contribution over time (completes Tranche 5)
- 2026-08-04 DONE — `src/engine/contribution.ts`: `contributionOverTime()` evaluates the settlement
  position at every installment date up to `asOf`, and `floatPeaks()` names who carried the most,
  for how long, and when it peaked. No position math of its own — each point calls
  `computeSettlement`, so the series ends exactly where the Settlement tab sits; a test asserts that
  field by field. 6 tests (252 total).
- 2026-08-04 UI — `FloatOverTimeChart` in `poolCharts.tsx`, on Settlement under "Who has been
  carrying it": one line per person against a zero baseline, above the line = money they are owed.
  On the seed loan Asha is ahead for 23 of 51 installments, peaking at ₹89,063.66 — which is the
  same figure the Positions table shows.
- 2026-08-04 AUDIT NOTE — `poolCharts` already had `ContributionTimeline`, but it plots what the
  *schedule attributes* per person (outstanding / interest / principal shares). This is the other
  half: what money each person *actually sent*. Both kept; doc comments now say which answers which.
- 2026-08-04 TRANCHE 5 CLOSED — period-over-period + YoY interest and current-view export shipped in
  T-023, contribution-over-time here.

### T-025 — write out the math behind every calculation
- 2026-08-04 DONE — `docs/math/` (7 docs, Anthropic house style: lead with the point, tables over
  prose, show the why). README (conventions + notation + reading order) · 01 foundations
  (decimal/rounding discipline, dates, 30U/360, rate conversion) · 02 EMI and the schedule (formula,
  `nper`, residual last row, the three reset strategies, prepayments, flat) · 03 dividing the loan
  (allocation, pooled period, largest-remainder `distribute`, stretch-by-stretch accrual, phases and
  capitalization, sub-loan model, projection) · 04 settlement (fair share from the real pot, minimal
  transfers, float over time) · 05 closure and scenarios (payoff economics, Shapley attribution,
  rate shocks) · 06 cost and reporting (IRR true cost, FY/80E, plain-language bridge, bank-PDF
  import) · 07 invariants (11 invariants with their tolerances *and why each differs*, the
  bank-schedule validation recipe with a debugging order, suite→coverage map).
- 2026-08-04 EXAMPLES ARE TESTED — every worked number in the docs is real engine output and is
  asserted in `src/engine/docs.test.ts` (15 cases, 267 total), so a doc cannot quietly go stale.
  Notable ones now pinned: ₹2-per-₹100-per-month is a "24%" quote that costs **46.6%** in
  bank terms; keeping the EMI through an 8.5%→9.5% reset costs ₹34,241 more and eight extra months;
  a pooled prepayment lowers **only** the prepayer's interest (scale-invariance of the proportional
  split), which the doc explains rather than just asserting.
- 2026-08-04 ALSO — `src/engine/README.md` file table extended to the ten modules added since it was
  written and pointed at `docs/math/`; stale "43 tests" corrected in `CLAUDE.md` and the engine README.

### T-026 — read the math inside the app ("The math" tab)
- 2026-08-04 DONE — `src/pages/Docs.tsx` renders `docs/math/` with `marked` (new dep, 18.x). Left
  rail of the eight docs, right pane the rendered doc; links between docs switch the pane instead of
  leaving the app, `#section` links scroll (marked no longer emits heading ids, so the page assigns
  them from the rendered headings). Registered in `useUiStore`'s `Tab`, `App.tsx` (lazy), and
  `lib/nav.ts` under **Setup & data** — the ⌘K palette picks it up from `NAV` with no second list.
- 2026-08-04 WHY `?raw` — the markdown is bundled at build time, so there is one copy of each doc and
  it is the copy `src/engine/docs.test.ts` asserts. It also keeps the `dangerouslySetInnerHTML` safe
  by construction: no user input, no runtime fetch, nothing between the file and the page.
- 2026-08-04 `MATH_DOCS` moved to `src/lib/mathDocs.ts` — a page that also exports data breaks fast
  refresh (same reason `storyColors.ts` exists). `.doc-prose` styles in `index.css`; wide tables
  scroll inside themselves so the page never scrolls sideways.
- 2026-08-04 TESTS — `src/pages/Docs.test.tsx` (4 cases, 271 total): renders, switches doc, markdown
  becomes real HTML, and **every cross-link between the docs resolves to a doc the page can open**.
  That last one caught a real dead link — `docs/math/README.md` pointed at `CLAUDE.md`, which the
  page cannot open, so the link would have navigated out of the app. Rewritten as prose.
- 2026-08-04 COST — Docs chunk 97.8 kB (34.3 kB gzip), lazy, downloaded only when the tab is opened.
- 2026-08-04 NOT VERIFIED IN A BROWSER — the Chrome extension was not connected and the devtools
  profile was locked, so this was verified by build + jsdom render tests, not by looking at it.

### T-027 — manual allocation entry that survives the repair (locks + phase editor)
- 2026-08-19 WHY — the repair was the bug. Typing one person's share breaks
  `sum(allocations) = principal`, which is fine; the only fix on offer was "Rescale to ₹X", and it
  scaled **every** row proportionally, including the figure just typed. Enter a share, click the
  one button that clears the warning, and your own number is gone.
- 2026-08-19 DONE — `locked?: boolean` on `Borrower` (one optional field, every saved dataset still
  imports). Typing an allocation auto-locks it: you typed it, you meant it. `balanceAllocations`
  (new `src/engine/rebalance.ts`) holds locked rows exactly and spreads the residue across the
  unlocked ones by largest remainder, reusing `distribute()` from `pool.ts` so the parts sum exactly.
- 2026-08-19 WHY A NEW FILE — `pool.ts` already imports `allocation.ts`, so putting this in
  `allocation.ts` would have closed an import cycle.
- 2026-08-19 REFUSES RATHER THAN GUESSES — every row locked, locked rows over budget, or `shares`
  mode (a pure weight mode with no control total): the banner says which, and **nothing is written**.
  A negative share is never produced.
- 2026-08-19 NO MUTATION ON KEYSTROKE — rebalancing while you type fights the typist and makes the
  field jump. The repair is one explicit action, and it is undoable from the toast.
- 2026-08-19 `rescaleAllocations` DELETED, not kept alongside — with nothing locked, balancing does
  exactly what rescaling did. Two buttons meaning almost the same thing is how a UI starts lying.
- 2026-08-19 ROUNDING FIX (found reviewing the first cut) — balancing always split to paise, so a
  loan with `roundTo: 'rupee'` got shares ending in paise and could not tie against the statement it
  was being reconciled to. `balanceAllocations` now takes `roundTo`; percentages stay at two places
  because a ratio is not money.
- 2026-08-19 WARN WHERE IT BREAKS (also from review) — changing the principal on **Loan setup**
  stranded the split configured on **People**, a different page, with no signal, while every
  person's schedule silently went wrong. Loan setup now shows the gap and offers the same repair.
- 2026-08-19 ALSO — Loan setup gained editors for `phases` (grace/EMI, fixed payment,
  capitalize-shortfall, auto-sorted by date), `roundTo` and `brokenPeriodInterest`. All three were
  in the model and reachable only by hand-editing storage; a loan with a moratorium could not be
  entered through the UI at all. A capitalizing grace phase warns that it is deliberate negative
  amortization.
- 2026-08-19 TESTS — `src/engine/rebalance.test.ts` (14) + 4 store cases, 289 total. Covered: locked
  value survives, unlocked keep their proportions, even split when all unlocked are zero, exact sum
  on 100÷3, whole-rupee posting, percent keeps paise, and each of the three refusals writing nothing.
- 2026-08-19 VERIFIED IN A BROWSER — typed a share, watched it lock, clicked Balance, and read the
  result back out of localStorage: the typed figure unchanged, every share a whole rupee, total
  equal to the principal. Fixtures are synthetic; the real loan stays in gitignored `docs/ref_files/`.
- 2026-08-19 KNOWN, LEFT — switching amount ↔ percent rewrites locked numbers. The proportion
  survives, but a row labelled "held exactly as entered" changes its digits. The honest fix is
  wording, not machinery.

## T-027 — production shape: backup, offline, CI, and a backend that fails closed

- 2026-08-20 WHY — the app was a good calculator that could not be shipped to anyone: no CI, no way
  to get data out of the browser it lived in, no service worker, and a backend whose every route
  was readable and writable by anyone who could reach port 8000.
- 2026-08-20 THE PRODUCT DECISION — ship the **static, no-account, local-first** app. Storing loan
  data server-side makes the operator a DPDP data fiduciary (consent, deletion, breach notice) and
  buys the user nothing that a backup file does not. The backend stays a self-host option.
  Written up in `docs/PRODUCT.md` and `docs/DEPLOY.md`.
- 2026-08-20 BACKUP/RESTORE — `src/lib/backup.ts`: versioned envelope, validation, a migration
  table that is empty on purpose so the next format change is a one-line add. Validation is real
  (this is a trust boundary: the file replaces everything) — principal, start date, tenure, rate
  timeline, every person's allocation. Lenient about provenance: a bare state dump from the old
  JSON export still imports. `components/BackupPanel.tsx` owns the picker and the confirm step.
- 2026-08-20 THE FAIL-CLOSED CALL, AND THE ONE I BACKED OUT OF — first cut ran open when
  `API_TOKENS` was unset and refused non-loopback callers. That is wrong under Docker: the port
  forward rewrites the peer address, so every request looks local and the guard protects nothing.
  Replaced with: **no tokens means storage is off** (503 on every data route). One forgotten
  environment variable must not be able to publish every dataset.
- 2026-08-20 OWNERSHIP — a token is an identity, `sha256(token)[:32]`; the secret never reaches the
  database. Every query filters on owner. Another owner's id returns **404, not 403** — a 403 would
  confirm the row exists. A write to a taken id is 409, never a takeover.
- 2026-08-20 RATE LIMIT — `backend/app/limits.py`, 20 analyses per token per hour. Each call is a
  Claude request over the PDF text plus one image per page; unmetered, one token is an open bill.
- 2026-08-20 PWA — `vite-plugin-pwa`, `autoUpdate`, 6 MB precache cap because pdf.js's worker is
  well over the 2 MB default and an offline app that cannot open its own import is not offline.
  67 entries, 2.9 MB. One SVG icon rather than a PNG ladder.
- 2026-08-20 ERROR BOUNDARY — a thrown render used to blank the app, and a blank app with data only
  in localStorage is indistinguishable from lost data. `ErrorBoundary` keeps the shell up and
  offers a raw localStorage dump *before* anything is cleared — the store itself may be the fault.
- 2026-08-20 CI — `.github/workflows/ci.yml`: lint, typecheck, Vitest, build, plus backend pytest.
  One file, no version matrix; a matrix would test npm, not this app.
- 2026-08-20 TESTS — 303 Vitest (14 new in `backup.test.ts`, each named for the loss it prevents)
  and 14 backend pytest (each named for the leak it prevents, including one owner failing to
  overwrite, delete or even confirm the existence of another's dataset, and a pre-ownership
  database keeping its rows through the migration). `tsc -b` clean, eslint 0/0, build green.
- 2026-08-20 KNOWN, LEFT — the sample loan is not labelled as a sample, so a first-time user cannot
  tell demo data from their own. Also not done: any hosted deploy (no domain chosen), and the 80E
  pack as a sellable PDF.
- 2026-08-20 VERIFIED IN A BROWSER (production build, `vite preview` :4173) — clicked Download
  backup and read the blob back: `format: loan-division-tracker/backup`, v1, the seed loan intact.
  Edited that file to ₹77,77,777 and a renamed person, fed it to the restore input, got the
  confirm ("3 people · 0 payments · exported 2026-08-20"), clicked through, and the People page
  then read **₹77,77,777.00** with the renamed person in the field — so restore reaches the UI, not
  just localStorage. A non-JSON file produced "Could not restore: that file is not JSON" and
  changed nothing. Service worker active and controlling, 65 entries precached, `/index.html`
  served from the workbox cache. Console clean, no errors or warnings. Reset to the sample loan
  afterwards; the browser is left holding seed data.
- 2026-08-20 OFFLINE, VERIFIED FOR REAL — killed the preview server, then reloaded the page. The
  worker served it: Dashboard rendered with the engine's own figures (₹50,00,000 borrowed,
  ₹11.59 L accounted for), and Schedule, Division, Your data and The math all opened, so the lazy
  route chunks are precached too. Only console error was the backend health probe's
  `ERR_CONNECTION_REFUSED`, which is the local-first fallback working.
- 2026-08-20 SAMPLE LOAN NOW LABELLED (the gap left above) — `lib/sampleData.ts` derives "is this
  still the demo" by comparing live state to the seed, rather than storing a flag: nothing to keep
  in sync, nothing to migrate, and the notice clears itself on the first real edit. That is also
  why it has no dismiss — a dismiss would hide a warning that is still true. Verified in a browser:
  present on the seed, gone the moment the principal was typed to 60,00,000, back after reset.
  311 tests.
- 2026-08-20 BACKEND VERIFIED AGAINST A REAL SERVER (uvicorn on :8001/:8002, not the test client) —
  with `API_TOKENS=tok-alice,tok-bob`: health reports `auth_ok` per token; no token and a wrong
  token both 401; Alice saved `d1`, Bob's list came back `[]`, Bob got 404 reading it, 409 trying
  to overwrite it and 404 deleting it, and Alice's copy was byte-identical afterwards. With
  `API_TOKENS` empty: `storage_enabled:false`, every data route 503 — including with a valid-looking
  token — and the startup warning printed. Rate limit at `AI_RATE_LIMIT=2`: third analysis 429 with
  `retry-after: 3600`.
- 2026-08-20 BUG FOUND WHILE PROBING, FIXED — a corrupt upload returned **500 with a stack trace**
  because `extract_text`/`render_images` sat outside the try that maps failures to a status. The UI
  showed "Backend returned 500" for what is just the wrong file. Now 400, "could not read that PDF:
  Failed to open stream". Two cases added; 16 backend tests.

### T-028 — Readable Excel export, every sheet, and a timeline of the movements
- 2026-09-04 OPENED — the Excel export was one unformatted sheet of raw numbers (`aoa_to_sheet`,
  no widths, no currency format, dates as text), and it only ever covered the schedule on screen.
  Nothing in the app plotted *when* money actually moved.
- 2026-09-04 DONE — `src/lib/exportWorkbook.ts`: pure `workbookSheets()` builds ten sheets
  (Summary, People, Rate timeline, Timeline, Financial years, Section 80E, one schedule per person
  plus the consolidated one), `buildWorkbook()` turns specs into a workbook, `writeWorkbook()`
  writes the file. Money is a real number cell in `"₹"#,##,##0.00` (Indian lakh grouping — Excel
  repeats the leftmost separator), dates are real date cells, every sheet gets column widths, a
  header autofilter and a totals row. Reports has an **Export Excel** button; the Schedule page's
  Excel button now goes through the same sheet builder, so the two cannot drift.
  Cell *styling* (bold, fills) is SheetJS Pro — absent rather than faked.
- 2026-09-04 SAME TICKET — `src/lib/ledger.ts` lifts the movement list out of the Ledger page so
  the page, the new `TransactionTimeline` chart and the Excel Timeline sheet all read one list and
  one running paid-to-bank total. Chart: every movement on a real time axis at its own amount,
  scattered by kind, the cumulative-to-bank step line on the right axis, rate changes as dashed
  verticals.
- 2026-09-04 BUG FOUND BY THE ROUND-TRIP TEST — a `TOTAL` label in a date column was being fed to
  `new Date()`, and SheetJS wrote an Invalid Date that made the file refuse to open. Fixed: a
  string only becomes a date cell if it matches `YYYY-MM-DD`.
- 2026-09-04 VERIFIED — 329 Vitest (26 new: sheet composition, Excel's name rules, ledger totals,
  Ledger page mounts with and without movements, and a real `write` → `read` round trip asserting
  the money cell is `t:'n'` with a rupee format, the due date is a date cell, and every sheet has
  widths + a filter). `tsc -b` clean, eslint 0, build green. A generated sample workbook's
  `styles.xml` carries `formatCode="&quot;₹&quot;#,##,##0.00"`.
  **Not verified in a browser** — the Chrome extension is not connected in this session and the
  devtools profile was locked, so the download click itself is untested.

