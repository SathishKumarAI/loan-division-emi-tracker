# 6 — Cost and reporting

Four calculations that sit on top of a finished schedule: what a quoted loan really costs, what the
loan did in each financial year, the plain-language account of where the money went, and how a bank
PDF becomes a runnable loan.

Source: `src/engine/lending/`, `src/engine/fiscalYear.ts`, `src/engine/explain.ts`,
`src/lib/bankSchedule.ts`.

## True cost of a quote

A nominal rate is not a cost. The same "24%" means very different money depending on whether it is
charged on the original principal or the falling balance, and a fee deducted at disbursal raises the
real rate further. The IRR of the actual cashflow is indifferent to all of it.

### Normalising the quote

| Quote form | Helper | Annual % | Default basis |
|---|---|---|---|
| "12% per annum" | `annualPct(12)` | 12 | reducing |
| "1% a month" | `monthlyPct(1)` | 12 | flat |
| "₹2 per ₹100 per month" | `perHundredPerMonth(2)` | 24 | flat |

`cost.ts:43-65`. The informal forms default to **flat** because that is how they are almost always
charged — say otherwise explicitly if your lender differs.

The quote is then scheduled by the *same* engine the tracker uses (`amortize` or `amortizeFlat`,
`cost.ts:108`). If Compare and the tracker ever disagree by a rupee on the same inputs, that is a
bug, not a modelling choice.

### Fees and the cashflow

```
fees      = round2(P × processingPct/100 + processingFlat) × (1 + gstPct/100)
netDisbursed = P − fees
```

`cost.ts:98`. The cashflow, from the borrower's point of view, is then `+netDisbursed` at month 0
and `−EMI` at each installment month.

### IRR

`irrMonthly(flows)` — `cashflow.ts:43`:

```
NPV(m) = Σ  amountⱼ / (1 + m)^monthⱼ  = 0
```

Solved by **bisection** over `m ∈ (−0.999999, 100]`, 200 iterations. For a loan-shaped cashflow —
one inflow followed by outflows — NPV is monotonic in the rate, so bisection is both sufficient and
incapable of landing on the wrong root. A cashflow that is not loan-shaped returns `null` rather
than an invented number.

The solver works in **monthly periods, not actual days**, because every schedule here is
monthly-rested and that is how Indian lenders quote. A 12% p.a. reducing-balance loan must come back
as 12%.

| Output | Formula | Reads as |
|---|---|---|
| `quotedAnnualPct` | As stated | The headline. Never present this as the cost |
| `equivalentReducingAnnualPct` | `m × 12 × 100` | The bank-style rate that costs the same |
| `effectiveAnnualPct` | `((1+m)¹² − 1) × 100` | The cost with compounding counted |

### Worked example — ₹1,00,000 for 12 months, 2% processing fee + 18% GST

| Quote | EMI | Total paid | Quoted | Equivalent reducing | Effective |
|---|---|---|---|---|---|
| ₹2 per ₹100 per month (flat) | 10,333.33 | 1,26,360 | 24% | **46.60%** | 57.96% |
| 24% p.a. reducing | 9,455.96 | 1,15,831.53 | 24% | 28.69% | 32.78% |
| 12% p.a. reducing, no fee | 8,884.88 | 1,06,618.53 | 12% | **12.00%** ✓ | 12.68% |

The third line is the sanity check: no fees, reducing balance, and the solver returns the quoted
rate. The first line is the point of the whole module — a "24%" quote that actually costs 46.6% in
bank terms, because the interest never stops being charged on money you have already repaid.

`compareQuotes(base, quotes)` (`cost.ts:161`) costs several quotes on identical principal, tenure
and fees, cheapest total first.

## Financial years and Section 80E

`byFiscalYear(pool)` — `fiscalYear.ts:79`. Indian FY runs 1 April – 31 March, labelled `2024-25`;
April starts a new one, so `2024-03-31` is `2023-24` (`fiscalYear.ts:59`).

The distinction that matters:

```
interestPaid = interestCharged − interestCapitalized
```

**Section 80E is claimed on interest *paid*, by the person who paid it.** During a moratorium the
charge is capitalized onto the balance rather than paid, so reporting the charged figure would
overstate the claim. Both are returned, separately labelled, and split per person.

Years with no installment are omitted rather than emitted empty — a gap in the table would be a
schedule bug, not a quiet zero. `claimableByYear(years, borrowerId)` (`fiscalYear.ts:131`) gives one
person's claimable interest per year, newest first, skipping zero years.

The same aggregation answers "what did this loan cost us each year" for the Reports page.

## The plain-language bridge

`explainLoan(loan, pool, asOf, cf?)` — `explain.ts:110`. Nothing is simulated here; every figure is
derived from results the pool, counterfactual and settlement engines already produced. It exists so
the sentences the UI writes are auditable like everything else.

### Where the money went

A four-step bridge from *borrowed* to *total repaid*, each step carrying a plain reason:

| Step | Amount |
|---|---|
| The money you borrowed | `pool.disbursed` |
| Interest any loan would charge | `counterfactual.baseline.totalInterest` |
| Extra, because payments were paused | Shapley moratorium share |
| Extra, because the rate went up | Shapley rate-rise share |

Without a counterfactual the bridge still works — it just shows borrowed vs interest, unsplit.

### Progress, measured against the high-water mark

```
highWater  = max(disbursed, every opening and closing balance so far)
clearedPct = (highWater − outstanding) / highWater × 100
```

Measured against the peak rather than the disbursement **on purpose**: while interest is
capitalizing the balance is *above* what was borrowed, so "principal repaid" against the original
loan goes negative — which reads as a bug and tells the borrower nothing. `aboveOriginal` flags that
state explicitly.

`interestSoFar` and `capitalizedSoFar` are reported separately for the same reason: on a moratorium
loan `paidSoFar` can be far below `interestSoFar` with nothing wrong.

## Reading a bank schedule PDF

`src/lib/bankSchedule.ts` reconstructs a runnable loan from the bank's own amortization report — so
the real figures come from the document and never enter committed code.

| Step | Function | Note |
|---|---|---|
| Parse rows | `parseBankSchedule` (`:191`) | Classifies each line: disbursement, broken-period interest, grace/EMI installment, standalone interest calc, lump payment |
| Real period interest | `interestByInstallment` (`:456`) | Installment row **plus every stub since the previous installment** — only that sum reconciles with what was capitalized |
| Rate timeline | `toRateTimeline` (`:473`) | Resets with benchmark + spread as the note |
| Rebuild the loan | `bankScheduleToLoan` (`:596`) | Principal from the disbursement, anchor = one month before installment 1, tenure = installment count, grace/EMI phases from which column carries money, `roundTo: 'rupee'`, lump payments as bank-facing prepayments |
| Verify | `checkBankSchedule` (`:491`) | Four cross-checks against the report's own Summary block |

The verification is the important part. Never trust a parse that fails it:

```
Σ capitalized rows        = Summary.totalCapitalizedAmount
Σ grace payments          = Summary.totalGraceInterestScheduled
interest + grace + capitalized = Summary.totalGrossInterest
disbursement + gross interest  = Summary.totalPayment
```

All with ₹1 tolerance. `costOfCredit(s)` (`:679`) then reports borrowed / repaid / extra straight
from the Summary block, as a figure that owes nothing to the engine's own arithmetic.

---

Next: [Invariants and validation](07-invariants.md).
