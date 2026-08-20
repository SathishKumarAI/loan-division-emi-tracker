import { useEffect, useRef, useState, lazy, Suspense } from 'react'
import { useLoanStore } from './store/useLoanStore'
import { useUiStore } from './store/useUiStore'
import { useAuditRecorder } from './lib/useAuditRecorder'
import { Toasts } from './components/Toasts'
import { CommandPalette } from './components/CommandPalette'
import { Sidebar, NavDrawer } from './components/Nav'
import { ErrorBoundary } from './components/ErrorBoundary'
import { SampleNotice } from './components/SampleNotice'

// Route pages are lazy-loaded so their heavy dependencies (Recharts on the
// chart pages, pdf.js on Import) split into separate chunks and only download
// when that page is opened.
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })))
const Story = lazy(() => import('./pages/Story').then((m) => ({ default: m.Story })))
const People = lazy(() => import('./pages/People').then((m) => ({ default: m.People })))
const LoanSetup = lazy(() => import('./pages/LoanSetup').then((m) => ({ default: m.LoanSetup })))
const Schedule = lazy(() => import('./pages/Schedule').then((m) => ({ default: m.Schedule })))
const Division = lazy(() => import('./pages/Division').then((m) => ({ default: m.Division })))
const Ledger = lazy(() => import('./pages/Ledger').then((m) => ({ default: m.Ledger })))
const Settlement = lazy(() => import('./pages/Settlement').then((m) => ({ default: m.Settlement })))
const Closure = lazy(() => import('./pages/Closure').then((m) => ({ default: m.Closure })))
const Compare = lazy(() => import('./pages/Compare').then((m) => ({ default: m.Compare })))
const Insights = lazy(() => import('./pages/Insights').then((m) => ({ default: m.Insights })))
const Payments = lazy(() => import('./pages/Payments').then((m) => ({ default: m.Payments })))
const Reports = lazy(() => import('./pages/Reports').then((m) => ({ default: m.Reports })))
const Import = lazy(() => import('./pages/Import').then((m) => ({ default: m.Import })))
const Data = lazy(() => import('./pages/Data').then((m) => ({ default: m.Data })))
const Scenarios = lazy(() => import('./pages/Scenarios').then((m) => ({ default: m.Scenarios })))
const History = lazy(() => import('./pages/History').then((m) => ({ default: m.History })))
const Docs = lazy(() => import('./pages/Docs').then((m) => ({ default: m.Docs })))

export default function App() {
  const tab = useUiStore((s) => s.tab)
  const setTab = useUiStore((s) => s.setTab)
  const setPaletteOpen = useUiStore((s) => s.setPaletteOpen)
  const theme = useLoanStore((s) => s.theme)
  const toggleTheme = useLoanStore((s) => s.toggleTheme)
  const mainRef = useRef<HTMLElement>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  useAuditRecorder()

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])

  // Focus management: on tab change, move focus to the main region so keyboard
  // and screen-reader users land on the new content (WCAG 2.4.3).
  useEffect(() => {
    mainRef.current?.focus()
  }, [tab])

  return (
    <div className="min-h-full">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:text-oncolor"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 border-b border-surface0 bg-base/85 backdrop-blur">
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <button
              onClick={() => setDrawerOpen(true)}
              className="rounded-lg border border-surface1 px-2 py-1.5 text-sm text-subtext0 hover:bg-surface0/40 lg:hidden"
              aria-label="Open sections"
              aria-expanded={drawerOpen}
            >
              ☰
            </button>
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary font-bold text-oncolor">
              ₹
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold text-text">Loan Division Tracker</p>
              <p className="hidden text-xs text-subtext0 sm:block">
                One loan, three people, every rupee accounted for
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPaletteOpen(true)}
              className="hidden items-center gap-1.5 rounded-lg border border-surface1 px-2.5 py-1.5 text-xs text-subtext0 hover:bg-surface0/40 sm:flex"
              aria-label="Open command palette"
            >
              <span>Search</span>
              <kbd className="rounded bg-surface0 px-1.5 py-0.5 font-mono text-[10px] text-subtext0">
                ⌘K
              </kbd>
            </button>
            <button
              onClick={toggleTheme}
              className="rounded-lg border border-surface1 px-2.5 py-1.5 text-sm text-subtext0 hover:bg-surface0/40"
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            >
              {theme === 'light' ? '🌙' : '☀️'}
            </button>
          </div>
        </div>
      </header>

      <div className="flex">
        <Sidebar tab={tab} onPick={setTab} />
        <NavDrawer
          open={drawerOpen}
          tab={tab}
          onPick={setTab}
          onClose={() => setDrawerOpen(false)}
        />

        <main
          id="main"
          ref={mainRef}
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-6xl">
            {/* Every page shows figures derived from the loan, so every page
                has to say when that loan is the demo. */}
            <SampleNotice />
            <ErrorBoundary resetKey={tab}>
              <Suspense fallback={<PageSkeleton />}>
                {tab === 'dashboard' && <Dashboard />}
                {tab === 'story' && <Story />}
                {tab === 'people' && <People />}
                {tab === 'setup' && <LoanSetup />}
                {tab === 'schedule' && <Schedule />}
                {tab === 'division' && <Division />}
                {tab === 'ledger' && <Ledger />}
                {tab === 'settlement' && <Settlement />}
                {tab === 'closure' && <Closure />}
                {tab === 'compare' && <Compare />}
                {tab === 'insights' && <Insights />}
                {tab === 'payments' && <Payments />}
                {tab === 'scenarios' && <Scenarios />}
                {tab === 'import' && <Import />}
                {tab === 'data' && <Data />}
                {tab === 'reports' && <Reports />}
                {tab === 'history' && <History />}
                {tab === 'docs' && <Docs />}
              </Suspense>
            </ErrorBoundary>

            <footer className="mt-12 space-y-1 border-t border-surface0 pt-5 text-xs text-overlay0">
              <p>
                Every figure is computed in your browser and traceable to the schedule it came from.
                Nothing is uploaded and there is no account.
              </p>
              <p>
                Computed estimates for your own planning — not financial advice, and not a lender's
                statement or certificate. Your data lives in this browser:{' '}
                <button
                  onClick={() => setTab('data')}
                  className="underline decoration-dotted underline-offset-4 hover:text-subtext0"
                >
                  take a backup
                </button>
                .
              </p>
            </footer>
          </div>
        </main>
      </div>

      <Toasts />
      <CommandPalette />
    </div>
  )
}

/** Skeleton shown while a lazy page chunk loads — mirrors the header-then-content layout. */
function PageSkeleton() {
  return (
    <div className="animate-pulse space-y-6" aria-hidden>
      <div className="space-y-2 border-b border-surface0 pb-5">
        <div className="h-3 w-24 rounded bg-surface0" />
        <div className="h-6 w-56 rounded bg-surface0" />
      </div>
      <div className="h-28 rounded-xl bg-surface0" />
      <div className="h-64 rounded-xl bg-surface0" />
    </div>
  )
}
