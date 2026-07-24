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
import { Card, Banner, Input, Field, Select, EmptyState } from '../components/ui'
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

      <Card title="Close the loan on" subtitle="Pick any date to see the payoff and what it saves">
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
      </Card>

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

          <Card title="Cost of closing, by date" subtitle="Payoff falls and saving shrinks as you approach term">
            <ClosureCurveChart curve={curve} selectedIndex={analysis.atInstallment ?? undefined} />
          </Card>

          <Card
            title="What each person settles"
            subtitle="Their share of the payoff and the interest they avoid"
          >
            <div className="overflow-auto rounded-lg border border-surface0">
              <table className="w-full text-sm tnum">
                <thead className="bg-mantle text-left text-xs uppercase tracking-wide text-subtext0">
                  <tr>
                    <th className="px-3 py-2">Person</th>
                    <th className="px-3 py-2 text-right">Payoff</th>
                    <th className="px-3 py-2 text-right">Interest borne so far</th>
                    <th className="px-3 py-2 text-right">Interest they save</th>
                    {analysis.charge > 0 && <th className="px-3 py-2 text-right">Charge</th>}
                    <th className="px-3 py-2 text-right">Total to settle</th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.perBorrower.map((p) => (
                    <tr key={p.borrowerId} className="border-t border-surface0">
                      <td className="px-3 py-2 font-medium">{nameOf(p.borrowerId)}</td>
                      <td className="px-3 py-2 text-right">{formatINR(p.payoff)}</td>
                      <td className="px-3 py-2 text-right text-peach">
                        {formatINR(p.interestBorneToDate)}
                      </td>
                      <td className="px-3 py-2 text-right text-green">{formatINR(p.interestSaved)}</td>
                      {analysis.charge > 0 && (
                        <td className="px-3 py-2 text-right text-red">{formatINR(p.charge)}</td>
                      )}
                      <td className="px-3 py-2 text-right font-semibold">
                        {formatINR(p.totalToSettle)}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-surface1 bg-mantle/50 font-semibold">
                    <td className="px-3 py-2">Total</td>
                    <td className="px-3 py-2 text-right">{formatINR(analysis.payoff)}</td>
                    <td className="px-3 py-2 text-right text-peach">
                      {formatINR(analysis.interestToDate)}
                    </td>
                    <td className="px-3 py-2 text-right text-green">
                      {formatINR(analysis.interestSaved)}
                    </td>
                    {analysis.charge > 0 && (
                      <td className="px-3 py-2 text-right text-red">{formatINR(analysis.charge)}</td>
                    )}
                    <td className="px-3 py-2 text-right">{formatINR(analysis.totalToClose)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>

          {analysis.notes.length > 0 && (
            <Card title="Notes">
              <ul className="space-y-1.5 text-sm text-subtext0">
                {analysis.notes.map((n, i) => (
                  <li key={i}>• {n}</li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </div>
  )
}

function Header() {
  return (
    <div>
      <h1 className="text-xl font-semibold text-text">Closure</h1>
      <p className="mt-1 text-sm text-subtext0">
        What it costs to close the loan early, and what closing saves versus running to term —
        for the pool and for each person.
      </p>
    </div>
  )
}
