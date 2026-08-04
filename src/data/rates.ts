/**
 * The regulated alternatives an informal quote gets compared against.
 *
 * Every rate here is `null` until a person checks it against a lender's own
 * published rate sheet and records the date they checked. That is deliberate:
 * a number typed from memory would render identically to a verified one, and
 * a borrower deciding on this page cannot tell them apart. An unverified rate
 * renders "not confirmed" and the row asks for the rate you were actually
 * quoted, which is the honest figure anyway — headline rates rarely survive
 * contact with an individual application.
 *
 * To fill one in: set `annualRatePct`, `verifiedOn` (the date you looked), and
 * `source` (the page you read it on). Do not fill one in from memory.
 */
import type { QuoteBasis } from '../engine'

export interface ComparisonProduct {
  id: string
  label: string
  /** Every regulated lender here charges on the reducing balance. */
  basis: QuoteBasis
  /** Nominal annual rate as the lender publishes it. */
  annualRatePct: number | null
  /** ISO date the rate above was last checked against the source. */
  verifiedOn: string | null
  /** Where the rate came from — a rate sheet, not a comparison site. */
  source: string | null
  /** What this product actually is, for someone who has not borrowed before. */
  hint: string
}

export const COMPARISON_PRODUCTS: ComparisonProduct[] = [
  {
    id: 'bank-personal',
    label: 'Bank personal loan',
    basis: 'reducing',
    annualRatePct: null,
    verifiedOn: null,
    source: null,
    hint: 'Unsecured, no collateral. Rate depends heavily on credit score and income.',
  },
  {
    id: 'gold-loan',
    label: 'Gold loan',
    basis: 'reducing',
    annualRatePct: null,
    verifiedOn: null,
    source: null,
    hint: 'Secured against jewellery, so usually the cheapest quick option.',
  },
  {
    id: 'loan-against-securities',
    label: 'Loan against securities',
    basis: 'reducing',
    annualRatePct: null,
    verifiedOn: null,
    source: null,
    hint: 'Overdraft against shares or mutual funds; interest only on what you draw.',
  },
  {
    id: 'nbfc-personal',
    label: 'NBFC personal loan',
    basis: 'reducing',
    annualRatePct: null,
    verifiedOn: null,
    source: null,
    hint: 'Faster approval than a bank, usually at a higher rate.',
  },
  {
    id: 'card-emi',
    label: 'Credit-card EMI conversion',
    basis: 'reducing',
    annualRatePct: null,
    verifiedOn: null,
    source: null,
    hint: 'Often quoted with a processing fee that matters more than the rate.',
  },
]
