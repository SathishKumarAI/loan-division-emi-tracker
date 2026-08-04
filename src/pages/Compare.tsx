/**
 * What a quoted loan actually costs.
 *
 * Informal lending is quoted in a form that hides its cost: "₹2 per ₹100 per
 * month" sounds small, reads as 24% a year, and — charged on the original
 * amount for the whole term — costs roughly twice that in the only terms a bank
 * would state. This page converts any quote into the figure that can be
 * compared: the reducing-balance rate p.a. that would cost the same money.
 *
 * No engine of its own. Every number comes from `costOf()`, which schedules the
 * quote through the same `amortize()`/`amortizeFlat()` the tracker uses.
 */
import { useEffect, useMemo, useState } from 'react'
import { useLoanStore } from '../store/useLoanStore'
import { Banner, Button, Field, Input, Select, Tag } from '../components/ui'
import { PageHeader, Section, Figure, FigureRow, DataTable, Th, Num, Cell } from '../components/layout'
import {
  activeAnnualRate,
  annualPct,
  costOf,
  monthlyPct,
  perHundredPerMonth,
  formatINR,
  type Quote,
  type QuoteBasis,
} from '../engine'
import { COMPARISON_PRODUCTS } from '../data/rates'
import { formatDate, formatINRCompact, formatPct } from '../lib/format'

/** How the lender stated the rate. Each form means a different arithmetic. */
type QuoteForm = 'perHundred' | 'monthly' | 'annual'

interface CompareState {
  amount: number
  months: number
  form: QuoteForm
  rate: number
  basis: QuoteBasis
  processingPct: number
  gstPct: number
  /** Rate entered for each comparison product, by id. 0 = not entered. */
  alts: Record<string, number>
}

const DEFAULTS: CompareState = {
  amount: 100000,
  months: 12,
  form: 'perHundred',
  rate: 2,
  basis: 'flat',
  processingPct: 0,
  gstPct: 0,
  alts: {},
}

const quoteFor = (s: CompareState): Quote =>
  s.form === 'perHundred'
    ? perHundredPerMonth(s.rate, s.basis)
    : s.form === 'monthly'
      ? monthlyPct(s.rate, s.basis)
      : annualPct(s.rate, s.basis)

/**
 * Shareable state without a router.
 *
 * The app navigates by a `Tab` union, not by URL, so adding real routing for
 * one page would mean two navigation models. The hash carries this page's
 * inputs and nothing else, written with `replaceState` so comparing does not
 * fill the back button with every keystroke.
 */
const HASH_PREFIX = '#compare?'

const toHash = (s: CompareState): string => {
  const p = new URLSearchParams({
    amount: String(s.amount),
    months: String(s.months),
    form: s.form,
    rate: String(s.rate),
    basis: s.basis,
  })
  if (s.processingPct) p.set('fee', String(s.processingPct))
  if (s.gstPct) p.set('gst', String(s.gstPct))
  const alts = Object.entries(s.alts).filter(([, v]) => v > 0)
  if (alts.length) p.set('alts', alts.map(([k, v]) => `${k}:${v}`).join(','))
  return HASH_PREFIX + p.toString()
}

const fromHash = (hash: string): CompareState | null => {
  if (!hash.startsWith(HASH_PREFIX)) return null
  const p = new URLSearchParams(hash.slice(HASH_PREFIX.length))
  const num = (key: string, fallback: number) => {
    const v = Number(p.get(key))
    return Number.isFinite(v) && v > 0 ? v : fallback
  }
  const form = p.get('form')
  const basis = p.get('basis')
  const alts: Record<string, number> = {}
  for (const pair of (p.get('alts') ?? '').split(',').filter(Boolean)) {
    const [id, v] = pair.split(':')
    if (id && Number(v) > 0) alts[id] = Number(v)
  }
  return {
    amount: num('amount', DEFAULTS.amount),
    months: num('months', DEFAULTS.months),
    form: form === 'monthly' || form === 'annual' ? form : 'perHundred',
    rate: num('rate', DEFAULTS.rate),
    basis: basis === 'reducing' ? 'reducing' : 'flat',
    processingPct: num('fee', 0),
    gstPct: num('gst', 0),
    alts,
  }
}

