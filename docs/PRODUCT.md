# Product

What this is being shipped as, who it is for, and how it could pay. Written as
decisions with reasons, so the next session can disagree with a reason rather
than re-derive from scratch.

## The one-line claim

**One loan, several people, every rupee accounted for — with the working shown.**

Not a calculator. Calculators are free, numerous and answer a question nobody is
stuck on. The stuck question is the second half: *who owes whom, now, given that
the rate moved twice and Bala paid two EMIs when Asha could not.*

## Who is actually stuck

| Segment | The situation | What they do today |
|---|---|---|
| **Family education loan** (the origin case) | One sanction in a parent's name, siblings repaying shares, moratorium then EMI, rate resets | A spreadsheet that goes stale, then arguments |
| **Co-owned property** | Two or three buyers on one home loan, unequal contributions, one wants out | Guesswork at exit; nobody can price the buyout |
| **Family lending a business** | One loan, several beneficiaries, informal repayment | Nothing |
| **The CA at tax time** | Needs interest *paid* per person for Section 80E | Reads the bank statement by hand |

First three share a shape no bank app models: the bank sees one borrower, the
people see several. Everything downstream — settlement, closure, tax — follows
from dividing one schedule, which is precisely what the engine does.

## Why it can win against a spreadsheet

A spreadsheet cannot do variable rates without being rebuilt, cannot prove its
own arithmetic, and cannot answer "if we close in March, who pays what". This
can, and — this is the differentiator, not a nicety — it **shows the derivation
for every figure**. Financial software that asks to be trusted loses to a
spreadsheet the user wrote. Software that shows its work replaces one.

## Positioning: free, no account, in the browser

Decided, in `docs/DEPLOY.md`. The short version: storing loan data on a server
makes you a DPDP data fiduciary and buys the user nothing that a backup file
does not already give them. Local-first is a feature to lead with, not a
limitation to apologise for: *your loan never leaves your browser.*

## The acquisition surface

**Compare.** "₹2 per ₹100 per month" is how a very large amount of informal
Indian lending is quoted, and it reads as 24% while costing **41.7%**. That
single sentence is shareable, checkable, and lands on people who are not
looking for a loan tracker. Everything else is retention.

Order of effort: Compare (share) → the sample loan on first open (activation) →
Section 80E pack (the reason to come back in January).

## Money — if and when

Nothing is paid today, and nothing should be until people other than the author
use it. The candidates, best first:

1. **Section 80E interest-paid pack** — per-person, per-financial-year, with the
   worksheet. Seasonal (Jan–Jul), sharply defined, and the buyer is comparing
   against an hour of a CA's time. The engine already computes it
   (`engine/fiscalYear.ts`); what would be sold is the packaged PDF.
2. **PDF import + Claude validation** — the one genuinely metered cost. Natural
   paid tier because the marginal cost is real, and it is the highest-friction
   step in onboarding.
3. **Nothing else.** Not seats, not "pro charts", not sync — sync is a backup
   file, and charging for it would mean building the server product this repo
   deliberately declined to build.

The 80E pack is a per-use purchase, not a subscription: a subscription for
something used twice a year churns by design.

## What would make this fail

- **An empty first screen.** Mitigated: the app opens on a worked sample loan.
- **Being one more EMI calculator in search results.** Mitigated only by leading
  with division and Compare, never with "EMI calculator".
- **Trust.** A stranger's finance web app asking for a loan schedule is a big
  ask. Mitigated by local-first stated on the page itself, the visible working,
  and no sign-up.
- **Support load from a spreadsheet-shaped audience.** Unmitigated. The backup
  file is the escape hatch: their data is theirs, in JSON, always.

## Explicitly not doing

Accounts · multi-tenant SaaS · payment collection or reminders (that is a
lending product, with a licence attached) · anything that reads a bank account ·
mobile apps (the PWA installs).
