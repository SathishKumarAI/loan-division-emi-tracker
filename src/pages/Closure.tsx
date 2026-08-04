/**
 * Early-closure analysis.
 *
 * Answers the two questions people ask of a running loan: if we pay it off on
 * this date, what do we hand over — and what do we save by not running to term?
 * Every figure comes from the pooled schedule, so it agrees with the Division
 * worksheet to the rupee.
 */
import { useMemo, useState } from 'react'
import { useLoanStore } from '../store/useLoanStore'
import { usePoolResult } from '../lib/usePoolResult'
import { Banner, Input, Field, Select, EmptyState } from '../components/ui'
import { PageHeader, Section, DataTable, Th, Num, Cell } from '../components/layout'
import { KpiCard } from '../components/KpiCard'
import { ClosureCurveChart } from '../components/poolCharts'
import { analyzeClosure, closureCurve, formatINR } from '../engine'
import { formatDate, formatINRCompact } from '../lib/format'

export function Closure() {
  const borrowers = useLoanStore((s) => s.borrowers)
  const asOf = useLoanStore((s) => s.asOf)
  const pool = usePoolResult()

  const [date, setDate] = useState(asOf)
  const [chargePct, setChargePct] = useState(0)

  const nameOf = (id: string) => borrowers.find((b) => b.id === id)?.name ?? id

  const analysis = useMemo(
    () => analyzeClosure(pool, { date, chargePct }),
    [pool, date, chargePct],
  )
  const curve = useMemo(() => closureCurve(pool, { chargePct }), [pool, chargePct])

  if (pool.rows.length === 0) {
    return (
      <div className="space-y-4">
        <Header />
        <EmptyState
          title="Nothing to close yet"
          hint="Set a principal and add people on the Loan Setup and People tabs."
        />
      </div>
    )
  }

  const heldInterest = analysis.interestIfHeldToTerm
  const savedPctOfRemaining =
    heldInterest > 0 ? (analysis.interestSaved / heldInterest) * 100 : 0

  return (
    <div className="space-y-4">
      <Header />

      <Section boxed title="Close the loan on" hint="Pick any date to see the payoff and what it saves">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Closure date" className="w-48">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field
            label="Foreclosure charge (%)"
            hint="RBI bars this on floating-rate individual loans"
            className="w-56"
          >
            <Select value={String(chargePct)} onChange={(e) => setChargePct(Number(e.target.value))}>
              <option value="0">0% (floating-rate individual loan)</option>
              <option value="1">1%</option>
              <option value="2">2%</option>
              <option value="3">3%</option>
              <option value="4">4%</option>
            </Select>
          </Field>
        </div>
      </Section>

      {analysis.payoff <= 0 ? (
        <Banner kind="success">
          The loan is already fully repaid on {formatDate(date)} — nothing is outstanding.
        </Banner>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <KpiCard
              label="Pay off today"
              value={formatINRCompact(analysis.totalToClose)}
              sub={analysis.charge > 0 ? `incl. ${formatINR(analysis.charge)} charge` : 'no charge'}
              accent="blue"
            />
            <KpiCard
              label="Interest saved"
              value={formatINRCompact(analysis.netSaved)}
              sub={`${savedPctOfRemaining.toFixed(0)}% of remaining interest`}
              accent="green"
            />
            <KpiCard
              label="Interest already incurred"
              value={formatINRCompact(analysis.interestToDate)}
              sub={`over ${analysis.atInstallment ?? 0} installments`}
              accent="peach"
            />
            <KpiCard
              label="All-in cost if closed now"
              value={formatINRCompact(analysis.allInCost)}
              sub={`vs ${formatINRCompact(analysis.totalIfHeldToTerm)} if held`}
              accent="mauve"
            />
          </div>

          <Banner kind="info">
            Closing on <strong>{formatDate(date)}</strong>: hand the bank{' '}
            <strong>{formatINR(analysis.totalToClose)}</strong> to clear{' '}
            {formatINR(analysis.payoff)} outstanding
            {analysis.charge > 0 && <> plus {formatINR(analysis.charge)} charge</>}. That avoids{' '}
            <strong>{formatINR(analysis.interestSaved)}</strong> of future interest. The loan then
            costs <strong>{formatINR(analysis.costOfCredit)}</strong> in total credit, against{' '}
            {formatINR(analysis.interestIfHeldToTerm)} if run to term —{' '}
            {formatINR(analysis.interestIfHeldToTerm - analysis.costOfCredit)} less.
          </Banner>

          <Section boxed title="Cost of closing, by date" hint="Payoff falls and saving shrinks as you approach term">
            <ClosureCurveChart curve={curve} selectedIndex={analysis.atInstallment ?? undefined} />
          </Section>

          <Section
            boxed
            title="What each person settles"
            hint="Their share of the payoff and the interest they avoid"
          >
            <DataTable
              caption="What each person pays to close, and what closing saves them"
              head={
                <>
                  <Th>Person</Th>
                  <Th align="right">Payoff</Th>
                  <Th align="right">Interest borne so far</Th>
                  <Th align="right">Interest they save</Th>
                  {analysis.charge > 0 ? <Th align="right">Charge</Th> : null}
                  <Th align="right">Total to settle</Th>
                </>
              }
              foot={
                <tr className="font-semibold">
                  <Cell>Total</Cell>
                  <Num>{formatINR(analysis.payoff)}</Num>
                  <Num accent="interest">{formatINR(analysis.interestToDate)}</Num>
                  <Num accent="green">{formatINR(analysis.interestSaved)}</Num>
                  {analysis.charge > 0 ? (
                    <Num accent="red">{formatINR(analysis.charge)}</Num>
                  ) : null}
                  <Num>{formatINR(analysis.totalToClose)}</Num>
                </tr>
              }
            >
              {analysis.perBorrower.map((p) => (
                <tr key={p.borrowerId}>
                  <Cell className="font-medium">{nameOf(p.borrowerId)}</Cell>
                  <Num>{formatINR(p.payoff)}</Num>
                  <Num accent="interest">{formatINR(p.interestBorneToDate)}</Num>
                  <Num accent="green">{formatINR(p.interestSaved)}</Num>
                  {analysis.charge > 0 ? <Num accent="red">{formatINR(p.charge)}</Num> : null}
                  <Num className="font-semibold">{formatINR(p.totalToSettle)}</Num>
                </tr>
              ))}
            </DataTable>
          </Section>

          {analysis.notes.length > 0 && (
            <Section boxed title="Notes">
              <ul className="space-y-1.5 text-sm text-subtext0">
                {analysis.notes.map((n, i) => (
                  <li key={i}>• {n}</li>
                ))}
              </ul>
            </Section>
          )}
        </>
      )}
    </div>
  )
}

function Header() {
  return (
      <PageHeader
        eyebrow="The money"
        title="Closure"
        answers="What it costs to close the loan early, and what closing saves against running to term — for the whole loan and for each person."
      />
  )
}
