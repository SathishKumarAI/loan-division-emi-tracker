# 7 — Invariants and validation

What must always be true, what tolerance each check carries and why, and how to prove the engine
against a real bank schedule.

## The invariants

| # | Invariant | Checked in | Tolerance |
|---|---|---|---|
| 1 | Every schedule closes to exactly ₹0.00 | `amortize.ts:151`, `pool.ts:333` | Exact — the final row is a residual |
| 2 | Principal repaid over the life = principal disbursed | `engine.test.ts` | Exact |
| 3 | `opening − principal = closing`, every row | Row construction | Exact |
| 4 | Allocations sum to the master principal | `reconcileAllocation` (`allocation.ts:101`) | `< ₹0.01` |
| 5 | Per-person balances sum to the pool balance, **every row** | `pool.ts:493` | `< ₹0.01` |
| 6 | Σ interest borne = pool total interest | `poolAsLoan.ts:181` | `≤ max(₹1, people)` |
| 7 | Sub-loan model: Σ per-person interest ≈ single reference loan | `loan.ts:230` | `≤ max(₹1, people)` |
| 8 | Settlement positions net to zero | `settlement.ts:205` | `≤ ₹1`, else warns |
| 9 | Shapley drivers sum to the interest excess | `counterfactual.ts:150` | Exact by construction |
| 10 | Interest is never capitalized outside a `capitalizeShortfall` grace phase | `pool.ts:344` | Warns if it happens |
| 11 | A fixed EMI never falls below the period interest | `emi.ts:61`, `amortize.ts:265` | Raises EMI + warns |

### Why the tolerances differ

- **Exact (1–3)** — these are constructions, not comparisons. The final row is derived *from* the
  balance, and principal is derived *from* the rounded interest, so nothing can drift.
- **A paisa (4, 5)** — largest-remainder distribution guarantees the parts sum to the total; the
  check is there to catch a bug, not to absorb expected error.
- **A rupee per person (6, 7)** — these compare two *independently rounded* computations. Each
  person's schedule rounds to paise every period, so a long schedule can legitimately end a few
  paise from the reference. Scaling with headcount is the honest bound.
- **A rupee (8, and the ₹1 floors in settlement and float peaks)** — human-facing thresholds.
  Asking somebody to transfer ₹0.90 is noise, and counting a ₹0.40 lead as "a month spent carrying
  the group" is worse than useless.

Nothing throws. Every problem surfaces as a `warnings` entry so a partial result stays inspectable
in the UI (`pool.ts:170`).

## Validating against a real bank schedule

The strongest check available: reproduce the bank's own amortization report, row by row.

```bash
pdftotext -layout "docs/ref_files/<report>.pdf" /tmp/chart.txt
BANK_SCHEDULE_TXT=/tmp/chart.txt npm run test:local
```

`*.localcheck.ts` files are **gitignored** — the real documents are personal financial data and the
repo is public. The committed suites use synthetic fixtures; the local checks run the same code
against the real thing.

What the local checks do (`src/engine/pool.localcheck.ts`, `src/lib/bankSchedule.localcheck.ts`):

1. Parse the PDF text into rows and a Summary block.
2. Verify the parse against the Summary (`checkBankSchedule`) — four cross-checks, ₹1 tolerance.
3. Rebuild a `MasterLoan` **from the document**, never from hard-coded numbers.
4. Run `computePool` and compare installment by installment against
   `interestByInstallment(schedule)`.

### If rows do not match

| Symptom | First thing to check |
|---|---|
| Every row off by a small amount | `dayCount` — `monthly` vs `daily365` |
| Every row off by a rupee or less | `roundTo` — retail statements post whole rupees |
| Only the first row is wrong | `brokenPeriodInterest` — the stub days before the first billing anchor |
| Only rate-change months are wrong | The reset is mid-period; interest must accrue per stretch (30U/360), not at end-of-period terms for the whole month |
| Balances drift after a lump payment | The payment must be credited at its own date, not at the due date |
| Interest stops matching after a moratorium | The period's real interest is the installment row **plus** every stub printed since the previous installment |

Each of those is a real failure mode this engine hit and now handles; the list is the debugging
order, cheapest first.

### Validating a single-borrower schedule by hand

1. Build a one-borrower `MasterLoan` with the bank's principal, rate timeline and tenure.
2. Compare `amortize(...).rows` against the bank's EMI / interest / principal / balance.
3. Differences should be ≤ ₹1. Larger means a convention mismatch, not a bug — work down the table
   above.

## Test coverage

```bash
npm test          # 267 tests across 15 files — engine + parsers + table tools
npm run test:local  # opt-in, needs BANK_SCHEDULE_TXT pointing at real document text
```

| Suite | Covers |
|---|---|
| `engine.test.ts` | EMI vs the standard 1L@12%/12m figure, `nper`, both reset strategies, negative-amortization guard, zero-interest and tenure-of-1 edges, allocation exactness and mode conversion, the 3-person / 2-reset acceptance check, recorded payments, prepayment simulation |
| `pool.test.ts` | Pooled division, largest-remainder distribution, mid-period cuts, phases and capitalization, broken-period interest, row-level reconciliation |
| `poolAsLoan.test.ts` | The projection preserves shares, rollups and the reconciliation verdict |
| `settlement.test.ts` | Fair share from the real pot, minimal transfers, net-to-zero, data-quality warnings |
| `contribution.test.ts` | The series ends exactly where the Settlement tab does; nets to zero at every point; float peaks |
| `closure.test.ts` | Payoff, interest saved, per-person split, charge overrides, boundary dates, the curve |
| `counterfactual.test.ts` | Drivers sum to the excess, single-cause attribution, zero excess on a plain loan, rate shocks |
| `fiscalYear.test.ts` | FY boundaries, charged vs paid interest, per-person 80E slices |
| `explain.test.ts` | Headline figures match the pool engine; high-water progress |
| `lending/cost.test.ts` | Flat vs reducing true cost, fees, IRR round-trip on a known rate |
| `bankSchedule.test.ts` | Row classification, Summary reconciliation, loan reconstruction — synthetic fixtures |
| `pdfParse.test.ts` | DOM-free PDF text parsing (`pdfParseCore.ts`) |
| `tableTools.test.ts` | Sorting/filtering helpers |
| `docs.test.ts` | Every worked number quoted in `docs/math/` |

## The docs are tested

Every figure quoted in `docs/math/` is asserted in `src/engine/docs.test.ts`:

```bash
npx vitest run src/engine/docs.test.ts
```

If one fails, either the engine changed behaviour or the doc is now lying. Fix whichever is wrong —
never the assertion alone.

---

Back to the [index](README.md).
