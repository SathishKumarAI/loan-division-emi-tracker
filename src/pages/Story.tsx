/**
 * The loan, in plain English.
 *
 * Every other tab assumes you can read an amortization table. This one assumes
 * you cannot, and answers the questions people actually ask: why do we owe more
 * than we borrowed, where did the extra money go, what did the rate rises cost,
 * when does it start shrinking, and where are we now. Each answer is a sentence
 * with the real figure in it, next to the one chart that shows it.
 *
 * No math lives here — `explainLoan` derives every figure in the engine.
 */
import { useMemo } from 'react'
import { useLoanStore } from '../store/useLoanStore'
import { useUiStore } from '../store/useUiStore'
import { usePoolResult, useCounterfactual, useSettlementReport } from '../lib/usePoolResult'
import { explainLoan, poolTotalsAsOf, analyzeClosure, formatINR } from '../engine'
import { Card, Banner, Button, EmptyState } from '../components/ui'
import { PoolBalanceChart } from '../components/poolCharts'
import { MoneyBridge, RateJourneyChart } from '../components/storyCharts'
import { STEP_COLOR } from '../lib/storyColors'
import { formatDate } from '../lib/format'

export function Story() {
  const loan = useLoanStore((s) => s.loan)
  const borrowers = useLoanStore((s) => s.borrowers)
  const asOf = useLoanStore((s) => s.asOf)
  const setTab = useUiStore((s) => s.setTab)

  const pool = usePoolResult()
  const cf = useCounterfactual()
  const report = useSettlementReport(pool)

  const story = useMemo(() => explainLoan(loan, pool, asOf, cf), [loan, pool, asOf, cf])
  const toDate = useMemo(() => poolTotalsAsOf(pool, asOf), [pool, asOf])
  const closure = useMemo(() => analyzeClosure(pool, { date: asOf }), [pool, asOf])
  // How much of the loan's whole lifetime cost closing today would save.
  // Measured against the held-to-term total, not against future interest —
  // closing avoids *all* future interest by definition, so that ratio is
  // always 100% and tells the reader nothing.
  const savedPct =
    closure.totalIfHeldToTerm > 0
      ? ((closure.totalIfHeldToTerm - closure.allInCost) / closure.totalIfHeldToTerm) * 100
      : 0

  const nameOf = (id: string) => borrowers.find((b) => b.id === id)?.name ?? id

  if (pool.rows.length === 0) {
    return (
      <EmptyState
        title="Nothing to explain yet"
        hint="Set up the loan under Loan Setup, or import a bank PDF, and this page will talk you through it."
      />
    )
  }

  const p = story.progress

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-text">The loan, in plain English</h1>
        <p className="mt-1 text-sm text-subtext0">
          What happened to this loan, why it costs what it does, and where it stands on{' '}
          {formatDate(asOf)}. Every figure here is the same one the other tabs compute.
        </p>
      </div>

      {/* ---- The headline ------------------------------------------------ */}
      <Card>
        <p className="text-lg leading-relaxed text-text">
          You borrowed <Money value={story.borrowed} tone="principal" />. By the time this loan is
          finished you will have paid back <Money value={story.totalRepaid} />, of which{' '}
          <Money value={story.totalInterest} tone="interest" /> is interest.
        </p>
        <p className="mt-3 text-lg leading-relaxed text-text">
          That is <strong className="tnum">₹{story.perRupee.toFixed(2)}</strong> repaid for every{' '}
          <strong>₹1</strong> borrowed.
        </p>
      </Card>

      {/* ---- Why do we owe more than we borrowed? ------------------------ */}
      {story.grew && (
        <Card
          title="Why did the debt grow before it shrank?"
          subtitle="The balance climbed for years before the first rupee of it came off"
        >
          <p className="mb-4 leading-relaxed text-text">
            For the first <strong>{story.graceMonths} months</strong> the agreed payment was only{' '}
            <Money value={story.gracePayment} /> a month. That was less than the interest being
            charged, so the shortfall was <strong>added to the debt</strong> — and then charged
            interest itself. In total <Money value={story.capitalized} tone="interest" /> of interest
            became debt this way.
          </p>
          <p className="mb-4 leading-relaxed text-text">
            The balance peaked at <Money value={story.peakBalance} /> on{' '}
            <strong>{formatDate(story.peakDate)}</strong> — <Money value={story.growthAboveBorrowed} />{' '}
            more than was ever borrowed. Only after that date does paying start reducing it.
          </p>
          <PoolBalanceChart pool={pool} />
        </Card>
      )}

      {/* ---- Where does the money go? ----------------------------------- */}
      <Card
        title="Where does all that money go?"
        subtitle="Building the total up, one cause at a time"
      >
        <MoneyBridge steps={story.steps} total={story.totalRepaid} />

        {/* The same figures as text, so nothing depends on reading colour. */}
        <ul className="mt-5 space-y-3">
          {story.steps.map((s) => (
            <li key={s.key} className="flex gap-3">
              <span
                className="mt-1.5 h-3 w-3 shrink-0 rounded-sm"
                style={{ background: STEP_COLOR[s.key] }}
                aria-hidden
              />
              <div>
                <p className="text-sm font-medium text-text">
                  {s.label} — <span className="tnum">{formatINR(s.amount)}</span>{' '}
                  <span className="text-subtext0">({s.sharePct.toFixed(0)}% of the total)</span>
                </p>
                <p className="text-sm text-subtext0">{s.because}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-4">
          <Banner kind="info">
            The last two lines are what this loan costs <em>above</em> a plain fixed-rate loan with
            no pause in payments. Split between the two causes on the{' '}
            <LinkTab onClick={() => setTab('insights')}>Insights</LinkTab> tab.
          </Banner>
        </div>
      </Card>

      {/* ---- What did the rate do? -------------------------------------- */}
      <Card
        title="What did the interest rate do?"
        subtitle="It is not fixed — every change applies to the whole outstanding balance"
      >
        <p className="mb-4 leading-relaxed text-text">
          {story.rate.changes === 0 ? (
            <>
              The rate has stayed at <strong>{story.rate.startPct}%</strong> throughout.
            </>
          ) : (
            <>
              The rate started at <strong>{story.rate.startPct}%</strong> and changed{' '}
              <strong>{story.rate.changes} times</strong>, ranging between{' '}
              <strong>{story.rate.minPct}%</strong> and <strong>{story.rate.maxPct}%</strong>. Today
              it is <strong>{story.rate.currentPct}%</strong>.
            </>
          )}
        </p>
        <RateJourneyChart rate={story.rate} />
      </Card>

      {/* ---- Where are we now? ------------------------------------------ */}
      <Card title="Where does it stand today?" subtitle={`As of ${formatDate(asOf)}`}>
        <p className="mb-4 leading-relaxed text-text">
          <strong>
            {p.installmentsDone} of {p.installmentsTotal}
          </strong>{' '}
          instalments have come due, and <Money value={p.paidSoFar} /> has been paid to the bank. The
          outstanding balance is <Money value={p.outstanding} />
          {p.finishDate && (
            <>
              , and the last instalment falls on <strong>{formatDate(p.finishDate)}</strong>
            </>
          )}
          .
        </p>

        <p className="mb-4 leading-relaxed text-text">
          Interest <em>charged</em> so far is <Money value={p.interestSoFar} tone="interest" />.
          {p.capitalizedSoFar > 0.01 ? (
            <>
              {' '}
              That is not the same as interest paid —{' '}
              <Money value={p.capitalizedSoFar} tone="interest" /> of it was never handed over. It
              was added to the debt instead, which is why the two figures do not agree.
            </>
          ) : (
            <> Every rupee of it has been paid rather than added to the debt.</>
          )}
        </p>

        <ProgressBar pct={p.clearedPct} />
        <p className="mt-2 text-sm text-subtext0">
          The debt peaked at <Money value={p.highWater} /> and{' '}
          <strong className="text-text">{p.clearedPct.toFixed(1)}%</strong> of that has been cleared.
          {p.aboveOriginal && ' The balance is still above what was originally borrowed.'}
        </p>

        {story.crossoverDate && (
          <div className="mt-4">
            <Banner kind={story.crossoverDate <= asOf ? 'success' : 'info'}>
              {story.crossoverDate <= asOf ? (
                <>
                  Since <strong>{formatDate(story.crossoverDate)}</strong> each instalment has been
                  repaying more debt than interest. The hard part is behind you.
                </>
              ) : (
                <>
                  From <strong>{formatDate(story.crossoverDate)}</strong> each instalment starts
                  repaying more debt than interest. Until then most of what you pay is interest.
                </>
              )}
            </Banner>
          </div>
        )}
      </Card>

      {/* ---- Who pays what? --------------------------------------------- */}
      <Card
        title="Who is paying for this?"
        subtitle="The bank charges one balance — this is how it divides between you"
      >
        <p className="mb-4 leading-relaxed text-text">
          Interest is charged on one pot of money, then split by how much each person still owes
          that month. Repay faster and you carry less of every future interest charge.
        </p>
        <ul className="space-y-3">
          {toDate.map((t) => {
            const paid = report.positions.find((x) => x.borrowerId === t.borrowerId)?.paidToBank ?? 0
            return (
              <li key={t.borrowerId} className="rounded-lg border border-surface0 p-3">
                <p className="leading-relaxed text-text">
                  <strong>{nameOf(t.borrowerId)}</strong> took{' '}
                  <Money value={t.openingPrincipal} tone="principal" /> of the loan. So far it has
                  cost them <Money value={t.interestToDate} tone="interest" /> in interest, they have
                  put <Money value={paid} /> into the loan account, and they still owe{' '}
                  <Money value={t.outstanding} />.
                </p>
              </li>
            )
          })}
        </ul>
        <div className="mt-4">
          <Banner kind="info">
            Putting money in and owing money are different things — whoever fronts an instalment is
            owed by the others. Who is ahead is on the{' '}
            <LinkTab onClick={() => setTab('settlement')}>Settlement</LinkTab> tab.
          </Banner>
        </div>
      </Card>

      {/* ---- What if we paid it off? ------------------------------------ */}
      <Card
        title="What if you cleared it today?"
        subtitle="The single biggest lever you have"
      >
        <p className="leading-relaxed text-text">
          Handing the bank <Money value={closure.totalToClose} /> on {formatDate(asOf)} would close
          the loan and avoid <Money value={closure.interestSaved} tone="interest" /> of interest that
          has not been charged yet. The loan would end up costing{' '}
          <Money value={closure.allInCost} /> in total, against{' '}
          <Money value={closure.totalIfHeldToTerm} /> if it runs to term — a saving of{' '}
          <strong className="tnum">{savedPct.toFixed(0)}%</strong> on the whole cost of the loan.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => setTab('closure')}>See closure detail</Button>
          <Button onClick={() => setTab('division')}>See the month-by-month split</Button>
        </div>
      </Card>

      {story.warnings.length > 0 && (
        <Card title="Things worth knowing" subtitle="Flagged by the engine while it ran">
          <ul className="space-y-2">
            {story.warnings.map((w, i) => (
              <li key={i} className="text-sm text-subtext0">
                {w}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}

/** A figure inline in a sentence — tabular digits so columns of them line up. */
function Money({ value, tone }: { value: number; tone?: 'principal' | 'interest' }) {
  const cls =
    tone === 'interest'
      ? 'text-interest'
      : tone === 'principal'
        ? 'text-principal'
        : 'text-text'
  return <strong className={`tnum ${cls}`}>{formatINR(value)}</strong>
}

function ProgressBar({ pct }: { pct: number }) {
  const clamped = Math.max(0, Math.min(100, pct))
  return (
    <div
      className="h-3 w-full overflow-hidden rounded-full bg-surface0"
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Principal repaid"
    >
      <div className="h-full rounded-full bg-principal" style={{ width: `${clamped}%` }} />
    </div>
  )
}

/** An inline jump to another tab, styled as a link rather than a button. */
function LinkTab({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="font-medium text-primary underline underline-offset-2">
      {children}
    </button>
  )
}
