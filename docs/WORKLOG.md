# Worklog

## 2026-10-05 — Every page gets an address, and one portal over the private reference folder

**Summary:** the app navigated by a `Tab` union with no URL, so there was no way to send someone —
or a page — to anything but the Dashboard. Every page is now addressable by hash. Alongside it,
`docs/ref_files/` (gitignored, never committed) gained a generated front door: one searchable page
over every private artifact plus every app page, including an all-charts-one-scroll view.

**Changes (committed):**
- `src/store/useUiStore.ts` — `TABS` exported as data so `tabFromHash()` can validate against the
  real list instead of trusting the address bar; `setTab` writes the page name back with
  `replaceState`; a module-level `hashchange` listener follows the back button and pasted links.
- `src/pages/Compare.tsx` — the unmount hash-clear is **deleted**. It existed because the store
  read only `#compare`; now that every page writes its own name, clearing on the way out would
  unnavigate the page you just opened.
- `src/store/useUiStore.test.ts` (new, 9 cases) — the named page, Compare through its own query
  string, five junk hashes falling back to Dashboard, the write-on-navigate, and the hashchange.

**Changes (local only, inside the gitignored folder):**
- `03-scripts/build_portal.mjs` (new) → `04-output/PORTAL.html`. Scans the folder, so a new
  artifact is searchable the moment its script writes it; a `DESC` table says what each known file
  is and whether the 2026-09-08 closure superseded it. Viewer: HTML/PDF framed, SVG and images
  inline, Markdown through the `marked` the app already depends on, CSV as a table, JSON
  pretty-printed. `ref_files/README.md` documents it.

**Decisions:**
- The portal holds **no figures of its own** — every number it shows comes from the artifact it
  embeds. A portal that restated the totals would be one more thing to drift from the documents.
- `password.txt` is catalogued but deliberately not linked and not previewable. Rendering a
  credential in a browser tab is a new way to leak it.
- Generated, not hand-written, because `INDEX.html` is hand-maintained and goes stale the moment a
  script writes a new file.
- Still not a router. One navigation model (the `Tab` union); the hash is a projection of it.

**Verification:**
- `npm test` — 23 files, **339 passed** (329 before).
- `npm run build` — `tsc -b` + vite clean, PWA precache 68 entries.
- `npm run lint` — clean.
- In Chrome against `npm run dev`: the portal served at
  `/docs/ref_files/04-output/PORTAL.html`, search filtered 70 → 1 on "closure", CLOSURE-2026.md
  rendered through marked with 11 tables, the parsed-statement CSV as 58 rows × 11 columns, the
  three SVGs and five dashboards framed, and all four app frames (`#dashboard` `#insights`
  `#story` `#ledger`) rendered **their own page** — which is the deep-link change working.
- **Leak check:** `git log --all -- 'docs/ref_files/*'` is empty; a grep of every reachable commit
  for the account number, the second bank account, the recipient names, the lender and every headline
  figure returns nothing. Only hits anywhere: "Splitwise, Khatabook" as app names in
  `docs/prompts/extract-payments-from-receipts.md`, and the placeholder UTR `000000000000`.


## 2026-09-04 — The Excel export people can actually read, and a timeline of the money (T-028)

**Summary:** the Excel button wrote one sheet of raw numbers — no widths, no currency format, dates
as text, and only the schedule currently on screen. Now every Excel path goes through one sheet
builder, and Reports exports the whole app as ten formatted sheets. Separately, the Ledger page
gained a chart: every recorded movement on a real time axis, at its own amount.

**Changes:**
- `src/lib/exportWorkbook.ts` (new) — `workbookSheets()` (pure, tested) → `buildWorkbook()` →
  `writeWorkbook()`. Sheets: Summary · People · Rate timeline · Timeline · Financial years ·
  Section 80E · one schedule per person + the consolidated one.
- `src/lib/export.ts` — `exportScheduleXLSX` now delegates to the same `scheduleSheet()`, so the
  one-sheet and the full export cannot drift apart.
- `src/lib/ledger.ts` (new) — `buildLedger()` + `withRunningToBank()`, lifted out of the Ledger
  page. Three consumers, one definition of "reached the bank".
- `src/components/ledgerCharts.tsx` (new) — `TransactionTimeline`: scatter by kind, cumulative
  step line on the right axis, rate changes as dashed verticals, tooltip naming who paid whom.
- `src/pages/Ledger.tsx` — uses the shared builder; new Timeline section above the table, and it
  follows the person filter. `src/pages/Reports.tsx` — Export Excel button.
