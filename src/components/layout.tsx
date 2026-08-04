/**
 * The shared page furniture: header, section, figure, table.
 *
 * Before these existed each page invented its own heading sizes, its own card
 * nesting and its own <table> markup, so fifteen pages looked like fifteen
 * products. Everything here is deliberately unstyled beyond the type scale in
 * index.css — the figures are the loud part, the containers are quiet.
 */
import type { ReactNode } from 'react'

/**
 * Every page opens the same way: which group you are in, what the page is, and
 * one line saying what question it answers. Date-sensitive pages hang their
 * as-of control off `actions`.
 */
export function PageHeader({
  eyebrow,
  title,
  answers,
  actions,
}: {
  eyebrow: string
  title: string
  /** One sentence: what this page tells you. Not a description of the UI. */
  answers: string
  actions?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-surface0 pb-5">
      <div className="min-w-0">
        <p className="t-label text-overlay0">{eyebrow}</p>
        <h1 className="t-h1 mt-1.5 text-text">{title}</h1>
        <p className="t-caption mt-1.5 max-w-2xl text-subtext0">{answers}</p>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-end gap-2">{actions}</div>}
    </header>
  )
}

/**
 * A ruled section, the way a statement separates schedules.
 *
 * Replaces the card-in-card nesting that made the old pages read as boxes
 * inside boxes. Use `boxed` only for something that genuinely is a discrete
 * object — one person, one scenario — never as default chrome.
 */
export function Section({
  title,
  hint,
  actions,
  children,
  boxed = false,
  className = '',
}: {
  title?: string
  hint?: string
  actions?: ReactNode
  children: ReactNode
  boxed?: boolean
  className?: string
}) {
  return (
    <section className={`${boxed ? 'rounded-xl border border-surface0 bg-card p-5' : ''} ${className}`}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="t-h2 text-text">{title}</h2>}
            {hint && <p className="t-caption mt-1 max-w-2xl text-subtext0">{hint}</p>}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

type Accent = 'text' | 'principal' | 'interest' | 'green' | 'red' | 'blue' | 'mauve' | 'teal'

const ACCENT: Record<Accent, string> = {
  text: 'text-text',
  principal: 'text-principal',
  interest: 'text-interest',
  green: 'text-green',
  red: 'text-red',
  blue: 'text-blue',
  mauve: 'text-mauve',
  teal: 'text-teal',
}

/**
 * The signature element: one money fact, set as a figure.
 *
 * Label above in small tracked caps, the number itself in mono at its own
 * optical size, and a caption underneath saying what it means. The number is
 * the hero; nothing around it competes.
 */
export function Figure({
  label,
  value,
  caption,
  accent = 'text',
  size = 'lg',
}: {
  label: string
  value: ReactNode
  caption?: ReactNode
  accent?: Accent
  size?: 'xl' | 'lg' | 'md'
}) {
  const sizeCls = size === 'xl' ? 't-figure-xl' : size === 'md' ? 't-figure-md' : 't-figure-lg'
  return (
    <div className="min-w-0">
      <p className="t-label text-overlay0">{label}</p>
      <p className={`t-figure ${sizeCls} mt-1.5 truncate ${ACCENT[accent]}`}>{value}</p>
      {caption && <p className="t-caption mt-1 text-subtext0">{caption}</p>}
    </div>
  )
}

/**
 * A row of figures under a hairline — the statement's summary band.
 * Ruled rather than boxed so a page does not open with a wall of cards.
 */
export function FigureRow({ children, cols = 4 }: { children: ReactNode; cols?: 2 | 3 | 4 }) {
  const grid =
    cols === 2
      ? 'sm:grid-cols-2'
      : cols === 3
        ? 'sm:grid-cols-2 lg:grid-cols-3'
        : 'sm:grid-cols-2 lg:grid-cols-4'
  return (
    <div
      className={`grid grid-cols-1 gap-x-6 gap-y-6 rounded-xl border border-surface0 bg-card px-5 py-5 ${grid}`}
    >
      {children}
    </div>
  )
}

/**
 * One table treatment for the whole app.
 *
 * Every page used to hand-roll this with slightly different padding and header
 * casing. Figures go in `<Num>` so money is mono and right-aligned everywhere
 * without each caller remembering to do it.
 */
export function DataTable({
  head,
  children,
  caption,
  foot,
}: {
  head: ReactNode
  children: ReactNode
  /** Screen-reader summary of what the table lists. */
  caption?: string
  foot?: ReactNode
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-surface0">
      <table className="w-full border-collapse text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className="bg-mantle">
          <tr className="[&>th]:whitespace-nowrap [&>th]:px-3 [&>th]:py-2.5 [&>th]:text-left">
            {head}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-t [&>tr]:border-surface0">{children}</tbody>
        {foot && <tfoot className="[&>tr]:border-t-2 [&>tr]:border-surface1">{foot}</tfoot>}
      </table>
    </div>
  )
}

/** A table header cell. `align="right"` for any column of figures. */
export function Th({
  children,
  align = 'left',
}: {
  children: ReactNode
  align?: 'left' | 'right'
}) {
  return (
    <th
      scope="col"
      className={`t-label text-overlay0 ${align === 'right' ? '!text-right' : ''}`}
    >
      {children}
    </th>
  )
}

/** A figure inside a table cell — mono, tabular, right-aligned. */
export function Num({
  children,
  accent = 'text',
  className = '',
}: {
  children: ReactNode
  accent?: Accent
  className?: string
}) {
  return (
    <td className={`t-figure px-3 py-2.5 text-right text-[0.8125rem] ${ACCENT[accent]} ${className}`}>
      {children}
    </td>
  )
}

/** A plain text cell. */
export function Cell({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <td className={`px-3 py-2.5 ${className}`}>{children}</td>
}

/**
 * Money inside a sentence. The prose pages lean on this heavily, so it lives
 * here rather than being redefined per page.
 */
export function Amount({ children, accent = 'text' }: { children: ReactNode; accent?: Accent }) {
  return <span className={`t-figure-inline ${ACCENT[accent]}`}>{children}</span>
}
