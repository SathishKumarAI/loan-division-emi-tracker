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
import { Banner } from './ui'
import { formatDate } from '../lib/format'
import { Section, DataTable, Th, Num, Cell } from './layout'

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
    <Section
      boxed
      title="Per person, to date"
      hint={`What each person has paid and what it has cost them, as of ${formatDate(asOf)}`}
    >
      <DataTable
        caption="Each person's share of the loan, what they have paid, and what they still owe"
        head={
          <>
            <Th>Person</Th>
            <Th align="right">Share of loan</Th>
            <Th align="right">Paid to bank</Th>
            <Th align="right">Interest to date</Th>
            <Th align="right">Principal repaid</Th>
            <Th align="right">Outstanding</Th>
          </>
        }
        foot={
          <tr className="font-semibold">
            <Cell>Total</Cell>
            <Num>{formatINR(total.openingPrincipal)}</Num>
            <Num accent="green">{formatINR(total.paidToBank)}</Num>
            <Num accent="interest">{formatINR(total.interestToDate)}</Num>
            <Num>{formatINR(total.principalRepaid)}</Num>
            <Num>{formatINR(total.outstanding)}</Num>
          </tr>
        }
      >
        {toDate.map((t) => (
          <tr key={t.borrowerId}>
            <Cell className="font-medium">{nameOf(t.borrowerId)}</Cell>
            <Num>{formatINR(t.openingPrincipal)}</Num>
            <Num accent="green">{formatINR(paidToBank(t.borrowerId))}</Num>
            <Num accent="interest">{formatINR(t.interestToDate)}</Num>
            <Num>{formatINR(t.principalRepaid)}</Num>
            <Num>{formatINR(t.outstanding)}</Num>
          </tr>
        ))}
      </DataTable>
      <div className="mt-3">
        <Banner kind="info">
          <strong>Paid to bank</strong> is what each person actually sent, from the Ledger.{' '}
          <strong>Interest to date</strong> and <strong>principal repaid</strong> are what the
          schedule charges them — split by what each still owes each month — whoever fronted the
          money. Who is ahead or behind after both is on the Settlement tab.
          {nothingRecorded && ' No payments are recorded yet, so the paid column is empty.'}
        </Banner>
      </div>
    </Section>
  )
}
