# 1 — Foundations

Before any interest is charged, three things must be decided: how a rupee is represented, how a
date advances, and how a quoted rate becomes a per-period number. Get any of them wrong and a
long schedule fails to reconcile by an amount nobody can explain.

Source: `src/engine/money.ts`, `src/engine/dates.ts`.

## Money is decimal, never float

```ts
Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP })   // money.ts:13
```

Binary floating point cannot represent `0.01`. One row of a schedule hides the error; 120 rows
compound it into a visible gap, and the reconciliation check then reports drift that is an
artefact of the number type rather than the loan.

| Helper | Does | Line |
|---|---|---|
| `D(v)` | Wrap anything as a `Decimal` | `money.ts:20` |
| `round2(v)` | Round to paise, half-up, stays a `Decimal` | `money.ts:23` |
| `money(v)` | Round to paise and return a plain `number` for a row | `money.ts:27` |
| `sumMoney(vals)` | Sum at full precision, round **once** at the end | `money.ts:30` |
| `monthlyRate(annualPct)` | `annual / 1200` | `money.ts:34` |
| `formatINR(v)` | `en-IN` currency with lakh/crore grouping | `money.ts:41` |

### The rounding discipline

Two rules, applied in this order every period:

1. **Round the interest first.** Interest is the figure the bank prints, so it is the one that
   gets rounded to the posting unit.
2. **Derive principal from it.** `principal = EMI − interest`. Never round principal
   independently — that is how opening − principal stops equalling closing.

Totals follow the opposite discipline: sum at full precision, round once (`sumMoney`). Rounding
each addend then summing drifts by up to half a paisa per row.

`ROUND_HALF_UP` is the standard financial mode and what Indian lenders use. `ROUND_HALF_EVEN`
(banker's rounding) would be defensible but would not match a bank statement row for row.

### Posting granularity

Retail statements often post **whole rupees**. Set `loan.roundTo: 'rupee'` and the pooled engine
rounds every period figure to the rupee instead of the paisa (`pool.ts:58`). The bank-PDF import
sets this automatically (`bankSchedule.ts:655`), because reconciling a rupee-posted schedule at
paise resolution produces a per-row mismatch on almost every line.

## Dates

ISO `YYYY-MM-DD` strings throughout — sortable, comparable with `<`, and free of timezone drift
because parsing goes through `Date.UTC` (`dates.ts:4`).

| Helper | Rule | Line |
|---|---|---|
| `addMonths(iso, n)` | Adds calendar months, **clamping to month end**: 2024-01-31 + 1 → 2024-02-29 | `dates.ts:16` |
| `daysBetween(a, b)` | Whole days, `b − a` | `dates.ts:28` |
| `cmpISO(a, b)` | Lexical compare; valid because the format is fixed-width | `dates.ts:32` |
| `days30U360(a, b)` | 30U/360 "profit days": every month is 30 days, every year 360 | `dates.ts:44` |

Installment *k* is due `addMonths(startDate, k)`. The clamp matters: a loan disbursed on the 31st
bills on the 28th/29th in February and returns to the 31st afterwards, exactly like a bank cycle.

### Why 30U/360 inside a pooled period

```
days30U360(a, b) = (y₂−y₁)·360 + (m₂−m₁)·30 + (d₂−d₁)     with d₁ = min(day₁, 30)
                                                          and d₂ = min(day₂, 30) only if d₁ = 30
```

A whole billing period is exactly 30 days under this rule, so interest over a full period reduces
to `B × annual/1200` — identical to the simple monthly convention. The convention only becomes
visible when something happens **mid-period** (a rate reset, a lump payment), where it pro-rates
the stub cleanly. See [Dividing the loan](03-division.md#interest-is-charged-stretch-by-stretch).

## Rates

A rate is stored once, as an annual percent on a dated timeline:

```ts
{ id, effectiveDate: '2025-01-01', annualRatePct: 9.5, note?: 'repo +25bps' }
```

`activeAnnualRate(timeline, onDate, fallback)` returns the latest rate whose `effectiveDate` is on
or before `onDate` (`amortize.ts:47`). Latest-wins, so entries need not be sorted, and a rate
entered out of order still behaves.

Conversions:

| From | To | Formula |
|---|---|---|
| Annual % | Monthly fraction *i* | `annual / 1200` |
| Monthly fraction | Nominal annual % | `i × 12 × 100` (`cashflow.ts:61`) |
| Monthly fraction | **Effective** annual % | `((1 + i)¹² − 1) × 100` (`cashflow.ts:67`) |

Nominal vs effective matters when comparing quotes, not when running a schedule: Indian lenders
quote nominal, and a monthly-rested 12% p.a. loan must come back as 12%, not 12.68%. That is why
[true cost](06-cost-and-reporting.md#true-cost-of-a-quote) reports both.

## Day-count options for accrual

| `dayCount` | Period interest | Used by |
|---|---|---|
| `monthly` (default) | `B × annual / 1200` | `amortize.ts:78` |
| `daily365` | `B × annual/100 × days / 365` — SBI style | `amortize.ts:75` |
| 30U/360 stretch | `B × annual/1200 × days/30`, per stretch | `pool.ts:248` |

Choosing `daily365` makes February cheaper and a 31-day month dearer; over a full year the two
conventions differ by well under a rupee per lakh, but row-by-row they diverge visibly. If you are
reconciling against a bank PDF and every row is off by a small amount, this is the first setting
to check.

---

Next: [EMI and the schedule](02-emi-and-schedule.md).
