/**
 * Dashboard — where the loan stands, at a glance.
 *
 * Reads the original independent-sub-loan engine, which is why its totals can
 * differ from Division/Settlement on a pooled loan; the per-person table below
 * reads the pool engine and is the one to trust for who-owes-what.
 */
import { useLoanResult } from '../lib/useLoanResult'
import { useLoanStore } from '../store/useLoanStore'
import { Banner, Field, Input } from '../components/ui'
import { PageHeader, Section, Figure, FigureRow } from '../components/layout'
import {
  BalanceChart,
  PrincipalInterestPie,
  CrossoverChart,
  PerPersonBars,
} from '../components/charts'
import { Milestones } from '../components/Milestones'
import { PerPersonToDate } from '../components/PerPersonToDate'
import { formatINR } from '../engine'
import { formatINRCompact, formatPct, formatMonthYear } from '../lib/format'

export function Dashboard() {
  const result = useLoanResult()
  const asOf = useLoanStore((s) => s.asOf)
  const setAsOf = useLoanStore((s) => s.setAsOf)
  const { totals, consolidated, reconciliation, allocation } = result

  const perPerson = result.borrowers.map((b) => ({
    name: b.borrower.name,
    principal: b.schedule.principal,
    interest: b.schedule.totalInterest,
  }))

  const crossover =
    consolidated.crossoverIndex && consolidated.rows[consolidated.crossoverIndex - 1]
      ? formatMonthYear(consolidated.rows[consolidated.crossoverIndex - 1].dueDate)
      : '—'

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Overview"
        title="Dashboard"
        answers={`One loan divided among ${result.borrowers.length} people. What has been repaid, what is left, and what it will cost by the end.`}
        actions={
          <Field label="As of date" className="w-44">
            <Input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
          </Field>
        }
      />

      {(result.warnings.length > 0 || !reconciliation.ok) && (
        <div className="space-y-2">
          {result.warnings.map((w, i) => (
            <Banner key={i} kind="warning">
              {w}
            </Banner>
          ))}
          {!reconciliation.ok && (
            <Banner kind="error">
              The people and the master loan differ by {formatINR(reconciliation.drift)}. Check the
              allocations on People, and any per-person tenure or date overrides.
            </Banner>
          )}
        </div>
      )}

      {/* The four figures that answer "where are we" — everything else is detail. */}
      <FigureRow>
        <Figure
          label="Total borrowed"
          value={formatINRCompact(totals.borrowed)}
          caption={formatINR(totals.borrowed)}
          accent="principal"
          size="xl"
        />
        {/*
          These two say "charged", not "paid". The schedule charges interest
          every month whether or not anyone sends money, and during this loan's
          moratorium the charge was capitalized rather than paid. What actually
          reached the bank is the Ledger's figure, shown per person below.
        */}
        <Figure
          label="Accounted for"
          value={formatINRCompact(totals.repaid)}
          caption={`${formatINRCompact(totals.principalRepaid)} principal cleared · ${formatINRCompact(totals.interestPaid)} interest charged`}
          accent="green"
          size="xl"
        />
        <Figure
          label="Interest charged"
          value={formatINRCompact(totals.interestPaid)}
          caption="to date, paid or capitalized"
          accent="interest"
          size="xl"
        />
        <Figure
          label="Outstanding"
          value={formatINRCompact(totals.outstanding)}
          caption={`${formatPct(totals.blendedCurrentRatePct)} blended rate`}
          accent="mauve"
          size="xl"
        />
      </FigureRow>

      {/* Secondary facts: true, but not what you open the page for. */}
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 border-y border-surface0 py-5 lg:grid-cols-4">
        <Figure label="People" value={result.borrowers.length} size="md" />
        <Figure
          label="Lifetime interest"
          value={formatINRCompact(consolidated.totalInterest)}
          caption={`over ${consolidated.actualTenureMonths} instalments`}
          accent="interest"
          size="md"
        />
        <Figure
          label="Crossover point"
          value={crossover}
          caption="each EMI starts repaying more debt than interest"
          accent="teal"
          size="md"
        />
        <Figure
          label="Allocation"
          value={allocation.ok ? 'Balanced' : 'Gap'}
          caption={allocation.ok ? 'sums to the principal' : formatINR(allocation.gap)}
          accent={allocation.ok ? 'green' : 'red'}
          size="md"
        />
      </div>

      <PerPersonToDate />

      <Section
        title="How the balance falls"
        hint="Consolidated across everyone, over the life of the loan"
      >
        <div className="rounded-xl border border-surface0 bg-card p-4">
          <BalanceChart schedule={consolidated} />
        </div>
      </Section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section title="Principal vs interest" hint="Lifetime split">
          <div className="rounded-xl border border-surface0 bg-card p-4">
            <PrincipalInterestPie schedule={consolidated} />
          </div>
        </Section>
        <Section title="Per person" hint="Lifetime principal and interest, as independent sub-loans">
          <div className="rounded-xl border border-surface0 bg-card p-4">
            <PerPersonBars data={perPerson} />
          </div>
        </Section>
      </div>

      <Section
        title="Where each instalment goes"
        hint="The crossover is the month a payment starts repaying more debt than interest"
      >
        <div className="rounded-xl border border-surface0 bg-card p-4">
          <CrossoverChart schedule={consolidated} />
        </div>
      </Section>

      <Milestones />
    </div>
  )
}
