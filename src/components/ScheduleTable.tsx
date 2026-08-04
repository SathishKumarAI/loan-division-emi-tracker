/**
 * Amortization schedule as an accountant's worksheet. Every row expands to
 * show the formula and step-by-step derivation behind its numbers. Rate-change
 * rows are highlighted; the final residual row is tagged.
 *
 * Responsive: a dense table on md+ screens, and a card-per-row layout on phones
 * (no horizontal-scroll table on small screens).
 */
import { useState, Fragment } from 'react'
import type { Schedule, ScheduleRow, RowTrace } from '../engine'
import { formatINR } from '../engine'
import { formatDate, formatPct } from '../lib/format'
import { Tag } from './ui'

export function ScheduleTable({ schedule }: { schedule: Schedule }) {
  const [open, setOpen] = useState<number | null>(null)
  const toggle = (i: number) => setOpen((cur) => (cur === i ? null : i))

  if (schedule.rows.length === 0) {
    return <p className="py-8 text-center text-sm text-subtext0">No installments to show.</p>
  }

  const traceFor = (i: number) => schedule.traces.find((t) => t.index === i)

  return (
    <>
      {/* Table — md and up */}
      <div
        className="hidden overflow-auto rounded-xl border border-surface0 md:block"
        style={{ maxHeight: 560 }}
      >
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-mantle">
            <tr>
              <Th>#</Th>
              <Th>Due</Th>
              <Th right>Rate</Th>
              <Th right>Opening</Th>
              <Th right>EMI</Th>
              <Th right>Interest</Th>
              <Th right>Principal</Th>
              <Th right>Closing</Th>
            </tr>
          </thead>
          <tbody>
            {schedule.rows.map((r) => {
              const trace = traceFor(r.index)
              const isOpen = open === r.index
              return (
                <Fragment key={r.index}>
                  <tr
                    onClick={() => toggle(r.index)}
                    className={`cursor-pointer border-t border-surface0 transition hover:bg-surface0/40 ${
                      r.rateChanged ? 'bg-yellow/10' : ''
                    }`}
                    aria-expanded={isOpen}
                  >
                    <Td>
                      <span className="inline-flex items-center gap-1 tnum">
                        <span className="text-overlay0">{isOpen ? '▾' : '▸'}</span>
                        {r.index}
                      </span>
                    </Td>
                    <Td className="whitespace-nowrap">{formatDate(r.dueDate)}</Td>
                    <Td right>
                      <span className="inline-flex items-center gap-1">
                        {formatPct(r.annualRatePct)}
                        {r.rateChanged && <Tag color="yellow">reset</Tag>}
                      </span>
                    </Td>
                    <Td right>{formatINR(r.openingBalance)}</Td>
                    <Td right>
                      {formatINR(r.emi)}
                      {r.isFinal && <span className="ml-1"><Tag color="mauve">final</Tag></span>}
                    </Td>
                    <Td right className="text-interest">{formatINR(r.interest)}</Td>
                    <Td right className="text-principal">{formatINR(r.principal)}</Td>
                    <Td right>{formatINR(r.closingBalance)}</Td>
                  </tr>
                  {isOpen && trace && (
                    <tr className="bg-base">
                      <td colSpan={8} className="px-4 py-3">
                        <Worksheet row={r} trace={trace} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Cards — phones */}
      <ul className="space-y-2 md:hidden">
        {schedule.rows.map((r) => {
          const trace = traceFor(r.index)
          const isOpen = open === r.index
          return (
            <li
              key={r.index}
              className={`rounded-lg border border-surface0 ${r.rateChanged ? 'bg-yellow/10' : 'bg-card'}`}
            >
              <button
                onClick={() => toggle(r.index)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
                aria-expanded={isOpen}
              >
                <span className="flex items-center gap-2 text-sm font-medium text-text">
                  <span className="text-overlay0">{isOpen ? '▾' : '▸'}</span>#{r.index}
                  <span className="text-subtext0">· {formatDate(r.dueDate)}</span>
                  {r.rateChanged && <Tag color="yellow">reset</Tag>}
                  {r.isFinal && <Tag color="mauve">final</Tag>}
                </span>
                <span className="t-figure-inline text-text">{formatINR(r.emi)}</span>
              </button>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-surface0 px-3 py-2 text-xs">
                <Cell label="Rate" value={formatPct(r.annualRatePct)} />
                <Cell label="Opening" value={formatINR(r.openingBalance)} />
                <Cell label="Interest" value={formatINR(r.interest)} accent="text-interest" />
                <Cell label="Principal" value={formatINR(r.principal)} accent="text-principal" />
                <Cell label="Closing" value={formatINR(r.closingBalance)} />
              </dl>
              {isOpen && trace && (
                <div className="px-3 pb-3">
                  <Worksheet row={r} trace={trace} />
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

function Worksheet({ row, trace }: { row: ScheduleRow; trace: RowTrace }) {
  return (
    <div className="rounded-lg border border-surface0 bg-card p-4">
      <p className="t-label mb-2 text-overlay0">Show the math — instalment #{row.index}</p>
      <p className="mb-2 font-mono text-xs text-mauve">{trace.formula}</p>
      <ol className="space-y-1">
        {trace.steps.map((s, i) => (
          <li key={i} className="font-mono text-xs text-text">
            {i + 1}. {s}
          </li>
        ))}
        <li className="pt-1 font-mono text-xs text-subtext0">
          Cumulative — interest {formatINR(row.cumulativeInterest)}, principal{' '}
          {formatINR(row.cumulativePrincipal)}
        </li>
      </ol>
    </div>
  )
}

function Cell({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-subtext0">{label}</dt>
      <dd className={`t-figure-inline ${accent ?? 'text-text'}`}>{value}</dd>
    </div>
  )
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return (
    <th
      scope="col"
      className={`t-label px-3 py-2.5 text-overlay0 ${right ? 'text-right' : 'text-left'}`}
    >
      {children}
    </th>
  )
}
/**
 * `right` marks a column of figures, which is also what decides the face: money
 * is mono and tabular so the columns align on the digit, labels are not.
 */
function Td({
  children,
  right,
  className = '',
}: {
  children: React.ReactNode
  right?: boolean
  className?: string
}) {
  return (
    <td
      className={`px-3 py-2.5 ${right ? 't-figure text-right text-[0.8125rem]' : 'text-left'} ${className}`}
    >
      {children}
    </td>
  )
}
