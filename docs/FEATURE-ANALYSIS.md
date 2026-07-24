# Feature Analysis — Loan Division Tracker

Analysis from **five lenses** — a **commerce accountant** (what the books, the tax return, and the
auditor need), an **economist** (what the money is really costing, and the alternatives), a **data
analyst** (how to slice, compare and explore it), a **data engineer** (how the data is imported,
validated, stored and exported), and a **data scientist** (what can be forecast, optimised and
detected). Target: a backlog of solid, buildable features, prioritised. **≥200 features** below.

Context that shapes the priorities:
- The real loan is an **unsecured education loan (ELUSEC)**. That makes **Section 80E** (full interest
  deduction, no upper limit, up to 8 assessment years) the single highest-value accounting feature —
  far more than the generic 80C/24(b) a home-loan app would chase.
- It is **serviced by one person and split three ways** — so every analytic has a *pooled* view and a
  *per-person* view, and settlement between people is a first-class concern.
- It **negatively amortises** for three years — so "how much extra did the moratorium cost" and
  "what if we'd paid interest during grace" are real, answerable questions.

Legend: **[✓ built]** already shipped · **[▶ tranche 1]** building now · priority **P1** (high value,
low effort) → **P3** (valuable but heavy).

---

## A. Selection, filtering & sorting  (the user's explicit ask)

1. **[▶] Date-range filter** on every schedule/ledger table — "show only Apr 2024 – Mar 2025". P1
2. **[▶] Phase filter** — grace only / EMI only / all. (partly built on Division) P1
3. **[▶] Person filter** — one borrower's rows across every view. P1
4. **[▶] Sortable columns** — click a header to sort by date, interest, principal, balance. P1
5. **Rate-regime filter** — show only rows at a given rate (e.g. everything at 13.20%). P2
6. **Event-type filter** — installments / capitalisations / prepayments / rate-changes. P2
7. **Amount threshold filter** — rows where interest > ₹X, or payment ≠ scheduled. P2
8. **"Only rows that changed"** — hide steady-state rows, show resets and anomalies. P2
9. **Financial-year selector** — snap the range to an Indian FY (Apr–Mar). P1
10. **Quick ranges** — this FY, last FY, YTD, since disbursement, next 12 months. P1
11. **As-of date scrubber** — a slider that moves the "today" line and recomputes rollups. P2
12. **Saved views** — persist a filter+sort combination by name. P3
13. **Column chooser** — show/hide columns per table. P3
14. **Full-text search** across ledger notes and references. P2
15. **Multi-sort** — sort by person, then date. P3

## B. Early closure / foreclosure economics  (the user's headline ask)

16. **[▶] Closure-on-a-date** — pick any date, see the exact payoff amount. P1
17. **[▶] Interest incurred to date** vs **interest remaining if held to term**. P1
18. **[▶] Interest saved by closing early** — the number that justifies a prepayment. P1
19. **[▶] Per-person payoff at closure** — what each of the three must put in to settle. P1
20. **[▶] Foreclosure-charge model** — RBI bars foreclosure charges on floating-rate loans to
    individuals; make that explicit and default to zero, with an override. P1
21. **Closure timeline chart** — payoff amount and interest-saved as a curve over every possible
    closure date, so the best window is visible. P2
22. **"Break-even" marker** — the date after which holding costs more than a fixed alternative return. P2
23. **Partial-closure / lump-prepayment what-if** — pay ₹X today, see months and interest saved. P1
24. **Prepay vs invest** — compare interest saved against a return you could earn instead. P2 (economist)
25. **Optimal-prepayment sizing** — given a budget, which reduces lifetime interest most. P3
26. **Refinance comparison** — model a switch to a lower rate and show lifetime saving. P2
27. **Step-up / step-down EMI what-if** — raise the EMI by ₹X and see the new payoff date. P2
28. **Moratorium cost** — how much the ₹5,000 grace payments cost vs paying full interest. P1
29. **Capitalisation-avoided** — interest that would NOT have compounded had grace been serviced. P1
30. **Closure vs schedule diff** — side-by-side of the remaining schedule you're cancelling. P2