- Tests (+26, 329 total): `exportWorkbook.test.ts`, `ledger.test.ts`, `Ledger.test.tsx`.

**Decisions:**
- Money is a number cell with a number format, never a pre-formatted string. A string cannot be
  summed, and the whole point of handing someone Excel is that they will re-add it themselves.
- `"₹"#,##,##0.00` for the lakh/crore grouping — Excel repeats the leftmost separator. SheetJS's
  own formatter cannot parse that pattern, which is why the check reads `styles.xml`, not
  `format_cell`.
- No bold, no fills: cell styling is a SheetJS Pro feature. An autofilter and a totals row do the
  same job in the community build, and faking headers with unicode would be worse than plain.
- Timestamped X axis, not one tick per movement, so a three-month gap in payments looks like one.

**Follow-ups:**
- [ ] The download click itself is unverified in a browser — the Chrome extension was not connected
      and the devtools profile was locked this session.


## 2026-08-04 (later still) — "The math" tab: the docs, inside the app (T-026)

**Summary:** `docs/math/` was readable on disk only — which meant the screen where a surprising
figure appears was the one place the explanation was missing. New tab **The math** under Setup &
data renders the eight docs with `marked`.

**Changes:**
- `src/pages/Docs.tsx` (new) — doc rail + rendered pane. Cross-links between docs switch the pane
  rather than leaving the app; `#section` links scroll (marked no longer emits heading ids, so the
  page assigns them from the rendered headings).
- `src/lib/mathDocs.ts` (new) — the docs as data, imported `?raw` at build time. Separate module
  because a page that also exports data breaks fast refresh.
- `src/index.css` — `.doc-prose`: app type scale, readable measure, tables that scroll inside
  themselves so the page never scrolls sideways.
- Wiring: `useUiStore` `Tab`, `App.tsx` lazy route, `lib/nav.ts`. The ⌘K palette needed nothing — it
  builds from `NAV`.
- `src/pages/Docs.test.tsx` (new, 4 cases, 271 total). Dep: `marked` 18.x. Docs chunk 97.8 kB
  (34.3 kB gzip), lazy.

**What the link test caught:** `docs/math/README.md` linked to `CLAUDE.md`, which the page cannot
open — in the app that link would have navigated out of the SPA. Rewritten as prose. The test now
asserts every doc links only to docs the page can open.

**Not verified in a browser** — the Chrome extension was not connected and the devtools profile was
locked by a running instance, so this rests on the build and jsdom render tests. Worth a look at
`http://localhost:5173` before trusting the styling.

## 2026-08-04 (later) — the math, written out (T-025)

**Summary:** `docs/math/` — seven docs covering every calculation the engine performs: the formula,
why that formula and not another, a worked example with real output, and the invariant it must
satisfy. Reference material, in the house style (lead with the point, tables over prose, show the
why), so a surprising figure on screen can be traced to the arithmetic that produced it.

**Structure:** README (conventions, notation, reading order) · 01 foundations · 02 EMI and the
schedule · 03 dividing the loan · 04 who owes whom · 05 closure and scenarios · 06 cost and
reporting · 07 invariants and validation.

**Changes:**
- `docs/math/*.md` (new, 8 files) — every engine module documented with file:line pointers into the
  source, so the doc and the code stay findable from each other.
- `src/engine/docs.test.ts` (new) — asserts every worked number quoted in the docs. 15 cases, 267
  total. The docs are now a tested artefact rather than prose that decays.
- `src/engine/README.md` — file table extended to the ten modules added since it was written
  (pool, poolAsLoan, settlement, contribution, closure, counterfactual, fiscalYear, explain,
  lending/), and pointed at `docs/math/`.
- `CLAUDE.md` — docs pointer added; the stale "43 tests" corrected to 267.

**Things the writing surfaced:**
- The pooled model is **scale-invariant**: interest and the scheduled payment are divided on the
  same weights, so one person's balance change cannot leak onto another's. Verified — Asha prepaying
  ₹50,000 cuts her interest by ₹1,893.67 and leaves Bala's identical to the paisa. That is the
  fairness property the model was chosen for, and it was never written down.
- The pooled engine **re-solves the installment each period** rather than fixing the EMI like
  `amortize()` does, so a prepayment shows up as a lower installment, not an earlier finish. Worth
  knowing before comparing the two models' output.
- The invariant tolerances (exact / ₹0.01 / ₹1-per-person / ₹1) are not arbitrary and now say why
  each is what it is — construction vs comparison vs human-facing threshold.

