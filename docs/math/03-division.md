# 3 — Dividing the loan

One bank loan, several people. Two different arrangements are legitimate, the app models both, and
only one of them describes what a bank actually does.

Source: `src/engine/allocation.ts`, `src/engine/pool.ts`, `src/engine/loan.ts`,
`src/engine/poolAsLoan.ts`.

## The two models

| | **Pooled** (`computePool`) | **Independent sub-loans** (`computeLoan`) |
|---|---|---|
| What the bank sees | One account, one balance, one interest charge | n/a — a private construction |
| Interest | Charged on the pooled balance, then divided | Each person's own balance charged separately |
| Division weight | Each person's share of the balance **at the start of each period** | Fixed at disbursement |
| Effect of one person prepaying | Their share of the balance shrinks, so they carry less of every future charge | Only their own sub-loan changes |
| A person's "EMI" | Does not exist — their share of the installment moves month to month | A real, fixed EMI |
| Used by | Every page, via `poolAsLoanResult` | Kept and tested; models the sub-loan arrangement |

**The pooled model is the one the UI runs.** `computeLoan` is not dead code — it is the correct
model for a genuinely divided facility, and its tests still cover it — but a shared bank loan
behaves the way `computePool` describes.

## Step 1 — allocating the principal

`allocate(borrowers, masterPrincipal, mode)` — `allocation.ts:12`.

| Mode | Interpretation of `borrower.allocation` |
|---|---|
| `amount` | Exact rupees. Taken as given; a mismatch against the principal is reported, not silently fixed |
| `percent` | Percentage weight |
| `shares` | Arbitrary share units (3:2:1) |

For `percent` and `shares` the split is `P × wᵢ / Σw`, rounded to paise, **with the residue going
to the last person** so the parts sum to the principal exactly.

```
shares 3:2:1 of ₹10,00,000  → 5,00,000.00 · 3,33,333.33 · 1,66,666.67   (sums exactly)
1:1:1 of ₹1,000             →     333.33 ·     333.33 ·     333.34      (last absorbs 1 paisa)
percent 33.33/33.33/33.34   → 3,33,300.00 · 3,33,300.00 · 3,33,400.00
```

Two adjacent helpers exist because changing a setting must not change the split:

| Function | Problem it solves | Line |
|---|---|---|
| `convertAllocations` | Switching mode `percent → amount` must not turn "50%" into "₹50" | `allocation.ts:54` |
| `rescaleAmounts` | The principal changed underneath fixed rupee amounts (bank-PDF import), leaving a gap | `allocation.ts:95` |
| `reconcileAllocation` | `gap = principal − Σ allocated`; `ok` when `|gap| < 0.01` | `allocation.ts:101` |

## Step 2 — the pooled period

Each installment period runs in this order (`computePool`, `pool.ts:173`):

1. Take each person's opening balance; their sum is the pool's opening balance.
2. Charge interest on the pool, **stretch by stretch** (below).
3. Divide that charge across people in proportion to their opening balances.
4. Decide what the pool pays this period (phase-fixed, or a recomputed EMI).
5. Divide the payment on the same weights.
6. Move each person's balance by their own `principal = paid − interest`, or capitalize the
   shortfall inside a grace phase.

### Interest is charged stretch by stretch

A bank does not apply one rate to a whole month, and it does not wait until the due date to credit
a payment. Both events cut the period. `periodCuts` (`pool.ts:121`) collects every rate-change date
and every mid-period payment date strictly inside the period; each resulting stretch accrues on its
own terms:

```
segment interest = balance × annual% / 1200 × days30U360(from, to) / 30
```

Each stretch is rounded to the posting unit **before** being summed, because that is what the bank
prints. A whole uncut period gives `days = 30`, which collapses to `B × annual/1200` — identical to
the simple monthly convention, so nothing changes for an ordinary month.

Applying end-of-period terms to the whole month overstates the charge, and every later balance
inherits the error.

**Broken-period interest.** A loan disbursed on the 7th but billed on the 10th accrues three stub
days that no monthly cycle covers. `loan.brokenPeriodInterest` is added to the first installment
and divided on the same weights (`pool.ts:282`). Omitting it makes every later balance drift low.

### Dividing exactly: largest remainder

`distribute(total, weights, step)` — `pool.ts:73`.

Splitting proportionally and rounding each part independently drifts away from the pool figure, and
that drift is precisely what makes a divided schedule fail to reconcile. Instead:

1. Compute each exact share `total × wᵢ / Σw`.
2. **Floor** each to the posting unit.
3. Hand the leftover units, one at a time, to whoever was rounded down hardest.

```
₹100.00 over [1,1,1] at paise → 33.34 · 33.33 · 33.33     (sums to 100.00 exactly)
₹7 over [1,1,1] at rupee      →     3 ·     2 ·     2
₹1,000 over [50,30,20]        →   500 ·   300 ·   200
```

Degenerate case: if every weight is zero (everyone already at zero), the whole amount goes to the
first participant rather than being silently dropped.

### The payment for the period

| Situation | Payment | Line |
|---|---|---|
| Active phase sets `fixedPayment` | That amount | `pool.ts:299` |
| Grace phase with `capitalizeShortfall` | `0` (the token amount comes from `fixedPayment`) | `pool.ts:301` |
| Otherwise | `emi(poolBalanceNow, i, remaining)` — **re-solved each period** | `pool.ts:304` |
| Final installment | `poolBalance + interest`, clearing everything | `pool.ts:309` |

Re-solving the installment each period is a deliberate difference from `amortize()`, which fixes
the EMI and lengthens the tenure. Under pooling the tenure is the contract and the installment is
whatever clears the balance by then — so a lump prepayment shows up as a **lower installment**, not
an earlier finish.

