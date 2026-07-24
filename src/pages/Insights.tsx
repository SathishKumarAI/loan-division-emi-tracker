/**
 * Insights — why this loan cost what it did.
 *
 * A moratorium loan on a rising rate costs more than a plain fixed-rate loan
 * for two separable reasons: the moratorium capitalizes interest, and the rate
 * climbed. This page re-runs the pool under both what-ifs, splits the extra
 * interest between the two causes (a Shapley decomposition that adds back
 * exactly), and stress-tests the total against higher rates. Every figure comes
 * from the same `computePool` the Division worksheet uses.
 */
import { useLoanStore } from '../store/useLoanStore'
import { usePoolResult, useCounterfactual, useRateShocks } from '../lib/usePoolResult'
import { Card, Banner, EmptyState } from '../components/ui'
import { KpiCard } from '../components/KpiCard'
import { ScenarioInterestBars, RateShockBars } from '../components/poolCharts'
import { formatINR } from '../engine'
import { formatINRCompact, formatPct } from '../lib/format'

export function Insights() {
  const borrowers = useLoanStore((s) => s.borrowers)
  const pool = usePoolResult()
  const cf = useCounterfactual()
  const shocks = useRateShocks([100, 200, 300])

  const nameOf = (id: string) => borrowers.find((b) => b.id === id)?.name ?? id

  if (pool.rows.length === 0) {
    return (
      <div className="space-y-4">
        <Header />
        <EmptyState
          title="No loan to analyse yet"
          hint="Set a principal and add people on the Loan Setup and People tabs."
        />
      </div>
    )
  }

  const { actual, baseline } = cf.scenarios
  const moratorium = cf.drivers.find((d) => d.key === 'moratorium')!
  const rateRises = cf.drivers.find((d) => d.key === 'rateRises')!
  const scenarioList = [cf.scenarios.actual, cf.scenarios.noMoratorium, cf.scenarios.fixedRate, cf.scenarios.baseline]

  if (cf.excessInterest <= 0) {
    return (
      <div className="space-y-4">
        <Header />
        <Banner kind="success">
          This loan carries no excess over a plain fixed-rate, no-moratorium loan — there is no
          moratorium capitalization and no rate rise to attribute.
        </Banner>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <Header />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          label="Excess interest"
          value={formatINRCompact(cf.excessInterest)}
          sub={`over a ${formatINRCompact(baseline.totalInterest)} plain loan`}
          accent="red"
        />
        <KpiCard
          label="From the moratorium"
          value={formatINRCompact(moratorium.interest)}
          sub={`${moratorium.sharePct.toFixed(0)}% of the excess`}
          accent="peach"
        />
        <KpiCard
          label="From rate rises"
          value={formatINRCompact(rateRises.interest)}
          sub={`${rateRises.sharePct.toFixed(0)}% of the excess`}
          accent="mauve"
        />
        <KpiCard
          label="Balance peak"
          value={formatINRCompact(actual.peakBalance)}
          sub={`vs ${formatINRCompact(pool.disbursed)} disbursed`}
          accent="blue"
        />
      </div>

      <Banner kind="info">
        This loan charges <strong>{formatINR(actual.totalInterest)}</strong> of interest against{' '}
        {formatINR(baseline.totalInterest)} for a plain fixed-rate loan of the same principal —{' '}
        <strong>{formatINR(cf.excessInterest)}</strong> more. Of that,{' '}
        <strong>{formatINR(moratorium.interest)}</strong> is the moratorium capitalizing interest and{' '}
        <strong>{formatINR(rateRises.interest)}</strong> is the rate climbing above where it started.
      </Banner>

      <Card
        title="Interest under each scenario"
        subtitle="The real loan against three what-ifs; the gap is what the split explains"
      >
        <ScenarioInterestBars scenarios={scenarioList} />
        <div className="mt-4 overflow-auto rounded-lg border border-surface0">
          <table className="w-full text-sm tnum">
            <thead className="bg-mantle text-left text-xs uppercase tracking-wide text-subtext0">
              <tr>
                <th className="px-3 py-2">Scenario</th>
                <th className="px-3 py-2 text-right">Total interest</th>
                <th className="px-3 py-2 text-right">Capitalized</th>
                <th className="px-3 py-2 text-right">vs baseline</th>
                <th className="px-3 py-2 text-right">Installments</th>
              </tr>
            </thead>
            <tbody>
              {scenarioList.map((s) => (
                <tr key={s.key} className="border-t border-surface0">
                  <td className="px-3 py-2 font-medium">{s.label}</td>
                  <td className="px-3 py-2 text-right">{formatINR(s.totalInterest)}</td>
                  <td className="px-3 py-2 text-right text-red">
                    {s.totalCapitalized > 0 ? formatINR(s.totalCapitalized) : '—'}
                  </td>
                  <td className="px-3 py-2 text-right text-subtext0">
                    {s.key === 'baseline'
                      ? '—'
                      : `+${formatINR(s.totalInterest - baseline.totalInterest)}`}
                  </td>
                  <td className="px-3 py-2 text-right">{s.actualTenureMonths}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card
        title="Who bore the excess"
        subtitle="Each person's share of the extra interest, split by cause (Shapley)"
      >
        <div className="overflow-auto rounded-lg border border-surface0">
          <table className="w-full text-sm tnum">
            <thead className="bg-mantle text-left text-xs uppercase tracking-wide text-subtext0">
              <tr>
                <th className="px-3 py-2">Person</th>
                <th className="px-3 py-2 text-right">Excess interest</th>
                <th className="px-3 py-2 text-right">Moratorium</th>
                <th className="px-3 py-2 text-right">Rate rises</th>
              </tr>
            </thead>
            <tbody>
              {cf.perBorrower.map((p) => (
                <tr key={p.borrowerId} className="border-t border-surface0">
                  <td className="px-3 py-2 font-medium">{nameOf(p.borrowerId)}</td>
                  <td className="px-3 py-2 text-right font-semibold text-red">
                    {formatINR(p.excessInterest)}
                  </td>
                  <td className="px-3 py-2 text-right text-peach">{formatINR(p.moratorium)}</td>
                  <td className="px-3 py-2 text-right text-mauve">{formatINR(p.rateRises)}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-surface1 bg-mantle/50 font-semibold">
                <td className="px-3 py-2">Total</td>
                <td className="px-3 py-2 text-right text-red">{formatINR(cf.excessInterest)}</td>
                <td className="px-3 py-2 text-right text-peach">{formatINR(moratorium.interest)}</td>
                <td className="px-3 py-2 text-right text-mauve">{formatINR(rateRises.interest)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card
        title="Rate-shock stress test"
        subtitle="What total interest becomes if every rate had been higher across the loan's life"
      >
        <RateShockBars shocks={shocks} />
        <div className="mt-4 overflow-auto rounded-lg border border-surface0">
          <table className="w-full text-sm tnum">
            <thead className="bg-mantle text-left text-xs uppercase tracking-wide text-subtext0">
              <tr>
                <th className="px-3 py-2">Shock</th>
                <th className="px-3 py-2 text-right">Total interest</th>
                <th className="px-3 py-2 text-right">Extra vs now</th>
                <th className="px-3 py-2 text-right">Balance peak</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-surface0">
                <td className="px-3 py-2 font-medium">As it is</td>
                <td className="px-3 py-2 text-right">{formatINR(actual.totalInterest)}</td>
                <td className="px-3 py-2 text-right text-subtext0">—</td>
                <td className="px-3 py-2 text-right">{formatINR(actual.peakBalance)}</td>
              </tr>
              {shocks.map((s) => (
                <tr key={s.deltaBps} className="border-t border-surface0">
                  <td className="px-3 py-2 font-medium">{s.label}</td>
                  <td className="px-3 py-2 text-right">{formatINR(s.totalInterest)}</td>
                  <td className="px-3 py-2 text-right text-peach">
                    +{formatINR(s.totalInterestDelta)}
                  </td>
                  <td className="px-3 py-2 text-right">{formatINR(s.peakBalance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-subtext0">
          A whole-life uniform shift: it asks how exposed the total cost is to the rate level, the
          risk a variable-rate borrower actually carries. At{' '}
          {formatPct(shocks[shocks.length - 1].deltaBps / 100, 0)} higher throughout, the pool would
          pay {formatINR(shocks[shocks.length - 1].totalInterestDelta)} more interest.
        </p>
      </Card>
    </div>
  )
}

function Header() {
  return (
    <div>
      <h1 className="text-xl font-semibold text-text">Insights</h1>
      <p className="mt-1 text-sm text-subtext0">
        Why this loan costs what it does — the extra interest over a plain fixed-rate loan, split
        between the moratorium and the rate rises, plus a rate-shock stress test.
      </p>
    </div>
  )
}
