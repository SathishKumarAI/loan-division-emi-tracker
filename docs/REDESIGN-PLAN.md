# Redesign plan — all 15 pages

**Brief:** make every page better designed and easier to read; layout restructure allowed.
**Constraint:** Catppuccin Latte/Mocha is locked (CLAUDE.md). All money math stays in `src/engine/`.

## The subject, named

One education loan of ~₹31 L from an Indian bank, split between three family members, on a floating
rate, with a three-year moratorium during which the debt *grew* past what was borrowed. The audience
is the three borrowers, not analysts. The app exists because the bank's own report is opaque; its
promise is that every rupee is reproducible and checkable — "show the math".

So the design should read like **a well-set financial statement**, not a SaaS dashboard. The
subject's own artifacts — ruled columns, a running Ending Balance, `[R]` markers, `Review Rate
[BENCH,-1.00]` annotations — are the vernacular to borrow from.

## What is actually wrong today

Diagnosed by reading every page, not assumed:

1. **The typography does not exist.** `--font-sans: 'Inter'` and `--font-mono: 'JetBrains Mono'` are
   declared in `index.css`, but neither font is ever loaded — no `@fontsource`, no `<link>`. Every
   page has been rendering in `system-ui`. This is the single largest cause of the generic look.
2. **No type scale.** Page titles are `text-xl`, every card title is `text-base font-semibold`, every
   body line is `text-sm`. Three sizes, one weight. Nothing signals importance, so the eye has no
   entry point.
3. **Everything is the same box.** `rounded-xl border bg-card shadow-sm`, stacked, often nested two
   deep. Card chrome outweighs the content it holds.
4. **Fifteen flat tabs** in a horizontally-scrolling row, in no meaningful order. On this laptop the
   last three are off-screen. Nothing tells a newcomer where to start, and related pages
   (Ledger/Settlement, Division/Insights) are not adjacent.
5. **Figures are not set as figures.** Money is inline `<span className="tnum">` at body size and
   body weight. The numbers are the whole point of the product and they are the least designed thing
   on the page.
6. **Tables are each bespoke.** Division, Schedule, Ledger, Settlement, Reports and the new
   per-person tables each hand-roll `<table>` markup with slightly different padding and header
   casing.

## Direction

### Type — the main lever

| Role | Face | Why |
|---|---|---|
| Headings & body | **IBM Plex Sans** | Drawn for an engineering company's documents: institutional, precise, a little severe. Reads as a record rather than a pitch. Real character in the italic. |
| Every money figure, date, rate | **IBM Plex Mono**, tabular | Same family, so the page is one document, not a mashup. Columns of rupees align on the digit. |

Self-hosted via `@fontsource-variable` — the app is local-first and must work offline, so no CDN.

A real scale, finally: `display / h1 / h2 / h3 / body / label / caption`, with figures set on their
own optical scale independent of body text.

### Signature — the figure block

One reusable way to present a money fact, used on all 15 pages:

```
INTEREST CHARGED TO DATE        ← label: caption, uppercase, tracked, muted
₹20,37,538.00                   ← figure: Plex Mono, large, tabular, decimal-aligned
over 51 instalments             ← caption: what it means, plain language
```

The figure is the hero; the container is quiet. This is where the boldness is spent — everything
around it stays disciplined.

### Structure — rules, not boxes

Replace nested cards with ruled sections: a hairline and a labelled header, the way a statement
separates schedules. Cards survive only where something genuinely is a discrete object (a person, a
scenario). Nesting a card inside a card is banned.

### Layout — grouped sidebar

Fifteen flat tabs become four named groups in a left sidebar (desktop) / drawer (mobile):

```
OVERVIEW        Dashboard · Explain
THE MONEY       Schedule · Division · Insights · Scenarios · Closure
THE PEOPLE      People · Ledger · Settlement · Payments
SETUP & DATA    Loan Setup · Import PDF · Reports · History
```

The grouping is information: it says the app answers three different questions (how does the loan
behave, who owes whom, how do I get data in) rather than fifteen unrelated ones. Related pages
become adjacent. Nothing is renamed except where the current name is jargon.

Every page gets the same header: group eyebrow, `h1`, one line saying what the page answers, and the
as-of control where the page is date-sensitive.

## Execution order

Each batch is verified in the browser at desktop and 390px, in both themes, before the next starts.

- **Batch 0 — foundation. DONE.** Plex Sans + Plex Mono bundled; type scale and figure classes in
  `index.css`; `components/layout.tsx` with `PageHeader` / `Section` / `Figure` / `FigureRow` /
  `DataTable` / `Amount`; `lib/nav.ts` + `components/Nav.tsx`; grouped sidebar and drawer in
  `App.tsx`; `KpiCard` rewritten over `Figure` so the seven pages using it inherit the treatment.
- **Batch 1 — Overview. DONE.** Dashboard rebuilt on figures and ruled sections; Explain converted
  to `PageHeader`/`Section` with mono figures in its prose.
- **Header system — DONE on all 15 pages.** Every page now opens with the same group eyebrow, `h1`
  and one-line "what this answers", and the command palette navigates from the same `NAV` model.
- **Batch 2 — The money. DONE.** Schedule, Division, Insights, Scenarios, Closure converted from
  `Card` to ruled `Section`; the Insights scenario + per-person tables and the Closure per-person
  table rebuilt on `DataTable`.
- **Batch 3 — The people. DONE.** People, Ledger, Settlement, Payments converted; Settlement's
  positions, the Ledger's movements and the Payments list rebuilt on `DataTable`; the per-person
  stat rows on People now use the inline figure treatment.
- **Batch 4 — Setup & data. DONE.** Loan Setup, Import PDF, Reports, History converted to `Section`.

### The two interactive tables — treatment applied, structure kept

`DataTable` models a plain table. Two tables in the app are not plain, so they keep their own markup
and take the treatment directly instead:

- **`ScheduleTable`** renders a dense table on md+ and a card-per-row layout below, and every row
  expands into a worksheet. Its own `Th`/`Td` now carry the `t-label` and `t-figure` classes, so it
  matches `DataTable` cell for cell — mono tabular figures right-aligned, tracked-caps headers — with
  the responsive and expand behaviour untouched. The phone cards use the inline figure treatment.
- **The Division worksheet** has interactive `SortHeader` cells and rows that expand into a per-row
  derivation. Same approach: `SortHeader` adopts `t-label`, the figure cells adopt `t-figure`, and
  `aria-sort` moved from the button onto the `<th>` where it belongs. Division's *lifetime totals*
  table was plain, so that one did move to `DataTable`.

Every table in the app now shares one visual treatment. No cell is left on the pre-redesign
padding — verified in the DOM across all fifteen pages in both themes.

## Quality floor (not negotiable)

Responsive to 390px · visible keyboard focus · `prefers-reduced-motion` respected · every figure
still traceable to the engine · no page loses a feature it has today.
