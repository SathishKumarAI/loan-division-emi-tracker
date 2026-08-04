/**
 * Who owes whom, right now.
 *
 * The bank is one question; the three of you are another. When one person
 * services the whole installment, they are carrying the other two until they
 * reimburse. This page compares what each person's fair share came to against
 * what they actually put in, and reduces the result to the fewest transfers
 * that square everyone up.
 */
import { useMemo } from 'react'
import { useLoanStore } from '../store/useLoanStore'
import { useUiStore } from '../store/useUiStore'
import { usePoolResult, useSettlementReport } from '../lib/usePoolResult'
import { Banner, Button, Tag, EmptyState } from '../components/ui'
import { PageHeader, Section, DataTable, Th, Num, Cell } from '../components/layout'
import { KpiCard } from '../components/KpiCard'
import { CostOfCreditBars, FloatOverTimeChart } from '../components/poolCharts'
import { formatINR, contributionOverTime, floatPeaks } from '../engine'
import { formatDate, formatINRCompact, todayISO } from '../lib/format'

export function Settlement() {
  const borrowers = useLoanStore((s) => s.borrowers)
  const payments = useLoanStore((s) => s.payments)
  const settlements = useLoanStore((s) => s.settlements)
  const asOf = useLoanStore((s) => s.asOf)
  const addSettlement = useLoanStore((s) => s.addSettlement)
  const setTab = useUiStore((s) => s.setTab)
  const toast = useUiStore((s) => s.toast)
  const pool = usePoolResult()
  const report = useSettlementReport(pool)

  const series = useMemo(
    () => contributionOverTime({ pool, borrowers, payments, settlements, asOf }),
    [pool, borrowers, payments, settlements, asOf],
  )
  /** Only the people who actually ran a float are worth naming in the caption. */
  const carriers = useMemo(
    () => floatPeaks(series, borrowers).filter((p) => p.peakNet > 1),
    [series, borrowers],
  )

  const nameOf = (id: string) => borrowers.find((b) => b.id === id)?.name ?? id

  if (borrowers.length === 0) {
    return (
      <div className="space-y-4">
        <Header asOf={asOf} />
        <EmptyState title="No people yet" hint="Add the people sharing this loan on the People tab." />
      </div>
    )
  }

  const extra = pool.disbursed > 0 ? pool.totalInterest : 0

  return (
    <div className="space-y-4">
      <Header asOf={asOf} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          label="Borrowed"
          value={formatINRCompact(pool.disbursed)}
          sub="original disbursement"
          accent="blue"
        />
        <KpiCard
          label="Will be repaid"
          value={formatINRCompact(pool.disbursed + pool.totalInterest)}
          sub="principal + all interest"
          accent="peach"
        />
        <KpiCard
          label="Extra over the amount borrowed"
          value={formatINRCompact(extra)}
          sub={
            pool.disbursed > 0
              ? `${((extra / pool.disbursed) * 100).toFixed(0)}% of the principal`
              : undefined
          }
          accent="red"
        />
        <KpiCard
          label="Outstanding between you"
          value={formatINRCompact(report.outstandingBetweenPeople)}
          sub={report.balanced ? 'everyone is square' : `${report.transfers.length} transfer(s)`}
          accent={report.balanced ? 'green' : 'peach'}
        />
      </div>

      {report.warnings.map((w, i) => (
        <Banner key={i} kind="warning">
          {w}{' '}
          <button className="underline underline-offset-2" onClick={() => setTab('ledger')}>
            Go to the Ledger
          </button>
        </Banner>
      ))}

      <Section
        boxed
        title="Positions"
        hint={`Of the ${formatINR(report.recordedToBank)} that has reached the bank, who put in more than their share — as of ${formatDate(asOf)}`}
      >
        <DataTable
          caption="Each person's fair share of what has been paid, against what they actually put in"
          head={
            <>
              <Th>Person</Th>
              <Th align="right">Share</Th>
              <Th align="right">Fair share of what was paid</Th>
              <Th align="right">Paid to bank</Th>
              <Th align="right">Reimbursed out</Th>
              <Th align="right">Reimbursed in</Th>
              <Th align="right">Position</Th>
            </>
          }
        >
          {report.positions.map((p) => {
            const ahead = p.net > 0.5
            const behind = p.net < -0.5
            return (
              <tr key={p.borrowerId}>
                <Cell className="font-medium">{nameOf(p.borrowerId)}</Cell>
                <Num className="!text-subtext0">{p.sharePct.toFixed(1)}%</Num>
                <Num>{formatINR(p.fairShare)}</Num>
                <Num>{formatINR(p.paidToBank)}</Num>
                <Num>{formatINR(p.reimbursedOut)}</Num>
                <Num>{formatINR(p.reimbursedIn)}</Num>
                <Num accent={ahead ? 'green' : behind ? 'red' : 'text'}>
                  <span className="inline-flex items-center gap-2">
                    {formatINR(Math.abs(p.net))}
                    {ahead && <Tag color="green">is owed</Tag>}
                    {behind && <Tag color="red">owes</Tag>}
                    {!ahead && !behind && <Tag color="overlay0">square</Tag>}
                  </span>
                </Num>
              </tr>
            )
          })}
        </DataTable>
        <p className="mt-3 text-xs text-subtext0">
          Positions divide the {formatINR(report.recordedToBank)} actually recorded as reaching the
          bank, apportioned on each person's share of the schedule. They always sum to zero — every
          rupee someone is ahead is a rupee someone else is behind. The schedule required{' '}
          {formatINR(report.scheduledToDate)} by {formatDate(asOf)}; the gap is money not yet
          recorded, not money owed between you.
        </p>
      </Section>

      <Section
        boxed
        title="Settling up"
        hint="The fewest transfers that make everyone square"
      >
        {report.balanced ? (
          <EmptyState
            title="Everyone is square"
            hint="No transfers needed between you at this date."
          />
        ) : (
          <ul className="space-y-2">
            {report.transfers.map((t, i) => (
              <li
                key={i}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-surface0 px-4 py-3"
              >
                <span className="text-sm">
                  <strong className="text-text">{nameOf(t.fromBorrowerId)}</strong>
                  <span className="text-subtext0"> pays </span>
                  <strong className="text-text">{nameOf(t.toBorrowerId)}</strong>
                </span>
                <span className="flex items-center gap-3">
                  <span className="text-base font-semibold tnum text-text">
                    {formatINR(t.amount)}
                  </span>
                  <Button
                    onClick={() => {
                      addSettlement({
                        fromBorrowerId: t.fromBorrowerId,
                        toBorrowerId: t.toBorrowerId,
                        date: todayISO(),
                        amount: t.amount,
                        note: 'Settle-up',
                      })
                      toast(
                        `Recorded ${formatINR(t.amount)} from ${nameOf(t.fromBorrowerId)} to ${nameOf(t.toBorrowerId)}`,
                      )
                    }}
                  >
                    Mark as paid
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        boxed
        title="Who has been carrying it"
        hint={`Each person's position at every installment up to ${formatDate(asOf)} — above the line is money they are owed`}
      >
        {series.length === 0 ? (
          <p className="text-sm text-subtext0">
            No installments have fallen due yet, so there is nothing to carry.
          </p>
        ) : (
          <>
            <FloatOverTimeChart series={series} borrowers={borrowers} />
            {carriers.length > 0 && (
              <p className="mt-3 text-xs text-subtext0">
                {carriers.map((p, i) => (
                  <span key={p.borrowerId}>
                    {i > 0 && ' · '}
                    <strong className="text-text">{nameOf(p.borrowerId)}</strong> was ahead for{' '}
                    {p.monthsAhead} of {series.length} installments, peaking at{' '}
                    {formatINR(p.peakNet)} on {formatDate(p.peakDate)}
                  </span>
                ))}
              </p>
            )}
          </>
        )}
      </Section>

      <Section
        boxed
        title="What the loan costs each of you"
        hint="Principal, interest, and interest that was capitalized into the principal"
      >
        <CostOfCreditBars pool={pool} borrowers={borrowers} />
        {pool.totalCapitalized > 0 && (
          <p className="mt-3 text-xs text-subtext0">
            The red band is interest that was not paid when it fell due and was added to the
            principal instead, where it went on to earn further interest —{' '}
            {formatINR(pool.totalCapitalized)} in total.
          </p>
        )}
      </Section>
    </div>
  )
}

function Header({ asOf }: { asOf: string }) {
  return (
      <PageHeader
        eyebrow="The people"
        title="Settlement"
        answers={`Who is ahead and who is behind, as of ${formatDate(asOf)}. The loan can be perfectly serviced and someone can still be owed a great deal.`}
      />
  )
}
