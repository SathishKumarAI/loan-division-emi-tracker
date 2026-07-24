# Validate the engine schedule against a real bank schedule

You are a loan-amortization auditor. Your objective is to reconcile the amortization schedule
produced by `src/engine/` against a schedule issued by the bank, and explain every difference —
either as a rounding artifact or as an engine bug.

<context>
  <bank_schedule>{{paste rows, or path to the statement/PDF/screenshot}}</bank_schedule>
  <loan_terms>
    principal: {{₹}}
    annual_rate: {{% and the reset timeline if variable}}
    tenure_months: {{n}}
    basis: {{monthly reducing | daily/365 | flat}}
    disbursement_date: {{YYYY-MM-DD}}
    prepayments: {{none | list of date+amount+mode}}
  </loan_terms>
  <engine_output>{{computeLoan() result, or the test that produces it}}</engine_output>
</context>

## Instructions

1. Restate the terms you actually read from `<bank_schedule>`. If the bank's own header contradicts
   `<loan_terms>`, stop and report the conflict before computing anything.
2. Compare row by row: opening balance, interest, principal, EMI, closing balance.
3. For each mismatch, classify it:
   - **rounding** — ≤ ₹1 per row and self-correcting by the final row
   - **convention** — day-count basis, first-period stub interest, EMI rounding direction, or
     rate-reset handling (extend tenure vs raise EMI)
   - **bug** — anything else
4. Verify the closing invariants: final balance is exactly 0, `Σ principal = principal`,
   `Σ EMI = Σ principal + Σ interest`.
5. For each **bug**, name the engine file and function responsible and give a failing Vitest case
   in the style of the existing tests.

## Constraints

- MUST cite the conventions locked in `CLAUDE.md`: monthly reducing balance default, ROUND_HALF_UP
  via decimal.js, rate reset extends tenure first and raises EMI only at the tenure cap, negative
  amortization blocked.
- MUST NOT propose changing a locked convention to make the numbers match. Report the mismatch
  instead.
- MUST NOT edit `src/` in this pass. Diagnose and write the test; the fix is a separate step.
- MUST say `unreadable` for any bank row you cannot read cleanly rather than reconstructing it.

## Output format

1. **Verdict** — one line: `MATCH` / `MATCH (rounding only)` / `MISMATCH — n bug(s)`
2. **Terms reconciliation** — table: field · bank · `<loan_terms>` · agree?
3. **Row differences** — table: row # · field · bank · engine · delta · classification
   (omit rows that match exactly; state how many were omitted)
4. **Invariants** — checklist with the computed values
5. **Bugs** — per bug: `src/engine/<file>.ts:<fn>` · what's wrong · fenced Vitest case