export function Compare() {
  const loan = useLoanStore((s) => s.loan)
  const asOf = useLoanStore((s) => s.asOf)
  const [s, setS] = useState<CompareState>(() => fromHash(window.location.hash) ?? DEFAULTS)

  const set = <K extends keyof CompareState>(k: K, v: CompareState[K]) =>
    setS((prev) => ({ ...prev, [k]: v }))

  // Keep the address bar in step so the comparison can be sent to someone.
  useEffect(() => {
    window.history.replaceState(null, '', toHash(s))
  }, [s])

  // Drop the hash on the way out, or a later reload from another tab would
  // bounce the reader back here (the store reads `#compare` on start).
  useEffect(
    () => () => window.history.replaceState(null, '', window.location.pathname),
    [],
  )

  const base = {
    principal: s.amount,
    tenureMonths: s.months,
    startDate: asOf,
    fees: { processingPct: s.processingPct, gstPct: s.gstPct },
  }

  const mine = useMemo(
    () => costOf({ ...base, quote: quoteFor(s) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.amount, s.months, s.form, s.rate, s.basis, s.processingPct, s.gstPct, asOf],
  )

  /** Every alternative costed on identical amount, tenure and fees. */
  const alternatives = useMemo(
    () =>
      COMPARISON_PRODUCTS.map((p) => {
        const rate = s.alts[p.id] ?? p.annualRatePct ?? 0
        return {
          product: p,
          rate: rate > 0 ? rate : null,
          entered: (s.alts[p.id] ?? 0) > 0,
          cost: rate > 0 ? costOf({ ...base, quote: annualPct(rate, p.basis) }) : null,
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.alts, s.amount, s.months, s.processingPct, s.gstPct, asOf],
  )

  /** Prefill from the tracked loan — one loan per dataset, so no picker. */
  const useMyLoan = () => {
    const rate = activeAnnualRate(loan.rateTimeline, asOf, loan.rateTimeline[0]?.annualRatePct ?? 0)
    setS((prev) => ({
      ...prev,
      amount: Math.round(loan.principal),
      months: loan.tenureMonths,
      form: 'annual',
      rate,
      basis: loan.interestType === 'flat' ? 'flat' : 'reducing',
    }))
  }

  const trueRate = mine.equivalentReducingAnnualPct
  const overQuote = trueRate === null ? null : trueRate - mine.quotedAnnualPct

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="The money"
        title="Compare"
        answers="What a quoted loan actually costs, stated as the reducing-balance rate that would cost the same money — so an informal quote and a bank rate can be read side by side."
      />

      <Section
        boxed
        title="The quote you were given"
        hint="Enter it exactly as it was said to you — the form it is quoted in changes the cost"
        actions={
          <Button variant="ghost" onClick={useMyLoan}>
            Use my loan
          </Button>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Amount borrowed">
            <Input
              type="number"
              min={0}
              value={s.amount}
              onChange={(e) => set('amount', Number(e.target.value))}
            />
          </Field>
          <Field label="Repaid over (months)">
            <Input
              type="number"
              min={1}
              value={s.months}
              onChange={(e) => set('months', Number(e.target.value))}
            />
          </Field>
          <Field label="Quoted as">
            <Select value={s.form} onChange={(e) => set('form', e.target.value as QuoteForm)}>
              <option value="perHundred">₹ per ₹100 per month</option>
              <option value="monthly">% per month</option>
              <option value="annual">% per annum</option>
            </Select>
          </Field>
          <Field label={s.form === 'perHundred' ? 'Rupees per ₹100' : 'Rate'}>
            <Input
              type="number"
              min={0}
              step="0.01"
              value={s.rate}
              onChange={(e) => set('rate', Number(e.target.value))}
            />
          </Field>
          <Field
            label="Charged on"
            hint="Flat = the original amount all through. Reducing = what is still owed."
          >
            <Select value={s.basis} onChange={(e) => set('basis', e.target.value as QuoteBasis)}>
              <option value="flat">The original amount (flat)</option>
              <option value="reducing">The falling balance (reducing)</option>
            </Select>
          </Field>
          <Field label="Processing fee (% of amount)">
            <Input
              type="number"
              min={0}
              step="0.1"
              value={s.processingPct}
              onChange={(e) => set('processingPct', Number(e.target.value))}
            />
          </Field>
          <Field label="GST on the fee (%)" hint="18% is standard; leave 0 if unsure">
            <Input
              type="number"
              min={0}
              step="1"
              value={s.gstPct}
              onChange={(e) => set('gstPct', Number(e.target.value))}
            />
          </Field>
        </div>
      </Section>

      <FigureRow>
        <Figure
          label="Real cost, per annum"
          value={trueRate === null ? 'not computable' : formatPct(trueRate, 1)}
          caption={`Quoted as ${formatPct(mine.quotedAnnualPct, 1)} — the rate a bank would have to charge to cost the same`}
          accent={trueRate !== null && trueRate > mine.quotedAnnualPct * 1.2 ? 'red' : 'text'}
          size="xl"
        />
        <Figure
          label="Monthly installment"
          value={formatINR(mine.emi)}
          caption={`${s.months} installments`}
        />
        <Figure
          label="Interest and fees"
          value={formatINRCompact(mine.totalInterest + mine.totalFees)}
          caption={
            mine.totalFees > 0
              ? `${formatINR(mine.totalInterest)} interest + ${formatINR(mine.totalFees)} fees`
              : 'no fees entered'
          }
          accent="interest"
        />
        <Figure
          label="Total repaid"
          value={formatINRCompact(mine.totalPaid)}
          caption={`on ${formatINRCompact(mine.netDisbursed)} received`}
        />
      </FigureRow>

      <Banner kind={overQuote !== null && overQuote > 1 ? 'warning' : 'info'}>
        {overQuote === null ? (
          <>These inputs do not describe a loan that can be repaid — check the amount and tenure.</>
        ) : s.basis === 'flat' ? (
          <>
            Charged flat, interest is worked out on the full{' '}
            <strong>{formatINR(s.amount)}</strong> for all {s.months} months, even though the
            balance falls with every installment. That is why{' '}
            {formatPct(mine.quotedAnnualPct, 1)} costs the same as{' '}
            <strong>{formatPct(trueRate!, 1)}</strong> on a reducing balance —{' '}
            {formatPct(overQuote, 1)} more than the headline. Over {s.months} months that is{' '}
            <strong>{formatINR(mine.totalInterest + mine.totalFees)}</strong> in interest and fees.
          </>
        ) : (
          <>
            Charged on the reducing balance, the quote and the real cost agree:{' '}
            <strong>{formatPct(trueRate!, 1)}</strong> p.a.
            {mine.totalFees > 0 && (
              <> The {formatINR(mine.totalFees)} in fees is what lifts it above the headline.</>
            )}{' '}
            Total interest and fees over {s.months} months:{' '}
            <strong>{formatINR(mine.totalInterest + mine.totalFees)}</strong>.
          </>
        )}
      </Banner>

      <Section
        title="Against other options"
        hint="Enter the rate you were actually quoted for each — published headline rates rarely survive an individual application"
      >
        <DataTable
          caption="Each alternative costed on the same amount, tenure and fees as the quote above"
          head={
            <>
              <Th>Option</Th>
              <Th>Rate p.a.</Th>
              <Th align="right">Installment</Th>
              <Th align="right">Total repaid</Th>
              <Th align="right">Against your quote</Th>
            </>
          }
          foot={
            <tr className="font-semibold">
              <Cell>Your quote — {mine.quote.label}</Cell>
              <Cell>{trueRate === null ? '—' : `${formatPct(trueRate, 1)} real`}</Cell>
              <Num>{formatINR(mine.emi)}</Num>
              <Num>{formatINR(mine.totalPaid)}</Num>
              <Num>—</Num>
            </tr>
          }
        >
          {alternatives.map(({ product, entered, cost }) => {
            const diff = cost ? cost.totalPaid - mine.totalPaid : null
            return (
              <tr key={product.id} className="[&>td]:px-3 [&>td]:py-2.5">
                <Cell>
                  <span className="font-medium text-text">{product.label}</span>
                  <span className="t-caption block text-subtext0">{product.hint}</span>
                </Cell>
                <Cell>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      min={0}
                      step="0.05"
                      className="w-24"
                      aria-label={`Rate quoted for ${product.label}`}
                      value={s.alts[product.id] ?? ''}
                      placeholder={product.annualRatePct !== null ? String(product.annualRatePct) : '—'}
                      onChange={(e) =>
                        set('alts', { ...s.alts, [product.id]: Number(e.target.value) })
                      }
                    />
                    {entered ? (
                      <Tag color="blue">your figure</Tag>
                    ) : product.verifiedOn ? (
                      <Tag color="green">verified {formatDate(product.verifiedOn)}</Tag>
                    ) : (
                      <Tag color="overlay0">not confirmed</Tag>
                    )}
                  </div>
                </Cell>
                <Num>{cost ? formatINR(cost.emi) : '—'}</Num>
                <Num>{cost ? formatINR(cost.totalPaid) : '—'}</Num>
                <Num accent={diff === null ? 'text' : diff < 0 ? 'green' : 'red'}>
                  {diff === null
                    ? '—'
                    : `${diff < 0 ? '−' : '+'}${formatINR(Math.abs(diff))}`}
                </Num>
              </tr>
            )
          })}
        </DataTable>
      </Section>

      <Section title="How this is worked out" hint="The same engine that builds the tracker's schedule">
        <ul className="space-y-1.5 text-sm text-subtext0">
          <li>
            • The quote is scheduled month by month
            {s.basis === 'flat'
              ? ' with interest fixed on the original amount (flat).'
              : ' with interest on the outstanding balance (reducing).'}{' '}
            Installment {formatINR(mine.emi)} × {s.months}.
          </li>
          <li>
            {mine.totalFees > 0 ? (
              <>
                • Fees are taken at disbursal, so the money actually received is{' '}
                {formatINR(mine.netDisbursed)}, not {formatINR(s.amount)} — a fee raises the cost
                without changing the installment.
              </>
            ) : (
              <>
                • No fees entered, so the full {formatINR(s.amount)} is treated as reaching you. A
                processing fee, if there is one, is taken at disbursal and raises the real cost
                without changing the installment.
              </>
            )}
          </li>
          <li>
            • The real cost is the rate at which {formatINR(mine.netDisbursed)} received today and{' '}
            {s.months} payments of {formatINR(mine.emi)} balance out — solved on monthly rests,
            which is how Indian lenders state a rate.
          </li>
          <li>
            • Stated as an annual effective rate (counting month-on-month compounding) that is{' '}
            {mine.effectiveAnnualPct === null ? '—' : formatPct(mine.effectiveAnnualPct, 1)}.
          </li>
        </ul>
      </Section>
    </div>
  )
}
