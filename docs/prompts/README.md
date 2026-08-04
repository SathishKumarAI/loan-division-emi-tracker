# docs/prompts — reusable prompts for this repo

Drop reusable prompts here. Every file follows the house skeleton:
`~/coding/workspace/dotfiles/docs/templates/prompt-skeleton.md`
(role + single objective · XML-tagged context · numbered steps · MUST/MUST NOT · think-then-answer ·
explicit output format).

Generic prompts (code-review, debug-issue, plan-feature, write-docs, commit-and-pr) live in the
workspace library at `~/coding/workspace/dotfiles/docs/templates/prompts/` — **don't copy them here**.
This folder is only for prompts specific to the loan tracker.

| Prompt | Use it when |
|---|---|
| [audit-reference-files.md](audit-reference-files.md) | New screenshots/PDFs land in `docs/ref_files/` — dedupe, read, verify the arithmetic, write a summary |
| [validate-schedule-vs-bank.md](validate-schedule-vs-bank.md) | You have a real bank amortization schedule and want the engine's output checked against it row by row |
| [extract-payments-from-receipts.md](extract-payments-from-receipts.md) | Turn payment screenshots into structured rows for the Payments ledger |

## Conventions

- **Never fabricate a figure.** If a number is cut off, occluded, or ambiguous, the prompt must say
  `unreadable`, not guess. Every prompt here carries that guardrail.
- **Money math belongs in `src/engine/`.** Prompts may verify numbers; they never justify computing
  money in the UI.
- **PII:** `docs/ref_files/` is gitignored, and so is anything written from it — the audit summary
  lives at `docs/ref_files/REFERENCE-FILES.md`, inside the ignored folder, precisely because it
  quotes real names, handles and reference numbers. Examples in *these* prompt files are committed,
  so they use obviously fake placeholder values. Never paste real figures into them.
