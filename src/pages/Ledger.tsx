/**
 * Who paid what, to whom.
 *
 * Two kinds of money move in this arrangement and they are not the same thing:
 * money that reaches the bank and reduces the loan, and money that moves
 * between people to reimburse whoever fronted it. Mixing them up either repays
 * the loan twice or loses track of who is owed. This page records both and
 * keeps them visibly distinct.
 */
import { useMemo, useState } from 'react'
import { useLoanStore } from '../store/useLoanStore'
import { useUiStore } from '../store/useUiStore'
import { Card, Button, Input, Select, Field, Tag, Banner, EmptyState } from '../components/ui'
import { KpiCard } from '../components/KpiCard'
import { formatINR } from '../engine'
import type { PaymentKind } from '../engine'
import { formatDate, formatINRCompact, todayISO } from '../lib/format'
import { resolveBorrowerId } from '../lib/borrowers'

type Entry = {
  id: string
  date: string
  /** Ids, so filtering never depends on two people having distinct names. */
  fromId: string
  toId: string
  from: string
  to: string
  amount: number
  kind: string
  reachesBank: boolean
  note?: string
  ref?: string
  remove: () => void
}

export function Ledger() {
  const { borrowers, payments, settlements, addPayment, removePayment, addSettlement, removeSettlement } =
    useLoanStore()
  const toast = useUiStore((s) => s.toast)
  const [filter, setFilter] = useState<string>('all')

  const nameOf = (id: string) => borrowers.find((b) => b.id === id)?.name ?? id

  const entries = useMemo<Entry[]>(() => {
    const fromPayments: Entry[] = payments.map((p) => ({
      id: p.id,
      date: p.date,
      fromId: p.borrowerId,
      toId: (p.paidTo ?? 'bank') === 'bank' ? 'bank' : (p.paidTo as string),
      from: nameOf(p.borrowerId),
      to: (p.paidTo ?? 'bank') === 'bank' ? 'Bank' : nameOf(p.paidTo as string),
      amount: p.amount,
      kind: p.kind,
      reachesBank: (p.paidTo ?? 'bank') === 'bank' && p.kind !== 'missed',
      note: p.note,
      ref: p.ref,
      remove: () => removePayment(p.id),
    }))
    const fromSettlements: Entry[] = settlements.map((s) => ({
      id: s.id,
      date: s.date,
      fromId: s.fromBorrowerId,
      toId: s.toBorrowerId,
      from: nameOf(s.fromBorrowerId),
      to: nameOf(s.toBorrowerId),
      amount: s.amount,
      kind: 'reimbursement',
      reachesBank: false,
      note: s.note,
      ref: s.ref,
      remove: () => removeSettlement(s.id),
    }))
    return [...fromPayments, ...fromSettlements].sort((a, b) => (a.date < b.date ? 1 : -1))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payments, settlements, borrowers])

  const visible =
    filter === 'all' ? entries : entries.filter((e) => e.fromId === filter || e.toId === filter)

  const toBank = entries.filter((e) => e.reachesBank).reduce((a, e) => a + e.amount, 0)
  const betweenPeople = entries
    .filter((e) => e.kind === 'reimbursement')
    .reduce((a, e) => a + e.amount, 0)

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-text">Ledger</h1>
        <p className="mt-1 text-sm text-subtext0">
          Every rupee that has moved — to the bank, and between the three of you. Only money that
          reached the bank reduces the loan.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Paid to the bank" value={formatINRCompact(toBank)} accent="green" />
        <KpiCard label="Moved between people" value={formatINRCompact(betweenPeople)} accent="blue" />
        <KpiCard label="Entries recorded" value={entries.length} />
        <KpiCard label="People" value={borrowers.length} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <RecordPayment
          borrowers={borrowers}
          onAdd={(p) => {
            addPayment(p)
            toast(`Recorded ${formatINR(p.amount)} to ${p.paidTo === 'bank' ? 'the bank' : nameOf(p.paidTo!)}`)
          }}
        />
        <RecordSettlement
          borrowers={borrowers}
          onAdd={(s) => {
            addSettlement(s)
            toast(`Recorded ${formatINR(s.amount)} from ${nameOf(s.fromBorrowerId)} to ${nameOf(s.toBorrowerId)}`)
          }}
        />
      </div>

      <Card
        title="All movements"
        subtitle="Newest first"
        actions={
          <Field label="Filter" className="w-44">
            <Select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">Everyone</option>
              {borrowers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </Field>
        }
      >
        {visible.length === 0 ? (
          <EmptyState
            title="Nothing recorded yet"
            hint="Record who paid the bank each month, and any reimbursements between people. The Settlement tab needs this to work out who is ahead."
          />
        ) : (
          <div className="overflow-auto rounded-lg border border-surface0">
            <table className="w-full text-sm tnum">
              <thead className="bg-mantle text-left text-xs uppercase tracking-wide text-subtext0">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">From</th>
                  <th className="px-3 py-2">To</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                  <th className="px-3 py-2">Effect on loan</th>
                  <th className="px-3 py-2">Reference</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {visible.map((e) => (
                  <tr key={e.id} className="border-t border-surface0">
                    <td className="px-3 py-2 whitespace-nowrap">{formatDate(e.date)}</td>
                    <td className="px-3 py-2">{e.from}</td>
                    <td className="px-3 py-2">
                      {e.to === 'Bank' ? <Tag color="green">Bank</Tag> : e.to}
                    </td>
                    <td className="px-3 py-2">
                      <Tag color={e.kind === 'missed' ? 'red' : e.kind === 'reimbursement' ? 'mauve' : 'blue'}>
                        {e.kind}
                      </Tag>
                    </td>
                    <td className="px-3 py-2 text-right font-medium">{formatINR(e.amount)}</td>
                    <td className="px-3 py-2 text-xs text-subtext0">
                      {e.reachesBank ? 'reduces the balance' : 'settles a private debt'}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-overlay0">{e.ref ?? '—'}</td>
                    <td className="px-3 py-2 text-right">
                      <Button variant="danger" onClick={e.remove}>
                        Remove
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}

function RecordPayment({
  borrowers,
  onAdd,
}: {
  borrowers: { id: string; name: string }[]
  onAdd: (p: {
    borrowerId: string
    date: string
    amount: number
    kind: PaymentKind
    paidTo: string
    ref?: string
  }) => void
}) {
  const [f, setF] = useState({
    borrowerId: borrowers[0]?.id ?? '',
    date: todayISO(),
    amount: 0,
    kind: 'regular' as PaymentKind,
    paidTo: 'bank',
    ref: '',
  })
  const extra = f.kind === 'prepayment' || f.kind === 'partial' || f.kind === 'foreclosure'

  // Resolve both ids against the current people, and fall back to the bank when
  // the reimbursement target has been removed or is now the payer themselves —
  // a person cannot reimburse themselves.
  const borrowerId = resolveBorrowerId(f.borrowerId, borrowers)
  const paidTo =
    f.paidTo !== 'bank' && (f.paidTo === borrowerId || !borrowers.some((b) => b.id === f.paidTo))
      ? 'bank'
      : f.paidTo

  return (
    <Card title="Record a payment" subtitle="Money one person sent — usually to the bank">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Who paid">
          <Select value={borrowerId} onChange={(e) => setF({ ...f, borrowerId: e.target.value })}>
            {borrowers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Paid to">
          <Select value={paidTo} onChange={(e) => setF({ ...f, paidTo: e.target.value })}>
            <option value="bank">The bank</option>
            {borrowers
              .filter((b) => b.id !== borrowerId)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} (reimbursement)
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Date">
          <Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
        </Field>
        <Field label="Amount (₹)">
          <Input
            type="number"
            min={0}
            value={f.amount}
            onChange={(e) => setF({ ...f, amount: Number(e.target.value) })}
          />
        </Field>
        <Field label="Type">
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as PaymentKind })}>
            <option value="regular">Scheduled installment</option>
            <option value="partial">Partial (extra)</option>
            <option value="prepayment">Prepayment (extra)</option>
            <option value="foreclosure">Foreclosure</option>
            <option value="missed">Missed</option>
          </Select>
        </Field>
        <Field label="Reference" hint="UTR or transaction id">
          <Input value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} placeholder="optional" />
        </Field>
      </div>

      <div className="mt-3 space-y-3">
        <Banner kind={extra ? 'info' : 'warning'}>
          {extra ? (
            <>
              Extra payments <strong>reduce the balance</strong> on top of the schedule, and stop
              accruing interest from the day they land.
            </>
          ) : (
            <>
              A scheduled installment is <strong>already in the schedule</strong>. Recording it here
              tracks who actually paid it — it does not reduce the balance a second time.
            </>
          )}
        </Banner>
        <Button
          variant="primary"
          disabled={!borrowerId || f.amount <= 0}
          onClick={() => {
            onAdd({ ...f, borrowerId, paidTo, ref: f.ref || undefined })
            setF({ ...f, borrowerId, paidTo, amount: 0, ref: '' })
          }}
        >
          Record payment
        </Button>
      </div>
    </Card>
  )
}

function RecordSettlement({
  borrowers,
  onAdd,
}: {
  borrowers: { id: string; name: string }[]
  onAdd: (s: {
    fromBorrowerId: string
    toBorrowerId: string
    date: string
    amount: number
    ref?: string
  }) => void
}) {
  const [f, setF] = useState({
    fromBorrowerId: borrowers[1]?.id ?? borrowers[0]?.id ?? '',
    toBorrowerId: borrowers[0]?.id ?? '',
    date: todayISO(),
    amount: 0,
    ref: '',
  })
  // Both ends must still be people who exist — see resolveBorrowerId.
  const fromBorrowerId = resolveBorrowerId(f.fromBorrowerId, borrowers)
  const toBorrowerId = resolveBorrowerId(f.toBorrowerId, borrowers)
  const same = fromBorrowerId === toBorrowerId

  return (
    <Card
      title="Record a reimbursement"
      subtitle="Money moved between people to settle up — never touches the loan"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="From">
          <Select
            value={fromBorrowerId}
            onChange={(e) => setF({ ...f, fromBorrowerId: e.target.value })}
          >
            {borrowers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="To" error={same ? 'Pick two different people' : undefined}>
          <Select
            value={toBorrowerId}
            onChange={(e) => setF({ ...f, toBorrowerId: e.target.value })}
          >
            {borrowers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Date">
          <Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
        </Field>
        <Field label="Amount (₹)">
          <Input
            type="number"
            min={0}
            value={f.amount}
            onChange={(e) => setF({ ...f, amount: Number(e.target.value) })}
          />
        </Field>
        <Field label="Reference" hint="UTR or transaction id" className="sm:col-span-2">
          <Input value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} placeholder="optional" />
        </Field>
      </div>
      <div className="mt-4">
        <Button
          variant="primary"
          disabled={same || f.amount <= 0}
          onClick={() => {
            onAdd({ ...f, fromBorrowerId, toBorrowerId, ref: f.ref || undefined })
            setF({ ...f, fromBorrowerId, toBorrowerId, amount: 0, ref: '' })
          }}
        >
          Record reimbursement
        </Button>
      </div>
    </Card>
  )
}
