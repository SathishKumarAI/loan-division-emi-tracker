/**
 * Who owes whom, right now.
 *
 * The bank is one question; the three of you are another. When one person
 * services the whole installment, they are carrying the other two until they
 * reimburse. This page compares what each person's fair share came to against
 * what they actually put in, and reduces the result to the fewest transfers
 * that square everyone up.
 */
import { useLoanStore } from '../store/useLoanStore'
import { useUiStore } from '../store/useUiStore'
import { usePoolResult, useSettlementReport } from '../lib/usePoolResult'
import { Card, Banner, Button, Tag, EmptyState } from '../components/ui'
import { KpiCard } from '../components/KpiCard'
import { CostOfCreditBars } from '../components/poolCharts'
import { formatINR } from '../engine'
import { formatDate, formatINRCompact, todayISO } from '../lib/format'

export function Settlement() {
  const borrowers = useLoanStore((s) => s.borrowers)
  const asOf = useLoanStore((s) => s.asOf)
  const addSettlement = useLoanStore((s) => s.addSettlement)
  const setTab = useUiStore((s) => s.setTab)
  const toast = useUiStore((s) => s.toast)
  const pool = usePoolResult()
  const report = useSettlementReport(pool)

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

      <Card
        title="Positions"
        subtitle={`Of the ${formatINR(report.recordedToBank)} that has reached the bank, who put in more than their share — as of ${formatDate(asOf)}`}
      >
        <div className="overflow-auto rounded-lg border border-surface0">
          <table className="w-full text-sm tnum">
            <thead className="bg-mantle text-left text-xs uppercase tracking-wide text-subtext0">
              <tr>
                <th className="px-3 py-2">Person</th>
                <th className="px-3 py-2 text-right">Share</th>
                <th className="px-3 py-2 text-right">Fair share of what was paid</th>
                <th className="px-3 py-2 text-right">Paid to bank</th>
                <th className="px-3 py-2 text-right">Reimbursed out</th>
                <th className="px-3 py-2 text-right">Reimbursed in</th>
                <th className="px-3 py-2 text-right">Position</th>
              </tr>
            </thead>
            <tbody>
              {report.positions.map((p) => {
                const ahead = p.net > 0.5
                const behind = p.net < -0.5
                return (
                  <tr key={p.borrowerId} className="border-t border-surface0">
                    <td className="px-3 py-2 font-medium">{nameOf(p.borrowerId)}</td>
                    <td className="px-3 py-2 text-right text-subtext0">{p.sharePct.toFixed(1)}%</td>
                    <td className="px-3 py-2 text-right">{formatINR(p.fairShare)}</td>
                    <td className="px-3 py-2 text-right">{formatINR(p.paidToBank)}</td>
                    <td className="px-3 py-2 text-right">{formatINR(p.reimbursedOut)}</td>
                    <td className="px-3 py-2 text-right">{formatINR(p.reimbursedIn)}</td>
                    <td className="px-3 py-2 text-right">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className={ahead ? 'text-green' : behind ? 'text-red' : 'text-subtext0'}
                        >
                          {formatINR(Math.abs(p.net))}
                        </span>
                        {ahead && <Tag color="green">is owed</Tag>}
                        {behind && <Tag color="red">owes</Tag>}
                        {!ahead && !behind && <Tag color="overlay0">square</Tag>}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-subtext0">
          Positions divide the {formatINR(report.recordedToBank)} actually recorded as reaching the
          bank, apportioned on each person's share of the schedule. They always sum to zero — every
          rupee someone is ahead is a rupee someone else is behind. The schedule required{' '}
          {formatINR(report.scheduledToDate)} by {formatDate(asOf)}; the gap is money not yet
          recorded, not money owed between you.
        </p>
      </Card>

      <Card
        title="Settling up"
        subtitle="The fewest transfers that make everyone square"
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
      </Card>

      <Card
        title="What the loan costs each of you"
        subtitle="Principal, interest, and interest that was capitalized into the principal"
      >
        <CostOfCreditBars pool={pool} borrowers={borrowers} />
        {pool.totalCapitalized > 0 && (
          <p className="mt-3 text-xs text-subtext0">
            The red band is interest that was not paid when it fell due and was added to the
            principal instead, where it went on to earn further interest —{' '}
            {formatINR(pool.totalCapitalized)} in total.
          </p>
        )}
      </Card>
    </div>
  )
}

function Header({ asOf }: { asOf: string }) {
  return (
    <div>
      <h1 className="text-xl font-semibold text-text">Settlement</h1>
      <p className="mt-1 text-sm text-subtext0">
        Who is ahead and who is behind, as of {formatDate(asOf)}. The loan can be perfectly serviced
        and someone can still be owed a great deal.
      </p>
    </div>
  )
}
