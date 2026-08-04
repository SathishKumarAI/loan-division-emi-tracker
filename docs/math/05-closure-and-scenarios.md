# 5 — Closure and scenarios

Two forward-looking questions: *what does it cost to get out now?* and *why is this loan costing
more than a plain one?* Both are answered from an already-computed `PoolResult`, so the numbers are
the same ones the schedule shows — there is no parallel calculation to drift out of sync.

Source: `src/engine/closure.ts`, `src/engine/counterfactual.ts`.

## Closing early

`analyzeClosure(pool, { date, chargePct?, chargeFlat? })` — `closure.ts:110`.

Everything is read off the **last installment on or before the closure date**:

| Figure | Formula |
|---|---|
| `payoff` | That row's closing balance |
| `interestToDate` | That row's cumulative interest |
| `interestRemainingIfHeld` | `pool.totalInterest − interestToDate` |
| `interestSaved` | Same thing — the interest you avoid by closing |
| `charge` | `payoff × chargePct/100 + chargeFlat` |
| `netSaved` | `interestSaved − charge` — the real benefit |
| `totalToClose` | `payoff + charge` |
| `allInCost` | `paidToDate + payoff + charge` |
| `costOfCredit` | `allInCost − disbursed` |

Per person, the same cut: their share row gives their payoff, their interest borne to date comes
from summing their share of every row up to the date (`closure.ts:203`), and the charge is split in
proportion to payoff.

### Two honesty notes the engine emits

- **Charges default to zero.** The RBI bars pre-payment and foreclosure charges on floating-rate
  loans advanced to individual borrowers for non-business purposes. A charge is an explicit
  override, never silently applied, and the absence is stated in the notes.
- **Mid-month closure is approximate.** If the date is not an installment date, the analysis is
  anchored to the previous installment. A bank would add broken-period interest for the days since,
  so the true payoff is marginally higher — the note says so rather than implying precision the
  installment granularity does not have.

`closureCurve(pool, opts)` (`closure.ts:219`) runs the same analysis at every installment date, so
the cheapest window to exit is visible at a glance.

## Why does this loan cost more? — Shapley attribution

A moratorium loan on a rising rate costs more than a plain fixed-rate loan for two separable
reasons, and people want them separated. `computeCounterfactual(input)` — `counterfactual.ts:133` —
re-runs the whole pool four times:

| Scenario | Moratorium | Rate rises | |
|---|---|---|---|
| **A** actual | on | on | The real loan |
| **M** noMoratorium | off | on | Phases stripped |
| **R** fixedRate | on | off | Timeline flattened to the opening rate |
| **B** baseline | off | off | A plain fixed-rate loan |

```
excess          = A − B
moratoriumShare = ½[(A − R) + (M − B)]
rateRiseShare   = ½[(A − M) + (R − B)]

moratoriumShare + rateRiseShare = A − B      exactly
```

This is the Shapley value over the 2×2 of the two causes. It is the only attribution that is both
**order-independent** (no arbitrary "apply the moratorium first, then the rate") and **exactly
additive** back to the total excess. Attributing sequentially would hand the whole interaction term
to whichever cause you happened to apply second.

Real recorded payments flow through every scenario unchanged; only the loan's *structure* varies,
so the comparison isolates structural causes rather than behaviour.

### Worked example

₹10,00,000 over 60 months, 8% rising to 9.5% after a year, with a 12-month moratorium paying ₹1,000
a month and capitalizing the shortfall:

| Scenario | Lifetime interest |
|---|---|
| A — as it happened | ₹2,97,779 |
| M — no moratorium | ₹2,44,779 |
| R — rate held flat | ₹2,62,276 |
| B — plain fixed-rate loan | ₹2,16,586 |

```
excess     = 297,779 − 216,586 = ₹81,193
moratorium = ½[(297,779 − 262,276) + (244,779 − 216,586)] = ₹49,345   (60.8%)
rate rises = ½[(297,779 − 244,779) + (262,276 − 216,586)] = ₹31,848   (39.2%)
                                                            ────────
                                                            ₹81,193  ✓
```

The moratorium's first period shows the mechanism directly: interest ₹6,667 charged, ₹1,000 paid,
**₹5,667 capitalized**, balance up to ₹10,05,667. Twelve such periods take the debt to a peak of
₹10,64,452 before the first real EMI lands.

The same split is computed per borrower, on each person's `interestBorne` under the four scenarios.

## Rate shocks

`computeRateShocks(input, bpsList = [100, 200, 300])` — `counterfactual.ts:239`.

Every rate in the timeline is shifted by the same number of basis points (floored at 0) and the
whole loan repriced:

```
totalInterestDelta = shocked.totalInterest − actual.totalInterest
```

A uniform whole-life shift answers "how exposed is total cost to the rate level" — the question a
variable-rate borrower actually carries. Per-borrower deltas come along, so the exposure can be
attributed to the person who will feel it.

This is the stress test; the counterfactual above is the post-mortem. They use the same engine and
must agree at 0 bps.

---

Next: [Cost and reporting](06-cost-and-reporting.md).
