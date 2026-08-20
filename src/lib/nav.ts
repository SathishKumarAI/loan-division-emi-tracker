/**
 * The navigation model.
 *
 * Fifteen destinations in one flat row put the last three off-screen and told a
 * newcomer nothing about where to start. The grouping is information: this app
 * answers three different questions — how the loan behaves, who owes whom, and
 * how data gets in and out — and the groups say so.
 *
 * Lives outside the component so the sidebar, the drawer and the command
 * palette all navigate from one list.
 */
import type { Tab } from '../store/useUiStore'

export interface NavGroup {
  label: string
  items: { id: Tab; label: string }[]
}

export const NAV: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard' },
      { id: 'story', label: 'Explain' },
    ],
  },
  {
    label: 'The money',
    items: [
      { id: 'schedule', label: 'Schedule' },
      { id: 'division', label: 'Division' },
      { id: 'insights', label: 'Insights' },
      { id: 'scenarios', label: 'Scenarios' },
      { id: 'closure', label: 'Closure' },
      { id: 'compare', label: 'Compare' },
    ],
  },
  {
    label: 'The people',
    items: [
      { id: 'people', label: 'People' },
      { id: 'ledger', label: 'Ledger' },
      { id: 'settlement', label: 'Settlement' },
      { id: 'payments', label: 'Payments' },
    ],
  },
  {
    label: 'Setup & data',
    items: [
      { id: 'setup', label: 'Loan setup' },
      { id: 'import', label: 'Import PDF' },
      { id: 'reports', label: 'Reports' },
      { id: 'data', label: 'Your data' },
      { id: 'history', label: 'History' },
      { id: 'docs', label: 'The math' },
    ],
  },
]

/** The group a tab belongs to — pages show it as their header eyebrow. */
export function groupOf(tab: Tab): string {
  return NAV.find((g) => g.items.some((i) => i.id === tab))?.label ?? ''
}

