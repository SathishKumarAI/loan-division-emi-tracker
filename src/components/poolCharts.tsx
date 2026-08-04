/** Recharts visualizations for the pooled model — growth, contribution, cost. */
import { useMemo } from 'react'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts'
import type { PoolResult, Borrower, ContributionPoint } from '../engine'
import { formatINR } from '../engine'
import { formatINRCompact, formatMonthYear } from '../lib/format'

const GRID = 'var(--color-surface0)'
const AXIS = 'var(--color-subtext0)'

/** Distinct, theme-aware series colours; cycles if there are more people. */
const SERIES = [
  'var(--color-blue)',
  'var(--color-peach)',
  'var(--color-teal)',
  'var(--color-mauve)',
  'var(--color-yellow)',
  'var(--color-green)',
]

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

/** Keep long schedules readable — 142 points is fine, 1200 is not. */
const sampled = <T,>(rows: T[], max = 140): T[] => {
  if (rows.length <= max) return rows
  const step = Math.ceil(rows.length / max)
  return rows.filter((_, i) => i % step === 0 || i === rows.length - 1)
}

/**
 * The pooled balance over the whole life of the loan.
 *
 * On a moratorium loan this is the chart that tells the story: the balance
 * climbs for years before it ever starts falling, and the peak is far above
 * what was borrowed.
 */
export function PoolBalanceChart({ pool }: { pool: PoolResult }) {
  const data = sampled(pool.rows).map((r) => ({
    name: formatMonthYear(r.dueDate),
    balance: r.closingBalance,
  }))
  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="poolBal" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-blue)" stopOpacity={0.45} />
            <stop offset="100%" stopColor="var(--color-blue)" stopOpacity={0.04} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="name" stroke={AXIS} fontSize={11} minTickGap={28} />
        <YAxis stroke={AXIS} fontSize={11} tickFormatter={formatINRCompact} width={70} />
        <Tooltip {...tip} formatter={(v) => formatINR(Number(v))} />
        <ReferenceLine
          y={pool.disbursed}
          stroke="var(--color-red)"
          strokeDasharray="4 4"
          label={{ value: 'borrowed', position: 'insideTopLeft', fill: AXIS, fontSize: 11 }}
        />
        <Area
          type="monotone"
          dataKey="balance"
          stroke="var(--color-blue)"
          fill="url(#poolBal)"
          strokeWidth={2}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