The final row settles the residual: each person repays their whole remaining balance plus the
interest just charged, so nobody is left carrying rounding dust that would spawn a spurious extra
period.

### Phases: grace and capitalization

```ts
{ kind: 'grace', startDate, fixedPayment: 1000, capitalizeShortfall: true }
```

During a moratorium the token payment does not cover the interest. The shortfall is **added to the
principal**, where it then earns further interest:

```
capitalized = interest − paid          closing = opening + capitalized
```

This is negative amortization, permitted **only** here and only when the phase says so
(`pool.ts:344`). Outside a capitalizing phase the same condition raises a warning instead, because
there it means the installment cannot service the interest.

The engine records `peakBalance` / `peakBalanceDate` so the growth is visible, and warns with the
count of capitalizing periods and how far the debt climbed above what was borrowed.

### Which payments move the balance

`bankFacing` (`pool.ts:159`) keeps only payments that satisfy **both**:

- `paidTo` is `'bank'` — a reimbursement between borrowers settles a private debt and never reaches
  the loan account (it belongs in [settlement](04-settlement.md));
- kind is `prepayment`, `partial` or `foreclosure` — a `regular` payment *is* the scheduled
  installment the period already charges.

A payment dated inside the period is credited at its own date, before the next stretch accrues, so
the payer stops being charged on money they have already repaid. A `foreclosure` is capped to the
payer's balance.

## Worked example — ₹3,00,000 at 9%, 12 months, split 50/30/20

Period 1: pool interest `₹3,00,000 × 0.75% = ₹2,250.00`, installment ₹26,235.44.

| Person | Opening | Share | Interest | Paid | Principal | Closing |
|---|---|---|---|---|---|---|
| Asha | 1,50,000.00 | 50.00% | 1,125.00 | 13,117.72 | 11,992.72 | 1,38,007.28 |
| Bala | 90,000.00 | 30.00% | 675.00 | 7,870.63 | 7,195.63 | 82,804.37 |
| Chitra | 60,000.00 | 20.00% | 450.00 | 5,247.09 | 4,797.09 | 55,202.91 |
| **Pool** | **3,00,000.00** | 100% | **2,250.00** | **26,235.44** | **23,985.44** | **2,76,014.56** |

Lifetime interest ₹14,825.30, borne 7,412.67 / 4,447.59 / 2,965.04.

### The prepayment effect

Asha prepays ₹50,000 on 2024-04-01:

| Person | Interest borne, clean | With Asha's prepayment |
|---|---|---|
| Asha | ₹7,412.67 | **₹5,518.99** |
| Bala | ₹4,447.59 | ₹4,447.59 |
| Chitra | ₹2,965.04 | ₹2,965.05 |
| **Total** | ₹14,825.30 | **₹12,931.63** |

The entire ₹1,893.67 saving lands on Asha; the others are untouched to the paisa. This is not a
coincidence — because interest **and** the scheduled payment are divided on the same weights, each
person's trajectory is scale-invariant, so one person's balance change cannot leak onto another's.
The property is what makes the model fair to record against: prepaying helps you, and only you.

The reverse also holds, and is the reason to prefer this model: a person who falls behind keeps a
larger share of the balance and therefore carries a larger share of every future interest charge,
automatically.

## Cutting the pool at a date

`poolTotalsAsOf(pool, asOf)` (`pool.ts:525`) sums each person's shares over rows due on or before
the date. The pool rows carry cumulative figures for the *pool*, not per person, so the per-person
figures have to be re-summed rather than read off a running total. With no rows yet, a person owes
exactly their opening principal.

## The sub-loan model, briefly

`computeLoan(loan, borrowers, asOf, payments)` — `loan.ts:158`.

1. Allocate the principal, and reconcile the allocation.
2. Run `amortize()` (or `amortizeFlat()`) once **per person** on their slice, with their own
   payments folded in as prepayments.
3. `consolidate()` sums the per-person rows by installment index (`loan.ts:76`).
4. `snapshot()` cuts each schedule at the reference date for paid-to-date / outstanding rollups
   (`loan.ts:133`).
5. Blended rate = outstanding-weighted average of each person's active rate.

**Reconciliation.** A reference schedule is built for the whole loan as if one borrower held it,
and its lifetime interest is compared against the sum of the per-person schedules:

```
drift = Σ personᵢ.totalInterest − reference.totalInterest        ok when |drift| ≤ max(1, people)
```

Both sides are deliberately the **payment-free baseline** (`loan.ts:201`). The invariant exists to
catch the *split* going wrong — allocation and rounding — and that question has nothing to do with
repayment history. A lump against one person's small slice shortens it far more than the same lump
shortens the whole master balance, so comparing with-payments figures reported "drift" worth lakhs
for an ordinary prepayment.

## Projecting the pool into the old shape

Six pages were written against `LoanResult`. `poolAsLoanResult(pool, loan, borrowers, asOf)`
(`poolAsLoan.ts:150`) projects a `PoolResult` into that shape rather than duplicating the pages:

| `LoanResult` field | Comes from |
|---|---|
| Per-person schedule rows | That person's `share` of each pooled row |
| `emi` on a row | Their share of what was paid that period — **not** a fixed EMI |
| `firstEmi` | Their share of the first installment that actually moved money |
| `consolidated` | The pool's own rows |
| `totals` | Pool cumulatives cut at `asOf` |
| `blendedCurrentRatePct` | Simply the rate in force — one balance carries one rate |
| `reconciliation.drift` | `Σ interestBorne − pool.totalInterest`, which must be ~0 by construction |

What the projection cannot invent: under pooling a person has no EMI of their own, and their
installment varies month to month as the division moves. That is a property of the arrangement, not
a rounding artefact.

---

Next: [Who owes whom](04-settlement.md).
