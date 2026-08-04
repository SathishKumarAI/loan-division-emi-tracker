# 4 — Who owes whom

The bank sees a settled account. Between the people sharing the loan, somebody is usually carrying
a float: one person pays the whole installment and the others reimburse them, late or not at all.
This is a separate question from what the bank is owed, and it has its own arithmetic.

Source: `src/engine/settlement.ts`, `src/engine/contribution.ts`.

## Three quantities per person

| Quantity | Meaning | Where from |
|---|---|---|
| **Fair share** | Their part of everything that has actually reached the bank | Pooled schedule weights × the real pot |
| **Paid to bank** | What they personally sent the loan account | `payments` with `paidTo: 'bank'` |
| **Transfers** | Reimbursements sent to, or received from, the others | `settlements` |

```
net = paidToBank + reimbursedOut − reimbursedIn − fairShare
```

Positive: they are ahead and are owed money. Negative: they owe it.

## Fair share divides what was paid, not what was scheduled

`computeSettlement(pool, borrowers, payments, settlements, asOf)` — `settlement.ts:132`.

The weights come from the schedule (`obligationWeights`, `settlement.ts:77` — each person's share
of every installment due by the reference date). But the amount being divided is **the pot that
actually reached the bank**:

```
pot        = Σ recorded bank payments up to asOf
fairShare  = distribute(pot, weights, ₹0.01)          // same largest-remainder split as the pool
```

Dividing the *scheduled* total instead would make everyone a debtor whenever the payment record is
incomplete — with nobody to pay. Dividing the real pot is what forces the positions to sum to zero:
every rupee one person is ahead is a rupee another is behind.

Two warnings guard the data quality (`settlement.ts:187`):

| Condition | Warning |
|---|---|
| Nothing recorded as reaching the bank | "everyone looks behind" — record who actually paid |
| Less than 50% of the scheduled amount recorded | Positions will be off until the rest is entered |
| `\|Σ net\| > ₹1` | Treat the settlement as unreliable — this should be impossible |

`missed` payments are excluded: they moved no money.

## Minimal transfers

`minimalTransfers(positions)` — `settlement.ts:94`. Greedy largest-debtor against largest-creditor:

1. Sort debtors and creditors by size.
2. Transfer `min(debt, credit)` between the two largest.
3. Whichever side is exhausted moves on.

With *n* people this settles in at most *n − 1* transfers, which is the minimum possible.

**Tolerance ₹1.** Per-period rounding leaves paise-level dust in the weights; asking somebody to
transfer ₹0.90 is noise, not a debt. The same tolerance defines `balanced` — square means nobody is
meaningfully out of pocket, not merely that no transfer could be computed.

### Worked example

₹3,00,000 at 9% split 50/30/20. Asha pays the first three installments in full from her own
account; nobody has reimbursed her yet. As of 2024-04-01:

| Person | Share | Fair share | Paid to bank | Net |
|---|---|---|---|---|
| Asha | 50.00% | 39,353.16 | 78,706.32 | **+39,353.16** |
| Bala | 30.00% | 23,611.89 | 0 | −23,611.89 |
| Chitra | 20.00% | 15,741.27 | 0 | −15,741.27 |

Pot ₹78,706.32 = scheduled to date. Σ net = 0. Transfers: **Bala → Asha ₹23,611.89**,
**Chitra → Asha ₹15,741.27** — two transfers for three people.

## Carrying the float over time

The settlement report answers the question for one date. It cannot show that one person carried
the loan for two years, or the month somebody stopped contributing.

`contributionOverTime(...)` — `contribution.ts:61` — evaluates the **same** `computeSettlement` at
every installment date up to `asOf`. Deliberately no position math of its own: two ways of
computing a position is how they end up disagreeing. The last point equals the Settlement tab
exactly.

Dates come from the schedule, not from the payments, so a month nobody paid in still produces a
point — that gap is exactly what the series is meant to show.

`floatPeaks(series, borrowers)` — `contribution.ts:99` — reduces the series per person to:

| Field | Definition |
|---|---|
| `peakNet` | The most they were ever ahead of the group |
| `peakDate` | When that peak occurred |
| `monthsAhead` | Installments spent ahead by **more than ₹1** (the same dust tolerance) |

---

Next: [Closure and scenarios](05-closure-and-scenarios.md).
