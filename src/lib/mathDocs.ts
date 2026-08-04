/**
 * The `docs/math/` set, as data.
 *
 * Imported at build time (`?raw`) so there is exactly one copy of each doc — the
 * one the repo tests (`src/engine/docs.test.ts` asserts every worked number in
 * them). Lives outside the page component so fast refresh still works, the same
 * reason `storyColors.ts` exists.
 */
import readme from '../../docs/math/README.md?raw'
import foundations from '../../docs/math/01-foundations.md?raw'
import emiSchedule from '../../docs/math/02-emi-and-schedule.md?raw'
import division from '../../docs/math/03-division.md?raw'
import settlement from '../../docs/math/04-settlement.md?raw'
import closure from '../../docs/math/05-closure-and-scenarios.md?raw'
import cost from '../../docs/math/06-cost-and-reporting.md?raw'
import invariants from '../../docs/math/07-invariants.md?raw'

export interface MathDoc {
  /** Matches the filename, so links between the docs resolve without a map. */
  file: string
  label: string
  /** What this doc answers — the same line the index table carries. */
  blurb: string
  markdown: string
}

export const MATH_DOCS: MathDoc[] = [
  {
    file: 'README.md',
    label: 'Start here',
    blurb: 'Conventions, notation, and the order to read in',
    markdown: readme,
  },
  {
    file: '01-foundations.md',
    label: '1 · Foundations',
    blurb: 'Money, rounding, dates and rates before any interest is charged',
    markdown: foundations,
  },
  {
    file: '02-emi-and-schedule.md',
    label: '2 · EMI and the schedule',
    blurb: 'The formula, rate resets, the residual last installment, prepayments',
    markdown: emiSchedule,
  },
  {
    file: '03-division.md',
    label: '3 · Dividing the loan',
    blurb: 'Allocation, the pooled model, and how the two models differ',
    markdown: division,
  },
  {
    file: '04-settlement.md',
    label: '4 · Who owes whom',
    blurb: 'Fair share, net position, minimal transfers, carrying the float',
    markdown: settlement,
  },
  {
    file: '05-closure-and-scenarios.md',
    label: '5 · Closure and scenarios',
    blurb: 'Closing early, Shapley cost attribution, rate shocks',
    markdown: closure,
  },
  {
    file: '06-cost-and-reporting.md',
    label: '6 · Cost and reporting',
    blurb: 'True cost of a quote, financial years and 80E, the bank-PDF import',
    markdown: cost,
  },
  {
    file: '07-invariants.md',
    label: '7 · Invariants',
    blurb: 'What must always hold, the tolerances, and how to validate',
    markdown: invariants,
  },
]

/** Heading text → anchor id, so the docs' own `#section` links still land. */
export const slug = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