## C. Accountant lens — tax

31. **Section 80E interest certificate** — total deductible education-loan interest per FY, no cap. P1
32. **80E eligibility window** — flag the 8-assessment-year limit and when it lapses. P1
33. **Per-person 80E split** — each borrower's deductible interest, since each claims their own. P1
34. **Interest paid vs interest accrued per FY** — 80E is on interest *paid*, not accrued; separate them. P1
35. **Provisional interest certificate** for the current, incomplete FY. P2
36. **Form-16-ready summary** — a one-page per-person annual statement. P2
37. **TDS tracking** — the schedule has a TDS column; surface it if ever non-zero. P3
38. **80C / 24(b) mode** — if the app is reused for a home loan, principal (80C) + interest (24b). P2
39. **Tax saved estimate** — deductible interest × marginal slab → rupees saved. P2 (economist-adjacent)
40. **Multi-year tax table** — deductible interest by FY across the life of the loan. P2

## D. Accountant lens — books, statements & audit

41. **Interest certificate (full)** — bank-style annual statement: opening, interest, principal, closing. P1
42. **Amortisation schedule export** — CSV/XLSX of the full pooled and per-person schedules. P1 (xlsx already a dep)
43. **Per-person passbook** — a running ledger per borrower, printable. P1
44. **Double-entry view** — each payment as debit/credit, for anyone keeping formal books. P3
45. **Reconciliation report** — engine vs bank schedule, row-by-row, with drift flagged. P1 (logic exists in tests)
46. **Opening-balance-as-of** — the balance to carry forward at any FY boundary. P1
47. **Accrued-but-unpaid interest** at any date — for accrual-basis books. P2
48. **Rounding-difference ledger** — where paise/rupee rounding accumulated. P3
49. **Audit trail** — who changed what, when (partial: useAuditStore exists). P2
50. **Payment-receipt matching** — tie a recorded payment to its UPI/UTR reference. P2
51. **Statement period picker** — generate any custom-period statement. P2
52. **GST/charges ledger** — processing fees, penal charges, insurance, as separate lines. P3
53. **Penal-charge engine** — RBI 2024: penal *charges* (not penal interest), non-capitalised. P2
54. **Write-back of excess** — handle an overpayment that creates a credit balance. P3
55. **Closing certificate / NOC preview** — the "loan fully paid" summary. P2

## E. Economist lens — true cost of credit

56. **Effective annual rate (EAR)** vs the quoted nominal rate. P2
57. **APR / IRR of the actual cashflows** — the real yield the bank earns (the report quotes 8.67%
    IRR that does not reconcile — compute the true one and show the discrepancy). P1
58. **Cost-of-credit ratio** — total interest ÷ principal (this loan: 1.37×). P1 (partly built)
59. **Weighted-average rate over life** — time-and-balance weighted. P2
60. **Real (inflation-adjusted) cost** — deflate the cashflows by CPI to show real burden. P2
61. **Present value of remaining payments** — discounted at a chosen rate. P2
62. **NPV of prepaying** — PV of interest saved vs the cash used. P2
63. **Duration / average life of the loan** — how long the money is really outstanding. P3
64. **Interest-rate sensitivity (DV01-style)** — ₹ impact of a +100bps move. P2
65. **Rate-scenario ladder** — lifetime cost at +/-50, +/-100, +/-200 bps. P2
66. **Break-even prepayment rate** — the return above which investing beats prepaying. P2
67. **Opportunity cost of the moratorium** — what the capitalised interest could have earned. P2
68. **Marginal cost of the last rupee borrowed** — cost attributable to the top slice. P3
69. **Elasticity of payoff date to EMI** — how many months each extra ₹1,000 of EMI saves. P3
70. **Total-interest-to-income ratio** — if an income figure is supplied. P3

## F. Visualisation

