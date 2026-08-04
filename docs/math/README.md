# The Math

Every number this app shows comes from a pure function in `src/engine/`. This section is the
written form of those functions: the formula, why that formula and not another, a worked example
with real output, and where the code lives.

**If a figure on screen surprises you, the doc for its engine module explains it.** No page computes
money of its own — that rule is what makes every number here traceable to one pure function.

## Read in this order

| # | Doc | Answers |
|---|-----|---------|
| 1 | [Foundations](01-foundations.md) | How money, rounding, dates and rates are represented before any interest is charged |
| 2 | [EMI and the schedule](02-emi-and-schedule.md) | EMI formula, variable-rate resets, the residual last installment, prepayments, flat interest |
| 3 | [Dividing the loan](03-division.md) | Allocation, the pooled model (what the bank does), the sub-loan model, and how they differ |
| 4 | [Who owes whom](04-settlement.md) | Fair share, net position, minimal transfers, carrying the float over time |
| 5 | [Closure and scenarios](05-closure-and-scenarios.md) | Cost of closing early, Shapley cost attribution, rate shocks |
| 6 | [Cost and reporting](06-cost-and-reporting.md) | IRR / true cost of a quote, financial-year and 80E figures, the plain-language bridge, bank-PDF import |
| 7 | [Invariants and validation](07-invariants.md) | What must always hold, tolerances, how to check the engine against a real bank schedule |

## Conventions that apply everywhere

| Convention | Value | Set in |
|---|---|---|
| Arithmetic | `decimal.js`, precision 40, `ROUND_HALF_UP` | `src/engine/money.ts:13` |
| Money granularity | 2 dp (paise); `roundTo: 'rupee'` when matching a bank statement | `money.ts:23`, `pool.ts:58` |
| Currency | INR, `en-IN` lakh/crore grouping | `money.ts:41` |
| Period | Monthly. Installment *k* falls due `startDate + k months` | `dates.ts:16` |
| Rate input | Annual percent (e.g. `8.5`). Monthly fraction `i = annual / 1200` | `money.ts:34` |
| Dates | ISO `YYYY-MM-DD` strings, compared lexically, parsed as UTC | `dates.ts` |
| Day count | `monthly` (default), `daily365`, or 30U/360 within a pooled period | `amortize.ts:66`, `dates.ts:44` |

## Notation used in the formulas

| Symbol | Meaning |
|---|---|
| *P* | Principal — the amount borrowed, or a person's allocated slice of it |
| *B* | Outstanding balance at the start of a period |
| *i* | Monthly fractional rate, `annual% / 1200` |
| *n* | Number of remaining installments |
| *E* | EMI — the equated monthly installment |
| *k* | Installment index, 1-based |

## Worked examples

Every worked number in these docs is real output from the committed engine, not hand arithmetic —
and every one of them is asserted in `src/engine/docs.test.ts`, so a doc cannot quietly go stale:

```bash
npx vitest run src/engine/docs.test.ts
```

The base example used throughout: **₹1,00,000 at 12% p.a. over 12 months**, disbursed
2024-01-01 → EMI **₹8,884.88**, total interest **₹6,618.53**.
