/**
 * Charts for the plain-language Story tab.
 *
 * Colour follows the app's Catppuccin tokens, one hue per cause, assigned in a
 * fixed order and never cycled. The palette was validated for colour-vision
 * separation against both surfaces; the one check it cannot pass in dark mode is
 * the lightness band, which every Mocha pastel misses. Every segment therefore
 * carries a direct value label and a legend, and the page repeats the same
 * figures as a table — identity is never carried by colour alone.
 */
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  LabelList,
  ReferenceLine,
} from 'recharts'
import { formatINR } from '../engine'
import type { MoneyStep, RateJourney } from '../engine'
import { formatINRCompact, formatMonthYear } from '../lib/format'
import { STEP_COLOR } from '../lib/storyColors'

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

/**
 * The bridge from "what you borrowed" to "what you repay".
 *
 * A waterfall rather than a pie: the question is how the total was *built up*,
 * cause by cause, and a pie cannot show a running total. The invisible `base`
 * series floats each bar to where the previous one ended.
 */
export function MoneyBridge({ steps, total }: { steps: MoneyStep[]; total: number }) {
  // Each bar floats on the running total of the ones before it.
  const data = steps.reduce<{ name: string; key: string; base: number; amount: number }[]>(
    (acc, s) => {
      const base = acc.length ? acc[acc.length - 1].base + acc[acc.length - 1].amount : 0
      acc.push({ name: s.short, key: s.key, base, amount: s.amount })
      return acc
    },
    [],
  )
  // The closing bar restates the total from the floor, so the eye can compare
  // it against the stack that produced it.
  const rows = [...data, { name: 'Total', key: 'total', base: 0, amount: total }]

  return (
    <ResponsiveContainer width="100%" height={320}>
      <BarChart data={rows} margin={{ top: 24, right: 8, left: 0, bottom: 8 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis
          dataKey="name"
          stroke={AXIS}
          fontSize={11}
          interval={0}
        />
        <YAxis stroke={AXIS} fontSize={11} tickFormatter={formatINRCompact} width={70} />
        <Tooltip
          {...tip}
          cursor={{ fill: 'var(--color-surface0)', opacity: 0.35 }}
          formatter={(v, n) => (n === 'base' ? [] : [formatINR(Number(v)), 'Amount'])}
        />
        {/* Transparent riser — floats each bar to the running total. */}
        <Bar dataKey="base" stackId="a" fill="transparent" isAnimationActive={false} />
        <Bar dataKey="amount" stackId="a" radius={[4, 4, 0, 0]} isAnimationActive={false}>
          {rows.map((r) => (
            <Cell
              key={r.key}
              fill={
                r.key === 'total'
                  ? 'var(--color-subtext0)'
                  : STEP_COLOR[r.key as MoneyStep['key']]
              }
              // 2px surface gap so adjacent fills never touch.
              stroke="var(--color-card)"
              strokeWidth={2}
            />
          ))}
          <LabelList
            dataKey="amount"
            position="top"
            fontSize={11}
            fill="var(--color-text)"
            formatter={(v) => formatINRCompact(Number(v))}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

/**
 * What the interest rate did, as a staircase.
 *
 * Stepped rather than smoothed: a rate holds flat until the day it is reset,
 * and a sloping line would imply it drifted.
 */
export function RateJourneyChart({ rate }: { rate: RateJourney }) {
  const data = rate.steps.map((s) => ({ name: formatMonthYear(s.date), rate: s.ratePct }))
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 16, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="name" stroke={AXIS} fontSize={11} minTickGap={20} />
        <YAxis
          stroke={AXIS}
          fontSize={11}
          width={48}
          domain={['dataMin - 1', 'dataMax + 1']}
          tickFormatter={(v: number) => `${v}%`}
        />
        <Tooltip {...tip} formatter={(v) => [`${Number(v)}%`, 'Annual rate']} />
        <ReferenceLine
          y={rate.startPct}
          stroke="var(--color-subtext0)"
          strokeDasharray="4 4"
          label={{ value: 'started at', fontSize: 10, fill: AXIS, position: 'insideBottomLeft' }}
        />
        <Line
          type="stepAfter"
          dataKey="rate"
          stroke="var(--color-teal)"
          strokeWidth={2}
          dot={{ r: 4, strokeWidth: 0, fill: 'var(--color-teal)' }}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}
