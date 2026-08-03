/**
 * Per person, as at the reference date: what they have put in and what it has
 * cost them.
 *
 * The rest of the Dashboard reads `useLoanResult` — the independent-sub-loan
 * model. This table reads the pool engine instead, so its figures agree with
 * Division and Settlement rather than with the consolidated KPIs above it.
 * Two columns answer two different questions and are deliberately both here:
 * `paid to bank` is money this person actually sent, from the Ledger, while the
 * rest is what the schedule charges them whoever fronted it.
 */
import { useMemo } from 'react'
import { useLoanStore } from '../store/useLoanStore'
import { usePoolResult, useSettlementReport } from '../lib/usePoolResult'
import { poolTotalsAsOf, formatINR } from '../engine'
import { Card, Banner } from './ui'
import { formatDate } from '../lib/format'

export function PerPersonToDate() {
  const borrowers = useLoanStore((s) => s.borrowers)
  const asOf = useLoanStore((s) => s.asOf)
  const pool = usePoolResult()
  const report = useSettlementReport(pool)

  const toDate = useMemo(() => poolTotalsAsOf(pool, asOf), [pool, asOf])
  const nameOf = (id: string) => borrowers.find((b) => b.id === id)?.name ?? id
  const paidToBank = (id: string) =>
    report.positions.find((p) => p.borrowerId === id)?.paidToBank ?? 0

  const total = toDate.reduce(
    (a, t) => ({
      openingPrincipal: a.openingPrincipal + t.openingPrincipal,
      paidToBank: a.paidToBank + paidToBank(t.borrowerId),
      interestToDate: a.interestToDate + t.interestToDate,
      principalRepaid: a.principalRepaid + t.principalRepaid,
      outstanding: a.outstanding + t.outstanding,
    }),
    { openingPrincipal: 0, paidToBank: 0, interestToDate: 0, principalRepaid: 0, outstanding: 0 },
  )

  const nothingRecorded = total.paidToBank < 0.01

  return (
    <Card
      title="Per person, to date"
      subtitle={`What each person has paid and what it has cost them, as of ${formatDate(asOf)}`}
    >
      <div className="overflow-auto rounded-lg border border-surface0">
        <table className="w-full text-sm tnum">
          <thead className="bg-mantle text-left text-xs uppercase tracking-wide text-subtext0">
            <tr>
              <th className="px-3 py-2">Person</th>
              <th className="px-3 py-2 text-right">Share of loan</th>
              <th className="px-3 py-2 text-right">Paid to bank</th>
              <th className="px-3 py-2 text-right">Interest to date</th>
              <th className="px-3 py-2 text-right">Principal repaid</th>
              <th className="px-3 py-2 text-right">Outstanding</th>
            </tr>
          </thead>
          <tbody>
            {toDate.map((t) => (
              <tr key={t.borrowerId} className="border-t border-surface0">
                <td className="px-3 py-2 font-medium">{nameOf(t.borrowerId)}</td>
                <td className="px-3 py-2 text-right">{formatINR(t.openingPrincipal)}</td>
                <td className="px-3 py-2 text-right text-green">
                  {formatINR(paidToBank(t.borrowerId))}
                </td>
                <td className="px-3 py-2 text-right text-interest">{formatINR(t.interestToDate)}</td>
                <td className="px-3 py-2 text-right">{formatINR(t.principalRepaid)}</td>
                <td className="px-3 py-2 text-right">{formatINR(t.outstanding)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-surface1 font-semibold">
              <td className="px-3 py-2">Total</td>
              <td className="px-3 py-2 text-right">{formatINR(total.openingPrincipal)}</td>
              <td className="px-3 py-2 text-right text-green">{formatINR(total.paidToBank)}</td>
              <td className="px-3 py-2 text-right text-interest">
                {formatINR(total.interestToDate)}
              </td>
              <td className="px-3 py-2 text-right">{formatINR(total.principalRepaid)}</td>
              <td className="px-3 py-2 text-right">{formatINR(total.outstanding)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="mt-3">
        <Banner kind="info">
          <strong>Paid to bank</strong> is what each person actually sent, from the Ledger.{' '}
          <strong>Interest to date</strong> and <strong>principal repaid</strong> are what the
          schedule charges them — split by what each still owes each month — whoever fronted the
          money. Who is ahead or behind after both is on the Settlement tab.
          {nothingRecorded && ' No payments are recorded yet, so the paid column is empty.'}
        </Banner>
      </div>
    </Card>
  )
}