## 2026-08-03 (later) — "Explain" tab: the loan in plain English (T-019)

**Summary:** A layman's view of the loan — what happened to it, why it costs what it does, and where
it stands — built on the imported bank-schedule data and the engines that already existed. New tab
**Explain**, second in the nav.

**What it answers, in order:** what you borrowed vs what you repay (and rupees repaid per rupee
borrowed) · why the debt grew before it shrank, with the moratorium and the peak · where all the
money goes, as a waterfall built cause by cause · what the rate did · where it stands today · who is
paying for it, per person · what closing today would save.

**Changes:**
- `src/engine/explain.ts` (new, pure) — `explainLoan()` assembles the narrative facts: headline
  totals, the capitalization story, a `MoneyStep[]` bridge, the rate journey, and progress as at the
  reference date. Nothing simulated; every figure derives from pool/counterfactual results.
- `src/components/storyCharts.tsx` (new) — `MoneyBridge` (waterfall: the total built up cause by
  cause, which a pie cannot show) and `RateJourneyChart` (a `stepAfter` staircase, because a rate
  holds flat until reset and a sloping line would imply drift). `src/lib/storyColors.ts` holds the
  fixed hue order outside the component so fast refresh still works.
- `src/pages/Story.tsx` (new) — registered in `App.tsx`, `useUiStore`'s `Tab`, and the palette.
  Reuses `PoolBalanceChart`; cross-links to Insights / Settlement / Closure / Division.
- 219 tests (+13). `tsc -b` clean, eslint 0/0, build green.

**Colour was computed, not eyeballed.** Ran the dataviz validator over the candidate Catppuccin
steps. The first pick (blue/yellow/peach/red) failed hard — peach↔yellow ΔE 1.7 under deuteranopia
and 9.7 even with full colour vision. Settled on `blue → peach → mauve → teal`, fixed order, never
cycled: light passes every check; dark passes CVD separation and the normal-vision floor but misses
the lightness band, as every Mocha pastel does — a property of the locked design system. Compensated
as the method requires: direct value label on every bar plus the same figures repeated as text.

**Three bugs the tests did not catch — reading the rendered page did.** This is the argument for
step 7 of the procedure:
1. *"−21.3% of the borrowed amount has been repaid."* `disbursed − outstanding` goes negative
   whenever capitalization has pushed the balance above the disbursement — most of this loan's life.
   Progress now measures against the high-water mark, degenerating to the ordinary meaning on a loan
   that never capitalizes.
2. *"₹13.71 L paid, of which ₹20.38 L went on interest"* — "of which" was simply false: that interest
   was charged, not paid. Reworded. My first fix then over-corrected into asserting interest always
   exceeds payments, which only holds during the moratorium; a test now pins both directions.
3. *"avoids 100% of the interest still to come"* — true of any closure, therefore useless. Now stated
   as the saving against the held-to-term total.

Mobile then caught a fourth: five sentence-length axis labels collided into a smear at 390px, so
`MoneyStep` gained a `short` label for the axis while the full wording stays in the list below.
Verified at 390px in both themes.

## 2026-08-03 — Dev-server bring-up on Windows + stale-dependent-state audit (T-015)

**Summary:** Brought the app up on the Windows box, drove every page and the real bank-PDF import in
Chrome, then chased one reported allocation gap down to a class of bug and swept the whole app for it.
Six fixes. Branch `feat/shared-pool-division`; nothing pushed.

