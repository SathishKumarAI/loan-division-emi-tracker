/**
 * Interest re-division worksheet.
 *
 * The bank charges interest on one pooled balance. This page shows how that
 * single charge becomes a charge against each person, month by month, with the
 * arithmetic visible on every row — the same "show the math" contract the rest
 * of the app keeps.
 */
import { useMemo, useState } from 'react'
import { useLoanStore } from '../store/useLoanStore'
import { usePoolResult } from '../lib/usePoolResult'
import { Card, Banner, Tag, Button, Select, Field, EmptyState } from '../components/ui'
import { KpiCard } from '../components/KpiCard'
import { PoolBalanceChart, ContributionTimeline } from '../components/poolCharts'
import { formatINR } from '../engine'
import { formatDate, formatMonthYear, formatINRCompact } from '../lib/format'

type PhaseFilter = 'all' | 'grace' | 'emi'

export function Division() {
  const borrowers = useLoanStore((s) => s.borrowers)
  const asOf = useLoanStore((s) => s.asOf)
  const pool = usePoolResult()
  const [phase, setPhase] = useState<PhaseFilter>('all')
  const [open, setOpen] = useState<number | null>(null)
  const [limit, setLimit] = useState(24)

  const rows = useMemo(
    () => (phase === 'all' ? pool.rows : pool.rows.filter((r) => r.phaseKind === phase)),
    [pool.rows, phase],
  )
  const shown = rows.slice(0, limit)

  const toDate = useMemo(() => pool.rows.filter((r) => r.dueDate <= asOf), [pool.rows, asOf])
  const interestToDate = toDate.reduce((a, r) => a + r.interest, 0)
  const capitalizedToDate = toDate.reduce((a, r) => a + r.capitalized, 0)
  const outstandingNow = toDate.length ? toDate[toDate.length - 1].closingBalance : pool.disbursed
  const grew = pool.peakBalance > pool.disbursed

  const nameOf = (id: string) => borrowers.find((b) => b.id === id)?.name ?? id

  if (pool.rows.length === 0) {
    return (
      <div className="space-y-4">
        <Header />
        <EmptyState
          title="Nothing to divide yet"
          hint="Set a principal and add at least one person on the Loan Setup and People tabs."
        />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <Header />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          label="Outstanding now"
          value={formatINRCompact(outstandingNow)}
          sub={`as of ${formatDate(asOf)}`}
          accent="blue"
        />
        <KpiCard
          label="Interest charged to date"
          value={formatINRCompact(interestToDate)}
          sub={`over ${toDate.length} installments`}
          accent="peach"
        />
        <KpiCard
          label="Interest capitalized"
          value={formatINRCompact(capitalizedToDate)}
          sub={capitalizedToDate > 0 ? 'added to principal' : 'none'}
          accent={capitalizedToDate > 0 ? 'red' : 'text'}
        />
        <KpiCard
          label="Peak balance"
          value={formatINRCompact(pool.peakBalance)}
          sub={formatDate(pool.peakBalanceDate)}
          accent={grew ? 'red' : 'green'}
        />
      </div>

      {grew && (
        <Banner kind="warning">
          This loan <strong>grows before it shrinks</strong>. Payments during the grace phase do not
          cover the interest, so the shortfall is added to the principal and earns interest itself.
          The balance peaks at <strong>{formatINR(pool.peakBalance)}</strong> on{' '}
          {formatDate(pool.peakBalanceDate)} — {formatINR(pool.peakBalance - pool.disbursed)} above
          the {formatINR(pool.disbursed)} borrowed.
        </Banner>
      )}

      {!pool.reconciliation.sharesSumToPool && (
        <Banner kind="error">
          The per-person balances do not add up to the pooled balance (largest gap{' '}
          {formatINR(pool.reconciliation.maxRowDrift)}). Treat these figures as unreliable.
        </Banner>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Pooled balance" subtitle="What the bank is owed, over the life of the loan">
          <PoolBalanceChart pool={pool} />
        </Card>
        <Card title="Who owes what, over time" subtitle="Each person's outstanding, stacked">
          <ContributionTimeline pool={pool} borrowers={borrowers} metric="outstanding" />
        </Card>
      </div>

      <Card
        title="Re-division worksheet"
        subtitle="One pooled interest charge, divided by each person's share of the balance"
        actions={
          <div className="flex items-end gap-2">
            <Field label="Phase" className="w-36">
              <Select value={phase} onChange={(e) => setPhase(e.target.value as PhaseFilter)}>
                <option value="all">All periods</option>
                <option value="grace">Grace only</option>
                <option value="emi">EMI only</option>
              </Select>
            </Field>
          </div>
        }
      >
        <div className="overflow-auto rounded-lg border border-surface0">
          <table className="w-full text-sm tnum">
            <thead className="bg-mantle text-left text-xs uppercase tracking-wide text-subtext0">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Due</th>
                <th className="px-3 py-2">Rate</th>
                <th className="px-3 py-2 text-right">Opening pool</th>
                <th className="px-3 py-2 text-right">Pool interest</th>
                {borrowers.map((b) => (
                  <th key={b.id} className="px-3 py-2 text-right">
                    {b.name}
                  </th>
                ))}
                <th className="px-3 py-2 text-right">Closing pool</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const isOpen = open === r.index
                return [
                  <tr
                    key={r.index}
                    className={`border-t border-surface0 ${
                      r.capitalized > 0 ? 'bg-red/5' : r.dueDate <= asOf ? '' : 'text-subtext0'
                    }`}
                  >
                    <td className="px-3 py-2">{r.index}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{formatMonthYear(r.dueDate)}</td>
                    <td className="px-3 py-2">
                      <span className="flex items-center gap-1.5">
                        {r.annualRatePct}%
                        {r.rateChanged && <Tag color="yellow">reset</Tag>}
                        {r.phaseKind === 'grace' && <Tag color="red">grace</Tag>}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">{formatINR(r.openingBalance)}</td>
                    <td className="px-3 py-2 text-right font-medium">{formatINR(r.interest)}</td>
                    {borrowers.map((b) => {
                      const s = r.shares.find((x) => x.borrowerId === b.id)
                      return (
                        <td key={b.id} className="px-3 py-2 text-right">
                          {s ? (
                            <>
                              <span>{formatINR(s.interest)}</span>
                              <span className="ml-1 text-xs text-overlay0">
                                {s.sharePct.toFixed(1)}%
                              </span>
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                      )
                    })}
                    <td className="px-3 py-2 text-right">{formatINR(r.closingBalance)}</td>
                    <td className="px-3 py-2 text-right">
                      <Button
                        variant="ghost"
                        aria-expanded={isOpen}
                        onClick={() => setOpen(isOpen ? null : r.index)}
                      >
                        {isOpen ? 'Hide' : 'Show'} math
                      </Button>
                    </td>
                  </tr>,
                  isOpen && (
                    <tr key={`${r.index}-trace`} className="border-t border-surface0 bg-mantle/60">
                      <td colSpan={6 + borrowers.length} className="px-4 py-3">
                        <p className="mb-2 font-mono text-xs text-subtext0">
                          {pool.traces[r.index - 1]?.formula}
                        </p>
                        <ol className="space-y-1.5 text-xs text-text">
                          {pool.traces[r.index - 1]?.steps.map((step, i) => (
                            <li key={i} className="flex gap-2">
                              <span className="text-overlay0">{i + 1}.</span>
                              <span className="font-mono">{step}</span>
                            </li>
                          ))}
                        </ol>
                      </td>
                    </tr>
                  ),
                ]
              })}
            </tbody>
          </table>
        </div>

        {shown.length < rows.length && (
          <div className="mt-3 flex items-center justify-between text-sm text-subtext0">
            <span>
              Showing {shown.length} of {rows.length} periods
            </span>
            <div className="flex gap-2">
              <Button onClick={() => setLimit(limit + 36)}>Show 36 more</Button>
              <Button onClick={() => setLimit(rows.length)}>Show all</Button>
            </div>
          </div>
        )}
      </Card>

      <Card title="Lifetime totals per person" subtitle="Their share of everything this loan costs">
        <div className="overflow-auto rounded-lg border border-surface0">
          <table className="w-full text-sm tnum">
            <thead className="bg-mantle text-left text-xs uppercase tracking-wide text-subtext0">
              <tr>
                <th className="px-3 py-2">Person</th>
                <th className="px-3 py-2 text-right">Opening principal</th>
                <th className="px-3 py-2 text-right">Interest borne</th>
                <th className="px-3 py-2 text-right">Of which capitalized</th>
                <th className="px-3 py-2 text-right">Total they repay</th>
              </tr>
            </thead>
            <tbody>
              {pool.perBorrower.map((t) => (
                <tr key={t.borrowerId} className="border-t border-surface0">
                  <td className="px-3 py-2 font-medium">{nameOf(t.borrowerId)}</td>
                  <td className="px-3 py-2 text-right">{formatINR(t.openingPrincipal)}</td>
                  <td className="px-3 py-2 text-right text-peach">{formatINR(t.interestBorne)}</td>
                  <td className="px-3 py-2 text-right text-red">{formatINR(t.capitalized)}</td>
                  <td className="px-3 py-2 text-right font-semibold">
                    {formatINR(t.openingPrincipal + t.interestBorne)}
                  </td>
                </tr>
              ))}
              <tr className="border-t-2 border-surface1 bg-mantle/50 font-semibold">
                <td className="px-3 py-2">Total</td>
                <td className="px-3 py-2 text-right">{formatINR(pool.disbursed)}</td>
                <td className="px-3 py-2 text-right text-peach">{formatINR(pool.totalInterest)}</td>
                <td className="px-3 py-2 text-right text-red">
                  {formatINR(pool.totalCapitalized)}
                </td>
                <td className="px-3 py-2 text-right">
                  {formatINR(pool.disbursed + pool.totalInterest)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      {pool.warnings.length > 0 && (
        <Card title="Engine notes">
          <ul className="space-y-1.5 text-sm text-subtext0">
            {pool.warnings.map((w, i) => (
              <li key={i}>• {w}</li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}

function Header() {
  return (
    <div>
      <h1 className="text-xl font-semibold text-text">Division</h1>
      <p className="mt-1 text-sm text-subtext0">
        The bank charges interest on one balance. This is how that charge is divided between you —
        in proportion to what each person still owes, so whoever repays faster carries less of it.
      </p>
    </div>
  )
}