71. **[✓] Pooled balance over life** (grows then shrinks). done
72. **[✓] Per-person outstanding, stacked.** done
73. **[✓] Cost-of-credit bars per person.** done
74. **Principal-vs-interest crossover** — the month each EMI starts repaying more principal. P1
75. **Interest-paid vs principal-paid cumulative** — two curves diverging. P1
76. **Waterfall** — principal → + interest → + capitalised → total repaid. P2
77. **Rate timeline ribbon** — the rate path with reset markers, aligned to the balance chart. P2
78. **Grace-vs-EMI shaded regions** on every time chart. P2
79. **Heatmap** — interest paid by month × year. P3
80. **Per-person burden pie** at any as-of date. P2
81. **Payoff-date-vs-EMI curve** — the trade-off, interactively. P2
82. **Closure-cost curve** — cost of closing on each future date (see #21). P2
83. **Sankey** — where every rupee repaid went (principal / interest / capitalised, per person). P3
84. **Sparklines** in KPI tiles — the trend behind each headline number. P2
85. **"You are here" marker** — the as-of date on every chart. P1

## G. Per-person division analytics

86. **Share-drift chart** — how each person's % of the balance moves as they repay unequally. P2
87. **Who-paid-what over time** — cumulative contribution per person. P1
88. **Fairness/settlement history** — the who-owes-whom position at each past date. P2
89. **Reallocation what-if** — change the split, see everyone's new burden. P2
90. **Per-person 80E and payoff** — combine tax + closure per borrower. P2
91. **Individual foreclosure** — one person exits early; what they owe, what the others inherit. P2
92. **Interest-borne leaderboard** — who has carried the most interest to date. P3
93. **Contribution-vs-obligation gap** per person, trended. P2

## H. Scenarios & what-if (extends existing Scenarios page)

94. **Named scenario save/compare** — baseline vs "what if we prepay ₹2L in 2026". P2
95. **Side-by-side lifetime totals** across scenarios. P2
96. **Rate-forecast scenario** — apply a projected rate path to future installments. P2
97. **Missed-payment scenario** — model a skipped month and its cost. P3
98. **Restructure scenario** — change tenure/EMI mid-life and reprice. P3
99. **Goal-seek** — "close by Jan 2030" → required monthly prepayment. P3

## I. Alerts, milestones & data

100. **Milestone: crossover reached** — first month principal > interest. P2 (Milestones component exists)
101. **Milestone: balance back below principal** — recovered from the moratorium. P1
102. **Milestone: 50% / 75% principal repaid.** P2
103. **80E lapse warning** — assessment-year window closing. P2
104. **Next-EMI reminder + running total.** P3
105. **Multi-loan management** — track several loans (backend already supports datasets). P2
106. **Import/export a full dataset** (partly built). P1
107. **Per-view PDF/print export** (jsPDF already a dep). P2
108. **Annual pack** — one PDF: certificate + 80E + statement + charts. P2

---

## K. Data-analyst lens — slice, compare, explore

109. **Pivot table** — interest/principal by year × person, re-orderable. P2
110. **Period-over-period** — this FY vs last FY, with variance and % change. P1
111. **Year-on-year interest** bar — how the annual interest bill moved. P1
112. **Month-on-month** payment trend with a moving average. P2
113. **Contribution analysis** — each person's % of total interest, over time. P1
114. **Variance report** — actual payments vs the scheduled amount, by month. P2
115. **Drill-down** — click a year to expand its months, a month to its rows. P2
116. **Cross-tab** — rate regime × phase × person interest matrix. P3
117. **Segment comparison** — grace-phase cost vs EMI-phase cost, side by side. P1
118. **Ranking view** — installments ranked by interest, by capitalisation. P2
119. **Distribution histogram** — spread of monthly interest amounts. P3
120. **Outlier highlighting** — flag rows far from the local trend (rate resets, lumps). P2
121. **Custom-metric builder** — define "interest ÷ principal per FY" and chart it. P3
122. **Annotations on charts** — mark "rate hike", "prepayment" on the timeline. P2
123. **Benchmark overlay** — the actual balance vs a no-moratorium counterfactual. P1
124. **KPI trend tiles** — each headline number with its own sparkline (#84). P2
125. **Cumulative vs periodic toggle** on every time chart. P2
126. **Top-N** — the N most expensive months, the N biggest capitalisations. P3
127. **Share-of-wallet** — for one person, principal vs interest vs charges. P3
128. **Interactive legend** — click to isolate one person's series. P2
129. **Data-grid export of the current view** (respects filters/sort). P1
130. **Comparison bookmarks** — pin two dates/scenarios and diff them. P3
131. **"Explain this number"** — trace any KPI back to the rows that make it. P2
132. **Rolling 12-month interest** — a trailing-window running total. P2
133. **Percent-complete gauges** — principal repaid, tenure elapsed, interest paid. P2
134. **Calendar heatmap** — payments/interest by day, month, year. P3
135. **Cohort view** — group borrowers and compare their repayment curves. P3

## L. Data-engineer lens — import, validate, store, export

136. **Schema-versioned dataset** — a version stamp so old exports migrate cleanly. P1
137. **Import validation rules** — reject a schedule that fails its own summary. P1 (logic exists)
138. **Idempotent import** — re-importing the same PDF does not duplicate rows. P1 (built for lumps)
139. **Dedup on reference** — payments with the same UTR collapse to one. P2
140. **Reconciliation job** — engine vs bank, run on demand, report drift. P1 (in tests)
141. **Event-sourced audit log** — every mutation as an append-only event. P2 (useAuditStore exists)
142. **Data lineage** — for any figure, which import/edit produced it. P3
143. **Backup / restore** — full dataset to a file and back (partly built). P1
144. **Multi-format export** — CSV, JSON, XLSX (deps present), and a flat "long" table. P1
145. **Multi-loan datasets** — several loans side by side (backend supports it). P2
146. **Partition by FY** — export/one-view-per financial year. P2
147. **Referential-integrity checks** — no payment points at a deleted borrower. P1 (store enforces)
148. **PII masking on export** — redact account numbers/handles when sharing. P1 (policy already in code)
149. **Encryption-at-rest option** — passphrase-encrypt the localStorage blob. P3
150. **GDPR-style export & wipe** — one action to take everything, one to erase. P2
151. **Data dictionary** — a documented schema of every field. P2
152. **Migration runner** — apply ordered transforms to old persisted state. P2 (merge hook exists)
153. **Checksum on import** — detect a truncated or altered PDF text. P2
154. **Bulk payment import** — CSV of payments/reimbursements in one go. P2
155. **Conflict resolution** — merge two devices' edits without loss. P3
156. **Field-level provenance** — mark which fields came from the bank vs manual. P2
157. **Import preview & diff** — show what an import will change before applying. P1 (built for loan import)
158. **Scheduled reconciliation reminder** — nudge to re-check against a fresh statement. P3
159. **Export to accounting formats** — Tally/Zoho-friendly CSV. P3
160. **Data-quality dashboard** — completeness, gaps, unreconciled amounts. P2
161. **Deterministic IDs** — stable ids so exports diff cleanly across runs. P2
162. **Retry-safe backend sync** — idempotency keys on dataset writes. P3
163. **Long-format "tidy" export** — one row per (installment, person, measure). P2
164. **Snapshot & restore points** — save a named state to roll back to. P3

## M. Data-scientist lens — forecast, optimise, detect

165. **Rate-path forecast** — apply a projected repo/benchmark path to future rows. P2
166. **Monte-Carlo on rates** — distribution of lifetime interest under random paths. P3
167. **Sensitivity (tornado) chart** — which input moves lifetime cost most. P2
168. **Rate elasticity** — ₹ lifetime-interest change per +25bps. P2
169. **Prepayment optimiser** — given a budget path, minimise lifetime interest. P3
170. **Goal-seek / solver** — required prepayment to close by a target date. P2
171. **Break-even model** — prepay vs invest, given an expected return. P2
172. **Value-at-risk on rate exposure** — worst-case interest at a confidence level. P3
173. **Confidence bands** on projected balance under rate uncertainty. P3
174. **Anomaly detection on payments** — flag amounts/timings out of pattern. P2
175. **Time-series decomposition** — trend vs seasonality in the interest bill. P3
176. **Cost-driver attribution** — split the ₹42.6L excess into rate, tenure, moratorium. P1
177. **Counterfactual: no moratorium** — lifetime cost had interest been serviced. P1
178. **Counterfactual: fixed vs floating** — cost under a flat rate. P2
179. **What-if simulator** — sliders for rate, EMI, prepayment → live lifetime totals. P2
180. **Backtest a strategy** — "₹50k every Diwali" applied historically. P3
181. **Optimal EMI given a payoff-date target** — inverse of the schedule. P2
182. **Regression: interest vs rate** — quantify the pass-through. P3
183. **Clustering of payment behaviour** across people/months. P3
184. **Duration & convexity** — interest-rate risk measures on the loan. P3
185. **Expected time-to-crossover** under a rate scenario. P3
186. **Scenario probability weighting** — blend optimistic/base/pessimistic. P3
187. **Feature-importance on cost** — rank what drove the total. P3
188. **Prepayment propensity** — if income/surplus data supplied, likelihood model. P3
189. **Marginal-interest curve** — cost of each additional month held. P2
190. **Auto-detected best closure window** from the closure curve. P2
191. **Inflation-adjusted projection** — real value of future payments. P2
192. **Rate-shock stress test** — +200/+300bps overnight, show the damage. P2
193. **Savings-vs-effort frontier** — prepayment size vs interest saved, Pareto. P3

## N. Cross-cutting UI & platform

194. **Command-palette actions** for every new view (partly built). P2
195. **Deep-linkable views** — a URL that restores tab + filters. P2
196. **Keyboard navigation** across tables. P2
197. **Responsive mobile cards** for every table (pattern exists). P1
198. **Print stylesheet** — clean black-on-white statements. P2
199. **Dark/light parity** on all new charts (tokens already used). P1
200. **Empty/zero states** everywhere with a helpful next step. P1
201. **Loading skeletons** for heavy computes. P2
202. **Accessibility pass** — aria-sort, live regions, focus order (partly done). P1
203. **Per-view export button** (PDF/PNG/CSV). P2
204. **Undo/redo** on data edits. P3

---

## Build order (what actually gets done, and why)

**Tranche 1 (now):** the user's two explicit asks, because they are P1 and mutually reinforcing —
- Early-closure economics engine (#16–20, 28–29) + a **Closure** tab with the closure-cost and
  crossover visualisations (#74, #82, #85).
- Date-range / phase / person **filtering** and **sortable** columns across the Division worksheet and
  Ledger (#1–4, 9–10).

**Tranche 2:** the accountant's tax pack — **80E interest certificate**, per-person and per-FY
(#31–35), plus the full **interest certificate** and **schedule export** (#41–42). Highest real-world
value for an education loan.

**Tranche 3:** the economist's true-cost pack — real **IRR/APR** (and the 8.67% discrepancy), NPV of
prepaying, rate-sensitivity ladder (#57, 62, 64–66).

**Tranche 4 (data scientist):** cost-driver attribution and counterfactuals — split the ₹42.6L excess
into rate / tenure / moratorium, and show "no-moratorium" and "fixed-rate" alternatives (#176–178),
plus the rate-shock stress test and what-if simulator (#179, 192).

**Tranche 5 (data analyst):** period-over-period, YoY interest, contribution-over-time, and the
current-view data-grid export (#110–113, 129).

**Tranche 6 (data engineer):** multi-format export (CSV/XLSX/tidy), full backup/restore, and a
data-quality/reconciliation panel (#140, 143–144, 160, 163).

**Tranche 7 (accountant tax):** the 80E interest certificate pack (#31–35, 41–42).

**Later:** remaining visualisations, per-person analytics, scenario compare, and the platform/UX
polish in section N.

Status legend is kept current as items ship. Each tranche is tested (engine logic against known
figures; UI driven in a real browser) and **committed on `feat/shared-pool-division` after it passes**.
Nothing is pushed.