/** Each person's outstanding over time, stacked to the pooled total. */
export function ContributionTimeline({
  pool,
  borrowers,
  metric = 'outstanding',
}: {
  pool: PoolResult
  borrowers: Borrower[]
  /** Which per-person series to stack. */
  metric?: 'outstanding' | 'interest' | 'principal'
}) {
  const pick = (s: PoolResult['rows'][number]['shares'][number]) =>
    metric === 'outstanding' ? s.closingBalance : metric === 'interest' ? s.interest : s.principal

  // Interest and principal are per-period; show them accumulated so the shape
  // answers "how much has each person carried so far".
  const running = new Map<string, number>()
  const data = sampled(
    pool.rows.map((r) => {
      const point: Record<string, string | number> = { name: formatMonthYear(r.dueDate) }
      for (const s of r.shares) {
        const v = pick(s)
        if (metric === 'outstanding') {
          point[s.borrowerId] = v
        } else {
          const next = (running.get(s.borrowerId) ?? 0) + v
          running.set(s.borrowerId, next)
          point[s.borrowerId] = next
        }
      }
      return point
    }),
  )

  return (
    <ResponsiveContainer width="100%" height={280}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="name" stroke={AXIS} fontSize={11} minTickGap={28} />
        <YAxis stroke={AXIS} fontSize={11} tickFormatter={formatINRCompact} width={70} />
        <Tooltip {...tip} formatter={(v) => formatINR(Number(v))} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {borrowers.map((b, i) => (
          <Area
            key={b.id}
            type="monotone"
            dataKey={b.id}
            name={b.name}
            stackId="people"
            stroke={SERIES[i % SERIES.length]}
            fill={SERIES[i % SERIES.length]}
            fillOpacity={0.35}
            strokeWidth={1.5}
          />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  )
}

/**
 * Who has been carrying the loan, over time.
 *
 * Above the zero line a person has put in more than their share of what reached
 * the bank; below it, less. A line that sits high for years is somebody
 * financing the others, which no single-date view can show.
 */
export function FloatOverTimeChart({
  series,
  borrowers,
}: {
  series: ContributionPoint[]
  borrowers: Borrower[]
}) {
  const data = useMemo(
    () =>
      sampled(
        series.map((point) => {
          const row: Record<string, string | number> = { name: formatMonthYear(point.date) }
          for (const slice of point.perBorrower) row[slice.borrowerId] = slice.net
          return row
        }),
      ),
    [series],
  )

  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="name" stroke={AXIS} fontSize={11} minTickGap={28} />
        <YAxis stroke={AXIS} fontSize={11} tickFormatter={formatINRCompact} width={70} />
        <Tooltip {...tip} formatter={(v) => formatINR(Number(v))} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {/* Square is the zero line, not the bottom of the chart. */}
        <ReferenceLine y={0} stroke={AXIS} strokeDasharray="3 3" />
        {borrowers.map((b, i) => (
          <Line
            key={b.id}
            type="monotone"
            dataKey={b.id}
            name={b.name}
            stroke={SERIES[i % SERIES.length]}
            strokeWidth={1.8}
            dot={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  )
}

/**
 * What the loan costs on top of what was borrowed, split by person.
 *
 * Interest and capitalized interest are shown separately because they are
 * different failures: interest is the price of the loan, capitalized interest
 * is the price of not having paid the interest.
 */
export function CostOfCreditBars({
  pool,
  borrowers,
}: {
  pool: PoolResult
  borrowers: Borrower[]
}) {
  const data = borrowers.map((b) => {
    const t = pool.perBorrower.find((p) => p.borrowerId === b.id)
    return {
      name: b.name,
      Principal: t?.openingPrincipal ?? 0,
      Interest: (t?.interestBorne ?? 0) - (t?.capitalized ?? 0),
      Capitalized: t?.capitalized ?? 0,
    }
  })
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="name" stroke={AXIS} fontSize={12} />
        <YAxis stroke={AXIS} fontSize={11} tickFormatter={formatINRCompact} width={70} />
        <Tooltip {...tip} formatter={(v) => formatINR(Number(v))} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="Principal" stackId="c" fill="var(--color-principal)" />
        <Bar dataKey="Interest" stackId="c" fill="var(--color-interest)" />
        <Bar dataKey="Capitalized" stackId="c" fill="var(--color-red)" />
      </BarChart>
    </ResponsiveContainer>
  )
}

/**
 * The cost of closing on each future date.
 *
 * Two lines: the payoff you would hand over, and the interest you would save by
 * closing then. The saving falls to zero as the loan runs to term — the visual
 * argument for closing sooner rather than later. A marker shows the selected
 * closure date.
 */
export function ClosureCurveChart({
  curve,
  selectedIndex,
}: {
  curve: { date: string; index: number; payoff: number; interestSaved: number }[]
  selectedIndex?: number
}) {
  const data = sampled(curve).map((c) => ({
    name: formatMonthYear(c.date),
    index: c.index,
    Payoff: c.payoff,
    'Interest saved': c.interestSaved,
  }))
  const marker = selectedIndex != null ? curve.find((c) => c.index === selectedIndex) : undefined
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="name" stroke={AXIS} fontSize={11} minTickGap={28} />
        <YAxis stroke={AXIS} fontSize={11} tickFormatter={formatINRCompact} width={70} />
        <Tooltip {...tip} formatter={(v) => formatINR(Number(v))} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {marker && (
          <ReferenceLine
            x={formatMonthYear(marker.date)}
            stroke="var(--color-mauve)"
            strokeDasharray="4 4"
            label={{ value: 'close here', position: 'top', fill: AXIS, fontSize: 11 }}
          />
        )}
        <Line type="monotone" dataKey="Payoff" stroke="var(--color-blue)" strokeWidth={2} dot={false} />
        <Line
          type="monotone"
          dataKey="Interest saved"
          stroke="var(--color-green)"
          strokeWidth={2}
          dot={false}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}

/**
 * Cumulative interest vs principal repaid over the life of the loan, with the
 * crossover — the month each installment starts repaying more principal than
 * interest — marked.
 */
export function CrossoverChart({ pool }: { pool: PoolResult }) {
  // Running totals stay inside the memo: accumulating into component-body
  // variables during render is what `react-hooks` flags, and re-deriving the
  // whole series on every unrelated render is wasted work anyway.
  const data = useMemo(
    () =>
      sampled(
        pool.rows.reduce<{ name: string; Interest: number; Principal: number }[]>((acc, r) => {
          const prev = acc[acc.length - 1]
          acc.push({
            name: formatMonthYear(r.dueDate),
            Interest: (prev?.Interest ?? 0) + r.interest,
            Principal: (prev?.Principal ?? 0) + r.principal,
          })
          return acc
        }, []),
      ),
    [pool],
  )
  // First row where a period's principal exceeds its interest.
  const crossover = pool.rows.find((r) => r.principal > r.interest)
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="name" stroke={AXIS} fontSize={11} minTickGap={28} />
        <YAxis stroke={AXIS} fontSize={11} tickFormatter={formatINRCompact} width={70} />
        <Tooltip {...tip} formatter={(v) => formatINR(Number(v))} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {crossover && (
          <ReferenceLine
            x={formatMonthYear(crossover.dueDate)}
            stroke="var(--color-peach)"
            strokeDasharray="4 4"
            label={{ value: 'crossover', position: 'top', fill: AXIS, fontSize: 11 }}
          />
        )}
        <Line type="monotone" dataKey="Interest" stroke="var(--color-interest)" strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="Principal" stroke="var(--color-principal)" strokeWidth={2} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  )
}

/**
 * Total interest under each counterfactual — the real loan against the three
 * what-ifs. The gap between "As it happened" and "Plain fixed-rate loan" is the
 * excess the cost-driver split then explains.
 */
export function ScenarioInterestBars({
  scenarios,
}: {
  scenarios: { label: string; totalInterest: number; totalCapitalized: number }[]
}) {
  const data = scenarios.map((s) => ({
    name: s.label,
    Interest: s.totalInterest - s.totalCapitalized,
    Capitalized: s.totalCapitalized,
  }))
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="name" stroke={AXIS} fontSize={11} interval={0} />
        <YAxis stroke={AXIS} fontSize={11} tickFormatter={formatINRCompact} width={70} />
        <Tooltip {...tip} formatter={(v) => formatINR(Number(v))} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="Interest" stackId="s" fill="var(--color-interest)" />
        <Bar dataKey="Capitalized" stackId="s" fill="var(--color-red)" />
      </BarChart>
    </ResponsiveContainer>
  )
}

/**
 * Extra interest the whole pool pays at each rate shock — the sensitivity of
 * total cost to the rate level.
 */
export function RateShockBars({
  shocks,
}: {
  shocks: { label: string; totalInterestDelta: number }[]
}) {
  const data = shocks.map((s) => ({ name: s.label, 'Extra interest': s.totalInterestDelta }))
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="name" stroke={AXIS} fontSize={12} />
        <YAxis stroke={AXIS} fontSize={11} tickFormatter={formatINRCompact} width={70} />
        <Tooltip {...tip} formatter={(v) => formatINR(Number(v))} />
        <Bar dataKey="Extra interest" fill="var(--color-peach)" />
      </BarChart>
    </ResponsiveContainer>
  )
}