**Environment:** `node_modules` was stale/partial from the Linux machine (no `.bin`); `npm install`
repaired it (317 packages). `npm test` 184→197, `tsc -b` clean, `npm run build` green.
Dev server http://localhost:5173. The chrome-devtools MCP profile was held by a stale browser —
killed the `chrome-devtools-mcp\chrome-profile` processes (its own cache Chrome, not the user's).

**Verification pass (before any change):** all 14 tabs render, no JS errors. Only console error is
`GET localhost:8000/api/health ERR_CONNECTION_REFUSED` — backend off, local-first fallback works
(Import badge reads "local parser"). Exports all fire: CSV 12 KB, XLSX 65 KB, 3 statement PDFs,
3 `.ics`, JSON backup. Loaded `docs/ref_files/<schedule>.pdf` through the real file picker: detected
as a full schedule report and reconciled **to the rupee** against the report's own summary — total
payment, gross interest, capitalized total, peak balance (ins.36) and payoff (ins.51) all exact.

**The bug and its class.** People showed an "Under-allocated by …" banner. `setAllocationMode`
swapped the *unit* without converting the *numbers*: percent 50/30/20 was reread as ₹50/₹30/₹20, so
the gap was exactly `principal − 100`. Not an import bug. That framing — **state changed in one
place, dependent state left stale or reinterpreted** — turned out to describe five more.

**Changes:**
- `src/engine/allocation.ts` — `convertAllocations()` (into `amount`: materialise the rupee split,
  residue on the last person; into `percent`/`shares`: normalise weights to 100, even split when all
  weights are zero) and `rescaleAmounts()` (proportional rescale onto a changed principal).
- `src/store/useLoanStore.ts` — `setAllocationMode` converts borrower values; new
  `rescaleAllocations()`; `removeBorrower` also drops payments whose `paidTo` is the departing person
  (its own comment already claimed this) — those never reach the bank and can never settle.
- `src/pages/People.tsx` — "Rescale to ₹…" button on the gap banner (amount mode).
- `src/pages/Reports.tsx` — one `snapshotData()` for Export JSON *and* Save-to-server, now including
  `settlements`. Both previously omitted it; `PersistedState.settlements` is optional for import
  back-compat, so TypeScript never flagged the silent data loss.
- `src/lib/borrowers.ts` (new) — `resolveBorrowerId`, applied at render *and* on save in
  `Ledger.tsx` (×4 fields), `Payments.tsx`, `Import.tsx`, so a `<select>`'s displayed value and the
  saved id cannot diverge.
- `src/pages/Ledger.tsx` — `paidTo` falls back to `bank` when it equals the payer (self-reimbursement
  was recordable by picking a target then changing "Who paid"); entries carry `fromId`/`toId` so the
  movement filter matches ids, not display names.
- Tests: `engine.test.ts` +6 (mode conversion, rescale), `store/useLoanStore.test.ts` (new) — store
  invariants incl. the removal filter and `resolveBorrowerId`. 197 total.

**Verified in-browser after the fixes:** rescale produces a 50/30/20 rupee split summing exactly to
the imported principal; percent→shares→amount→percent round-trip clean; over-typing one person's
amount flags "Over-allocated by …" with the right figure; exported JSON now carries `settlements`;
removing a person takes their inbound reimbursement with them; after a removal every select's value
is present in its own options.

**Then, same session — T-016 (per-person to date) and T-017 (lint + rate-only parser):**
- `engine/pool.ts::poolTotalsAsOf(pool, asOf)` (new, pure) + `PoolBorrowerToDate` — the pooled result
  cut at a date rather than summed over the whole schedule.
- `components/PerPersonToDate.tsx` (new) on the Dashboard: person · share of loan · paid to bank ·
  interest to date · principal repaid · outstanding, with a totals row. `paidToBank` comes from the
  settlement report (money actually sent) while the rest is what the schedule charges them; the
  banner says so, because conflating the two is the whole reason the Settlement tab exists.
- `pages/Division.tsx` — `<tfoot>` total on the re-division worksheet, over the **filtered** range
  rather than the paged-in rows, so "Show 36 more" cannot change the total.
- `pdfParseCore.ts` — `parseDate` now reads the hyphenated `07-Mar-2022` form, and `rowsFromLines`
  carries the last date forward two lines so a rate printed *under* its date is picked up. That is
  why "Just the rates instead" found nothing on a schedule report; it works now.
- `CommandPalette.tsx` rebuilt as outer (⌘K listener) + inner `Palette` that mounts on open, which
  deletes both `set-state-in-effect` errors; its JSON-export command was a third site dropping
  `settlements` — fixed. `poolCharts.tsx::CrossoverChart` re-derived as a memoized `reduce`;
  `counterfactual.ts::stripMoratorium` simplified. `npx eslint src/` now reports 0 errors, 0 warnings.
- 197 → **204 tests**. Cross-checks: the new table's interest-to-date total equals Division's
  "interest charged to date", its outstanding total equals Division's "outstanding now" and the
  Closure payoff, and the worksheet's all-periods total equals the bank report's gross interest.

**T-018 — the `Reconciliation drift` banner was a false positive.** Earlier notes called it "expected
for this loan"; that was wrong. `loan.ts` compared the sum of per-person interest against the whole
loan amortized once, but built that reference **without payments** while the per-person schedules fold
prepayments in. Deleting the single imported lump payment made the banner vanish — the "drift" was the
interest that prepayment saved, dressed up as an error, on a check whose tolerance is a rupee a head.
Folding the same prepayments into the reference did not fix it and should not have: a lump against one
person's slice shortens their small schedule far more than the same lump shortens the master balance,
so the models are genuinely incomparable once payments exist. Reconciliation now compares the
**payment-free baseline** on both sides — the question it was built to answer (is the split and its
rounding right?), independent of repayment history. Baselines are only re-derived when payments exist.
+2 tests (206). Verified: banner gone with the lump payment restored, `Allocation: Balanced`, and the
check still fails on a real allocation gap while payments exist.

**Notes / not done:**
- Per-person `startDate` / `tenureMonthsOverride` still move the two sides apart, legitimately — the
  banner text already says to check overrides.
- Dashboard/Schedule/Reports still run the old independent-sub-loan engine, so their totals differ
  from Division/Settlement/Closure for this loan. The new per-person table reads the pool engine so
  the Dashboard has at least one per-person view that agrees. Migrating the rest is an open question.

## 2026-07-24 13:45 — Shared-pool division, early closure, 200+ feature backlog

**Summary:** Reworked the app to model the real loan — one bank balance whose interest is re-divided
across three borrowers — and shipped Division / Ledger / Settlement / Closure tabs, a full-loan PDF
import, and a 204-feature backlog. All on branch `feat/shared-pool-division`; nothing pushed.

**Changes:**
- `src/engine/pool.ts` (new) — pooled balance, interest re-divided pro-rata by outstanding;
  grace/EMI phases, capitalization (moratorium), 30U/360 mid-period rate + payment proration,
  broken-period interest. Reproduces the real bank schedule to the rupee (142 installments).
- `src/engine/settlement.ts` (new) — who-owes-whom; divides what actually reached the bank so
  positions net to zero; minimal-transfer settle-up.
- `src/engine/closure.ts` (new) — early-closure economics: payoff, interest saved vs term, per-person
  settlement, RBI foreclosure-charge note.
- `src/engine/dates.ts` — `days30U360`; `types.ts` — LoanPhase/Settlement/pool+closure types.
- `src/lib/bankSchedule.ts` (new) + `bankScheduleToLoan()` — parse a bank "Schedule Details" report
  and build a MasterLoan; `Import.tsx` detects it and loads the whole loan (review-first).
- `src/lib/pdfParse.ts` — de-rotate `/Rotate 90` pages (browser pdf.js was scrambling the table).
- `src/lib/tableTools.ts` + `components/TableToolbar.tsx` — date-range / FY quick-range filtering and
  click-to-sort; wired into the Division worksheet.
- `src/pages/Division|Ledger|Settlement|Closure.tsx` (new); `components/poolCharts.tsx` (new charts).
- `docs/FEATURE-ANALYSIS.md` (new) — 204 features across 5 lenses (accountant, economist, data
  analyst/engineer/scientist) with a tranche build order.
- `STATUS.md` — full resume state.

**Decisions:**
- Fixed principal split, interest follows balance (user choice) — whoever repays faster carries less
  future interest. Added a second engine mode rather than touching `amortize.ts`; its
  negative-amortization guard stays, and existing pages keep the old engine (they show a drift warning
  for this loan — expected).
- Seed stays a generic demo; the real loan loads at runtime so no real figures enter the public repo.
- Real-loan reconciliation runs as gitignored `*.localcheck.ts` (`npm run test:local`); committed
  suites use synthetic fixtures.

**Bugs found & fixed (several only surfaced against real data / in a real browser):**
- `regular` payments were double-counted; settlement model collapsed everyone to debtors and reported
  "square" while someone was owed; sub-rupee dust demanded transfers; a rounding tail spawned a 143rd
  installment; two PII leaks I had created (unignored `REFERENCE-FILES.md`, real IDs in a prompt
  example); the `/Rotate 90` PDF extraction.

**Follow-ups:**
- [ ] Tranche 4: `src/engine/counterfactual.ts` — no-moratorium / fixed-rate scenarios + cost-driver
  attribution → Insights tab.
- [ ] Tranches 5–7: data-analyst pack, data-engineer exports/backup, accountant 80E certificate.
- [ ] Machine was RAM-starved; run tests with `NODE_OPTIONS=--max-old-space-size=768 vitest --pool=threads --no-file-parallelism`.
- [ ] Not pushed / not merged to `main` by request.

## 2026-06-18 13:20 — Docker stack + backend (SQLite storage + Claude PDF validation)

**Summary:** Containerized the app and added an optional FastAPI backend for server-side storage and Claude-powered PDF validation. Decisions (asked): Claude CLI (subscription) · backend SQLite on a volume · PDF as text + page images. Verified the full stack end-to-end in containers. No deploy — local Docker only.

**Changes:**
- **Docker (T-013):** multi-stage `Dockerfile` (node build → nginx), `nginx.conf` (SPA + immutable assets + gzip), `.dockerignore`, `docker-compose.yml` (web :8090 + backend :8000 + `loan-data` volume + read-only `~/.claude` mount). Built & verified.
- **Backend (T-014):** `backend/` FastAPI — `db.py` (SQLite datasets + findings), `pdf.py` (PyMuPDF text + page PNGs), `ai.py` (Claude CLI subprocess default, Anthropic API switch), `main.py` (health, datasets CRUD, `/api/pdf/analyze`, findings). `backend/Dockerfile` (node base + Python + claude CLI).
- **Frontend:** `src/lib/api.ts` client; `Import.tsx` now calls the AI backend (extract + reason + validate), shows Claude's summary/validation/conventions, applies detected conventions on accept, and falls back to the local regex parser when the backend is down; `Reports.tsx` Save/Load to server. `.env.example`; README + `docs/AI-AND-BACKEND.md`.

**Verified in-browser/containers:**
- `docker compose up -d --build` → web 8090 + backend 8000 healthy.
- Upload sample PDF → Claude (via CLI in the container, host auth mounted) returned the 3-row timeline AND flagged mixed date formats + missing interest-type/day-count/principal/tenure/prepayment terms; finding stored.
- Reports → Save to server persisted the dataset to SQLite on the volume; reload works.

**Decisions:**
- AI key never reaches the browser — backend holds it / uses the host Claude login; local mode keeps the PDF on-device.
- App stays local-first: backend is additive; Import + storage degrade gracefully when it's off.

## 2026-06-18 12:45 — Full-feature test pass + fixes (T-012)

**Summary:** Restarted the local app and exercised every page/feature in a real browser. All 9 pages load with a clean console. Found and fixed one real bug and one best-practice notice; verified recorded payments flow into per-person schedules. 43 tests green.

**Changes:**
- **Fix — prepayment New EMI** (`src/engine/prepayment.ts`): the what-if showed the lump-inflated installment (regular EMI + prepaid amount, ~₹5,22,092) instead of the steady-state EMI (~₹22,092). Now reports the first regular installment after the fold. +1 regression assertion in `engine.test.ts`.
- **Fix — autocomplete notice** (`src/components/ui.tsx`): `Input`/`Select` default to `autocomplete="off"`; cleared the Chrome console notice.

**Verified in-browser:**
- All tabs render (Dashboard/People/Loan Setup/Schedule/Payments/Scenarios/Import/Reports/History); lazy chunks load; console clean.
- T-005 live: recording a ₹5L prepayment for Asha shortened her schedule 240→149 installments in People; Bala/Chitra unchanged.
- New EMI now ₹22,092.77 (was ₹5,22,092.77).

## 2026-06-18 11:57 — Close remaining follow-ups (T-005/006/007) + ticket ledger

**Summary:** Completed the three open follow-ups and started an append-only ticket ledger (`docs/TICKETS.md`). No deploy. 43 tests green; main bundle cut ~5× on gzip.

**Changes:**
- **T-005 payments→rollups:** `computeLoan`/`computeBorrowerSchedule` accept `payments`; prepayment/partial/foreclosure fold into amortization (foreclosure clears the balance via capped prepayment); `useLoanResult` passes `payments`. +2 engine tests.
- **T-006 code-split:** `src/lib/export.ts` loads SheetJS/jsPDF via dynamic `import()`; route pages `lazy()` + `Suspense` skeleton in `App.tsx`. Main bundle ~1.4 MB → ~255 KB (gzip ~449 KB → ~85 KB); Recharts/pdf.js/xlsx/jspdf now on-demand chunks; chunk-size warning gone.
- **T-007 mobile schedule:** `ScheduleTable` renders table on md+ and card-per-row under md, both with the worksheet. Verified at 390px.
- `docs/TICKETS.md` — append-only ledger (T-001…T-007 done; T-008…T-011 backlog). `docs/UI-UX-APPLIED.md` follow-ups appended with resolution notes (kept originals).

**Decisions:**
- Foreclosure modeled as a prepayment capped to outstanding (engine already clamps `min(amount, balance)`), so it closes the share cleanly.
- Flat-interest schedules deliberately ignore prepayments (interest is on original principal) — documented in `computeBorrowerSchedule`.
- Ticket ledger is append-only by instruction: status changes are new dated lines, never edits/deletes.

## 2026-06-18 11:45 — UI/UX pass: apply the general best-practice checklist

**Summary:** Applied the high-value items from `~/coding/docs/features/UI-UX-FEATURES.md` to the app and documented the mapping in `docs/UI-UX-APPLIED.md`. Verified in-browser (command palette, toast+undo, inline validation) and confirmed the Chrome autofill console notice is gone. 41 tests still green.

**Changes:**
- `src/store/useUiStore.ts` — ephemeral UI store: tab nav, command-palette state, toast queue
- `src/components/Toasts.tsx` — `aria-live` toast viewport (success/error/info, actionable Undo)
- `src/components/CommandPalette.tsx` — ⌘K/Ctrl-K fuzzy nav + quick actions, focus-trapped, keyboard-driven
- `src/components/ui.tsx` — `Field` now associates `<label htmlFor>` with an auto-id via context; `Input`/`Select` get real `id`/`name`, `aria-invalid`, `aria-describedby`; inline `error=` support
- `src/App.tsx` — skip-link, landmark labels, focus-to-main on tab change, "Search ⌘K" affordance, mounts Toasts + CommandPalette; nav state moved to the UI store
- `src/index.css` — `prefers-reduced-motion` guard; `useLoanStore.ts` — initial theme from `prefers-color-scheme`
- Pages wired to toasts (Payments/Import/Reports/Schedule), undo-on-delete + validation (People/LoanSetup), `restoreBorrower` added
- `docs/UI-UX-APPLIED.md` — checklist→implementation mapping with file refs; README links it

**Decisions:**
- Forgiveness over confirmation: soft-delete + Undo toast for removing a person, rather than a blocking modal.
- Nav state lifted into a tiny non-persisted UI store so the command palette can route without prop-drilling.
- Replaced `alert()` on bad import with a non-blocking error toast + JSON shape check.

**Follow-ups (unchanged):**
- [ ] Card-per-row schedule on phones (currently bounded horizontal scroll)
- [ ] Code-split export/PDF libs to trim the ~1.4MB main chunk
- [ ] Wire recorded payments into the as-of rollups

## 2026-06-18 11:36 — Stage 3: import, scenarios, audit, milestones

**Summary:** Completed Stage 3. Added browser PDF ingestion, what-if scenarios with a rate-shock slider, an audit trail, and milestone markers. Verified the whole flow in a real browser (uploaded a generated bank PDF → parsed → accepted → audit entry) and pushed. 41 tests green.

**Changes:**
- `src/lib/pdfParseCore.ts` + `pdfParse.ts` — pure date/rate parsers (DOM-free, unit-tested) split from the pdf.js extraction layer (coordinate-grouped line reconstruction)
- `src/pages/Import.tsx` — parse-then-confirm editable rate table + raw-text manual fallback
- `src/lib/scenarios.ts` + `src/pages/Scenarios.tsx` — rate-shock slider, Extend-tenure vs Raise-EMI comparison with deltas
- `src/store/useAuditStore.ts` + `src/lib/useAuditRecorder.ts` + `src/pages/History.tsx` — persisted audit log via store subscription/diff
- `src/lib/milestones.ts` + `src/components/Milestones.tsx` — progress markers + browser Notification, on the dashboard
- `src/lib/pdfParse.test.ts` — 12 new tests; App nav extended; README/LoanSetup updated

**Decisions:**
- Split pure parsers from pdf.js so they're testable in Node (pdfjs pulls in DOMMatrix/canvas which jsdom lacks).
- Rate shock applies to the whole timeline (models a shifted rate environment), not just future entries — otherwise it's a no-op on past-dated seeds.
- Audit kept in a separate persisted store + subscribe diff rather than wiring logging into every action.

**Follow-ups:**
- [ ] Code-split export/pdf libs to trim the 1.4MB main chunk
- [ ] Add `id`/`name` to form inputs (Chrome autofill best-practice notice, 7 fields)
- [ ] Wire recorded payments into the as-of rollups (currently projection-based)

## 2026-06-18 11:24 — Loan Division Tracker: Stages 1 & 2 built and shipped

**Summary:** Built a browser-based React app that manages one bank loan divided among several people with variable-rate EMI tracking. Completed Stage 1 (pure decimal-safe calculation engine, 29 tests green) and Stage 2 (full transparent multi-borrower UI), verified end-to-end in a real browser, and pushed both to a new public GitHub repo.

**Changes:**
- `src/engine/*` — decimal.js money math, reducing-balance EMI + `nper` tenure solve, variable-rate amortization with TENURE/EMI/COMBINATION reset strategies, last-EMI residual, negative-amortization guard, flat-interest path, allocation (amount/percent/shares) + reconciliation, prepayment simulation, top-level `computeLoan` (per-person + consolidated + rollups)
- `src/engine/engine.test.ts` — 29 Vitest cases incl. the 3-person / 2-reset reconciliation acceptance check
- `src/store/useLoanStore.ts` — Zustand + localStorage persistence, 3-person ₹50L seed
- `src/pages/*` — Dashboard, People, Loan Setup, Schedule, Payments, Reports
- `src/components/*` — UI primitives, KPI cards, Recharts charts, accountant's-worksheet schedule table (expandable per-row math)
- `src/lib/export.ts` — CSV/Excel (SheetJS), statement PDF (jsPDF), .ics, JSON backup
- Tailwind v4 Catppuccin Latte/Mocha theme; README + engine README + this worklog

**Decisions:**
- Conventions confirmed with user: INR ₹ (en-IN); rate reset = extend tenure first then raise EMI at cap; monthly reducing balance (daily/365 + flat also supported); shared disbursement date with per-person override.
- All money math isolated in a pure, unit-tested engine — UI never computes inline (auditability).
- Swapped vulnerable npm `xlsx` for the official SheetJS CDN tarball (0 vulns).
- Crossover defined as the first EMI whose principal portion exceeds its interest portion (period-based, not cumulative).
- Repo: https://github.com/SathishKumarAI/loan-division-tracker (public).

**Follow-ups:**
- [ ] Stage 3 — browser PDF ingestion (parse-then-confirm + manual fallback), what-if scenario comparison + rate-shock slider, audit trail/version history, milestone notifications
- [ ] Code-split export libs (jsPDF/xlsx/pdfjs) to trim the 1.4MB main chunk
- [ ] Add `id`/`name` to form inputs to clear the Chrome autofill best-practice notice
- [ ] Wire recorded payments into the as-of rollups (currently projection-based)

## 2026-08-19 10:15 — Manual allocation entry that the repair does not overwrite

**Summary:** Entering a person's share by hand broke the allocation invariant, and the only repair
on offer overwrote the number you had just typed. Added per-person allocation locks with a
residue-spreading rebalance, then fixed two defects found reviewing that first cut. Also opened up
the loan fields that existed in the model but had no UI. 289 tests green, verified in a browser.

**Changes:**
- `src/engine/rebalance.ts` (new) — `balanceAllocations()` / `controlTotal()`. Locked rows are held
  exactly; the residue is spread across unlocked rows by largest remainder via `distribute()` from
  `pool.ts`. Separate file because `pool.ts` imports `allocation.ts` — putting it there would close
  an import cycle.
- `src/engine/types.ts` — `locked?: boolean` on `Borrower`.
- `src/store/useLoanStore.ts` — `balanceUnlocked()` + `toggleBorrowerLock()` replace
  `rescaleAllocations()`; `addPhase` / `updatePhase` / `removePhase`, kept in date order.
- `src/pages/People.tsx` — lock toggle per person, auto-lock on typing, banner button that names the
  residue and the number of unlocked rows, undo from the toast.
- `src/pages/LoanSetup.tsx` — repayment-phase editor (grace/EMI, fixed payment, capitalize
  shortfall), `roundTo`, `brokenPeriodInterest`, and an allocation-gap warning at the point of
  breakage.
- `src/engine/rebalance.test.ts` (14 cases) + 4 store cases.

**Decisions:**
- The repair, not the edit, was the bug — a proportional rescale cannot tell a fact from a filler.
- Typing auto-locks; no mutation on keystroke. Rebalancing mid-typing fights the typist.
- Refuse loudly rather than half-do it: all-locked, locked-over-budget and `shares` mode each write
  nothing and say why. A negative share is never produced.
- `rescaleAllocations` deleted rather than kept beside the new action — with nothing locked the two
  are identical, and two buttons meaning nearly the same thing is how a UI starts lying.
- Rounding follows `loan.roundTo`: whole rupees for a rupee-posting loan, paise for percentages.
- Test fixtures are synthetic. Real loan documents stay in gitignored `docs/ref_files/` — the repo
  is public.

**Follow-ups:**
- [ ] Switching amount ↔ percent rewrites locked numbers (proportion survives, digits change) —
      relabel rather than add machinery.
- [ ] `src/App.tsx:76` hardcodes "One loan, three people" in the header regardless of the count.
