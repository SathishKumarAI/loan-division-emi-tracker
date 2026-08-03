import { useState } from 'react'
import { useLoanStore } from '../store/useLoanStore'
import { useUiStore } from '../store/useUiStore'
import { useLoanResult } from '../lib/useLoanResult'
import { Button, Input, Select, Field, Banner, Tag, EmptyState } from '../components/ui'
import { PageHeader, Section, DataTable, Th, Num, Cell } from '../components/layout'
import { KpiCard } from '../components/KpiCard'
import { simulatePrepayment, formatINR } from '../engine'
import type { PaymentKind } from '../engine'
import { formatDate } from '../lib/format'
import { resolveBorrowerId } from '../lib/borrowers'

export function Payments() {
  const { loan, borrowers, payments, addPayment, removePayment } = useLoanStore()
  const toast = useUiStore((s) => s.toast)
  const result = useLoanResult()

  const [form, setForm] = useState({
    borrowerId: borrowers[0]?.id ?? '',
    date: loan.startDate,
    amount: 0,
    kind: 'regular' as PaymentKind,
    applyAs: 'TENURE' as 'TENURE' | 'EMI',
  })

  const borrowerName = (id: string) => borrowers.find((b) => b.id === id)?.name ?? '—'
  // The form can outlive the person it names — see resolveBorrowerId.
  const borrowerId = resolveBorrowerId(form.borrowerId, borrowers)

  // Prepayment what-if for the chosen borrower.
  const target = result.borrowers.find((b) => b.borrower.id === borrowerId)
  let sim = null as ReturnType<typeof simulatePrepayment> | null
  if (target && form.amount > 0 && (form.kind === 'prepayment' || form.kind === 'partial') && loan.interestType === 'reducing') {
    const startDate = target.borrower.startDate ?? loan.startDate
    sim = simulatePrepayment(
      {
        principal: target.allocatedPrincipal,
        startDate,
        tenureMonths: target.borrower.tenureMonthsOverride ?? loan.tenureMonths,
        rateTimeline: loan.rateTimeline,
        resetStrategy: loan.resetStrategy,
        maxTenureMonths: loan.maxTenureMonths,
        dayCount: loan.dayCount,
      },
      { date: form.date, amount: form.amount, applyAs: form.applyAs },
    )
  }

  return (
    <div className="space-y-5">
        <PageHeader
          eyebrow="The people"
          title="Payments"
          answers="Record what was paid, and model a part-prepayment: pay the same each month for fewer months, or less each month for the same term."
        />

      <div className="grid gap-4 lg:grid-cols-2">
        <Section boxed title="Record a payment">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Person" className="col-span-2">
              <Select value={borrowerId} onChange={(e) => setForm({ ...form, borrowerId: e.target.value })}>
                {borrowers.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Date">
              <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </Field>
            <Field label="Amount (₹)">
              <Input type="number" value={form.amount} min={0} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} />
            </Field>
            <Field label="Type">
              <Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as PaymentKind })}>
                <option value="regular">Regular EMI</option>
                <option value="partial">Partial</option>
                <option value="prepayment">Prepayment</option>
                <option value="foreclosure">Foreclosure</option>
                <option value="missed">Missed</option>
              </Select>
            </Field>
            <Field label="Apply surplus as">
              <Select value={form.applyAs} onChange={(e) => setForm({ ...form, applyAs: e.target.value as 'TENURE' | 'EMI' })}>
                <option value="TENURE">Reduce tenure</option>
                <option value="EMI">Reduce EMI</option>
              </Select>
            </Field>
          </div>
          <div className="mt-4">
            <Button
              variant="primary"
              disabled={!borrowerId || form.amount <= 0}
              onClick={() => {
                addPayment({
                  borrowerId,
                  date: form.date,
                  amount: form.amount,
                  kind: form.kind,
                  applyAs: form.applyAs,
                })
                toast(`Recorded ${formatINR(form.amount)} ${form.kind} payment`)
              }}
            >
              Record payment
            </Button>
          </div>
        </Section>

        <Section boxed title="Prepayment what-if" hint="Interest saved vs the baseline schedule">
          {sim ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <KpiCard label="Interest saved" value={formatINR(sim.interestSaved)} accent="green" />
                <KpiCard label="Months saved" value={sim.monthsSaved} accent="teal" />
                <KpiCard label="New EMI" value={formatINR(sim.newEmi)} accent="blue" />
                <KpiCard label="New tenure" value={`${sim.newTenureMonths} mo`} accent="mauve" />
              </div>
              <Banner kind="info">
                Applying {formatINR(form.amount)} on {formatDate(form.date)} as{' '}
                <strong>{form.applyAs === 'TENURE' ? 'reduce tenure' : 'reduce EMI'}</strong>.
                Reducing tenure usually saves the most interest.
              </Banner>
            </div>
          ) : (
            <EmptyState
              title="Enter a prepayment to simulate"
              hint="Choose a person, set an amount, and pick 'partial' or 'prepayment' (reducing-balance loans only)."
            />
          )}
        </Section>
      </div>

      <Section boxed title="Recorded payments">
        {payments.length === 0 ? (
          <EmptyState title="No payments recorded yet" />
        ) : (
          <DataTable
            caption="Payments recorded against this loan, newest first"
            head={
              <>
                <Th>Date</Th>
                <Th>Person</Th>
                <Th>Type</Th>
                <Th align="right">Amount</Th>
                <Th align="right">Apply</Th>
                <Th>{''}</Th>
              </>
            }
          >
            {[...payments]
              .sort((a, b) => (a.date < b.date ? 1 : -1))
              .map((p) => (
                <tr key={p.id}>
                  <Cell className="whitespace-nowrap">{formatDate(p.date)}</Cell>
                  <Cell>{borrowerName(p.borrowerId)}</Cell>
                  <Cell>
                    <Tag color={p.kind === 'missed' ? 'red' : 'blue'}>{p.kind}</Tag>
                  </Cell>
                  <Num>{formatINR(p.amount)}</Num>
                  <Num className="!text-subtext0">{p.applyAs ?? '—'}</Num>
                  <Cell className="text-right">
                    <Button variant="danger" onClick={() => removePayment(p.id)}>
                      Remove
                    </Button>
                  </Cell>
                </tr>
              ))}
          </DataTable>
        )}
      </Section>
    </div>
  )
}
