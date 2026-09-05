/**
 * The ledger as a picture: when each rupee moved, how big it was, and where it
 * went.
 *
 * A table of movements answers "what happened"; it does not answer "are we
 * paying steadily, and when did we stop". The scatter puts every recorded
 * movement on a real time axis at its own amount, the line behind it is the
 * running total that actually reached the bank, and the dashed verticals are
 * rate changes — the events that explain a jump in what the month costs.
 *
 * X is a timestamp, not a category, so a three-month gap looks like a
 * three-month gap.
 */
import { useMemo } from 'react'
import {
  ComposedChart,
  ResponsiveContainer,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  Line,
  Scatter,
  ReferenceLine,
} from 'recharts'
import type { RateChange } from '../engine'
import { formatINR } from '../engine'
import { formatDate, formatINRCompact, formatMonthYear } from '../lib/format'
import type { LedgerEntry } from '../lib/ledger'
import { withRunningToBank } from '../lib/ledger'

const BANK = 'var(--color-principal)'
const BETWEEN = 'var(--color-mauve)'
const MISSED = 'var(--color-red)'
const RUNNING = 'var(--color-interest)'
const GRID = 'var(--color-surface0)'
const AXIS = 'var(--color-subtext0)'

const tip = {
  contentStyle: {
    background: 'var(--color-card)',
    border: '1px solid var(--color-surface1)',
    borderRadius: 8,
    fontSize: 12,
    color: 'var(--color-text)',
  },
  labelStyle: { color: 'var(--color-subtext0)' },
}

/** Local midnight, so a date never lands in the previous month on the axis. */
const ts = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m ?? 1) - 1, d ?? 1).getTime()
}

/**
 * `ref` is renamed on the way in. Recharts spreads a datum's own keys onto the
 * SVG node it draws, and React reads a `ref` key as an element ref — a real
 * UTR string there throws "Expected ref to be a function" and takes the page
 * down. Every payment recorded with a bank reference has one.
 */
type Point = Omit<LedgerEntry, 'ref'> & { t: number; cumulative: number; reference?: string }

function EntryTooltip({ active, payload }: { active?: boolean; payload?: { payload: Point }[] }) {
  const p = payload?.[0]?.payload
  if (!active || !p) return null
  return (
    <div style={tip.contentStyle}>
      <p className="text-subtext0">{formatDate(p.date)}</p>
      <p className="font-medium">
        {p.from} → {p.to} · {p.kind}
      </p>
      <p className="tnum">{formatINR(p.amount)}</p>
      <p className="text-subtext0">
        {p.reachesBank
          ? `Reduces the balance · ${formatINR(p.cumulative)} paid to the bank so far`
          : 'Settles a private debt — the loan balance is untouched'}
      </p>
      {p.reference && <p className="text-overlay0">Ref {p.reference}</p>}
    </div>
  )
}

/**
 * @param entries oldest first — the running total is accumulated in that order.
 */
export function TransactionTimeline({
  entries,
  rateChanges = [],
}: {
  entries: LedgerEntry[]
  rateChanges?: RateChange[]
}) {
  const points: Point[] = useMemo(
    () =>
      withRunningToBank(entries).map(({ ref, ...e }) => ({
        ...e,
        reference: ref,
        t: ts(e.date),
      })),
    [entries],
  )

  const toBank = points.filter((p) => p.reachesBank)
  const between = points.filter((p) => p.kind === 'reimbursement')
  const missed = points.filter((p) => p.kind === 'missed')

  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
        <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="t"
          type="number"
          scale="time"
          domain={['dataMin', 'dataMax']}
          tickFormatter={(v) => formatMonthYear(new Date(v).toISOString().slice(0, 10))}
          tick={{ fill: AXIS, fontSize: 11 }}
          minTickGap={40}
        />
        <YAxis
          yAxisId="amount"
          tickFormatter={formatINRCompact}
          tick={{ fill: AXIS, fontSize: 11 }}
          width={64}
        />
        <YAxis
          yAxisId="cumulative"
          orientation="right"
          tickFormatter={formatINRCompact}
          tick={{ fill: AXIS, fontSize: 11 }}
          width={64}
        />
        <Tooltip {...tip} content={<EntryTooltip />} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {rateChanges.map((r) => (
          <ReferenceLine
            key={r.id}
            yAxisId="amount"
            x={ts(r.effectiveDate)}
            stroke={AXIS}
            strokeDasharray="4 4"
            label={{ value: `${r.annualRatePct}%`, fill: AXIS, fontSize: 10, position: 'top' }}
          />
        ))}
        <Line
          yAxisId="cumulative"
          type="stepAfter"
          dataKey="cumulative"
          stroke={RUNNING}
          strokeWidth={2}
          dot={false}
          name="Paid to the bank, cumulative"
        />
        <Scatter yAxisId="amount" data={toBank} dataKey="amount" fill={BANK} name="To the bank" />
        <Scatter
          yAxisId="amount"
          data={between}
          dataKey="amount"
          fill={BETWEEN}
          name="Between people"
        />
        <Scatter yAxisId="amount" data={missed} dataKey="amount" fill={MISSED} name="Missed" />
      </ComposedChart>
    </ResponsiveContainer>
  )
}
