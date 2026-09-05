import { useEffect, useMemo, useRef, useState } from 'react'
import { useLoanStore } from '../store/useLoanStore'
import type { PersistedState } from '../store/useLoanStore'
import { useUiStore } from '../store/useUiStore'
import { useLoanResult } from '../lib/useLoanResult'
import { usePoolResult } from '../lib/usePoolResult'
import { backendHealthy, saveDataset, getDataset } from '../lib/api'
import { Button, Banner, Tag } from '../components/ui'
import { PageHeader, Section, DataTable, Th, Num, Cell } from '../components/layout'
import { formatINR, activeAnnualRate, byFiscalYear } from '../engine'
import { cmpISO } from '../engine'
import { exportStatementPDF, exportICS, exportJSON, exportFiscalYearCSV, exportWorkbookXLSX } from '../lib/export'
import { formatDate } from '../lib/format'

export function Reports() {
  const store = useLoanStore()
  const { loan, borrowers, payments, asOf, importData, resetToSeed } = store
  const toast = useUiStore((s) => s.toast)
  const result = useLoanResult()
  const pool = usePoolResult()
  const years = useMemo(() => byFiscalYear(pool), [pool])
  const nameOf = (id: string) => borrowers.find((b) => b.id === id)?.name ?? id
  /** Whether any year rolled interest into the balance instead of paying it. */
  const anyCapitalized = years.some((y) => y.interestCapitalized > 0)
  const fileInput = useRef<HTMLInputElement>(null)
  const [backendOk, setBackendOk] = useState(false)
  const [syncing, setSyncing] = useState(false)

  useEffect(() => {
    backendHealthy().then((h) => setBackendOk(h.ok))
  }, [])

  // Every backup path goes through here. Leaving `settlements` out silently
  // drops every reimbursement between people on export and on re-import.
  const snapshotData = (): PersistedState => ({
    loan,
    borrowers,
    payments,
    settlements: store.settlements,
    asOf,
    theme: store.theme,
  })

  const saveToServer = async () => {
    setSyncing(true)
    try {
      await saveDataset('primary', 'Primary loan', snapshotData())
      toast('Saved to server')
    } catch (e) {
      toast(`Save failed: ${e instanceof Error ? e.message : ''}`, 'error')
    } finally {
      setSyncing(false)
    }
  }

  const loadFromServer = async () => {
    setSyncing(true)
    try {
      const ds = await getDataset('primary')
      importData(ds.data as PersistedState)
      toast('Loaded from server')
    } catch (e) {
      toast(`Load failed: ${e instanceof Error ? e.message : 'no saved dataset'}`, 'error')
    } finally {
      setSyncing(false)
    }
  }

  const snapshotFor = (schedule: typeof result.borrowers[number]['schedule'], startDate: string) => {
    let interestPaid = 0
    let principalPaid = 0
    let outstanding = schedule.principal
    let emisLeft = schedule.rows.length
    for (const r of schedule.rows) {
      if (cmpISO(r.dueDate, asOf) <= 0) {
        interestPaid += r.interest
        principalPaid += r.principal
        outstanding = r.closingBalance
        emisLeft -= 1
      }
    }
    const apr = activeAnnualRate(loan.rateTimeline, asOf < startDate ? startDate : asOf, loan.rateTimeline[0]?.annualRatePct ?? 0)
    return { interestPaid, principalPaid, outstanding, emisLeft, apr }
  }

  const onImport = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result)) as PersistedState
        if (!data.loan || !Array.isArray(data.borrowers)) throw new Error('shape')
        importData(data)
        toast('Backup imported')
      } catch {
        toast('Invalid JSON backup file', 'error')
      }
    }
    reader.readAsText(file)
  }

  return (
    <div className="space-y-5">
        <PageHeader
          eyebrow="Setup & data"
          title="Reports & export"
          answers="Per-person statements to hand over, calendar reminders for the due dates, and a full backup of everything in the app."
        />

      <Section
        boxed
        title="Everything, one Excel workbook"
        hint="Summary, people, rate timeline, the money timeline, financial years, Section 80E, and every schedule — one sheet each, formatted for reading"
        actions={
          <Button
            variant="primary"
            onClick={() => {
              exportWorkbookXLSX(
                { loan, borrowers, payments, settlements: store.settlements, asOf, result, years },
                `loan-division-${asOf}`,
              )
              toast('Excel workbook downloaded')
            }}
          >
            Export Excel
          </Button>
        }
      >
        <Banner kind="info">
          Amounts are real number cells in rupee format and dates are real dates, so Excel can sum,
          sort and filter them. Every sheet has a header filter and a totals row.
        </Banner>
      </Section>

      <Section
        title="Year by year"
        hint="Indian financial years, 1 April to 31 March — what the loan charged and what was paid"
        actions={
          <Button
            onClick={() => {
              exportFiscalYearCSV(years, nameOf, 'loan-by-financial-year')
              toast('Financial-year summary downloaded')
            }}
          >
            Export CSV
          </Button>
        }
      >
        <DataTable
          caption="Interest and principal by Indian financial year, with the per-person split"
          head={
            <>
              <Th>Year</Th>
              <Th align="right">Installments</Th>
              <Th align="right">Interest charged</Th>
              {anyCapitalized && <Th align="right">Of that, capitalized</Th>}
              <Th align="right">Interest paid</Th>
              <Th align="right">Principal repaid</Th>
              <Th align="right">Closing balance</Th>
            </>
          }
          foot={
            <tr className="font-semibold">
              <Cell>All years</Cell>
              <Num>{years.reduce((n, y) => n + y.installments, 0)}</Num>
              <Num accent="interest">
                {formatINR(years.reduce((n, y) => n + y.interestCharged, 0))}
              </Num>
              {anyCapitalized && (
                <Num>{formatINR(years.reduce((n, y) => n + y.interestCapitalized, 0))}</Num>
              )}
              <Num accent="interest">
                {formatINR(years.reduce((n, y) => n + y.interestPaid, 0))}
              </Num>
              <Num accent="principal">
                {formatINR(years.reduce((n, y) => n + y.principalRepaid, 0))}
              </Num>
              <Num>—</Num>
            </tr>
          }
        >
          {years.map((y) => (
            <tr key={y.label} className="[&>td]:px-3 [&>td]:py-2.5">
              <Cell>
                <span className="font-medium text-text">{y.label}</span>
                <span className="t-caption block text-subtext0">
                  {formatDate(y.startDate)} – {formatDate(y.endDate)}
                </span>
              </Cell>
              <Num>{y.installments}</Num>
              <Num accent="interest">{formatINR(y.interestCharged)}</Num>
              {anyCapitalized && <Num>{formatINR(y.interestCapitalized)}</Num>}
              <Num accent="interest">{formatINR(y.interestPaid)}</Num>
              <Num accent="principal">{formatINR(y.principalRepaid)}</Num>
              <Num>{formatINR(y.closingBalance)}</Num>
            </tr>
          ))}
        </DataTable>
      </Section>

      <Section
        title="Section 80E — interest paid, by person"
        hint="An education loan lets each borrower deduct the interest they paid that year. Capitalized interest is not paid interest, so it is excluded."
      >
        <DataTable
          caption="Interest each person paid in each financial year, the figure Section 80E is claimed on"
          head={
            <>
              <Th>Year</Th>
              {borrowers.map((b) => (
                <Th key={b.id} align="right">
                  {b.name}
                </Th>
              ))}
              <Th align="right">Total</Th>
            </>
          }
          foot={
            <tr className="font-semibold">
              <Cell>All years</Cell>
              {borrowers.map((b) => (
                <Num key={b.id} accent="interest">
                  {formatINR(
                    years.reduce(
                      (n, y) =>
                        n + (y.perBorrower.find((p) => p.borrowerId === b.id)?.interestPaid ?? 0),
                      0,
                    ),
                  )}
                </Num>
              ))}
              <Num accent="interest">
                {formatINR(years.reduce((n, y) => n + y.interestPaid, 0))}
              </Num>
            </tr>
          }
        >
          {years.map((y) => (
            <tr key={y.label} className="[&>td]:px-3 [&>td]:py-2.5">
              <Cell>{y.label}</Cell>
              {borrowers.map((b) => (
                <Num key={b.id}>
                  {formatINR(
                    y.perBorrower.find((p) => p.borrowerId === b.id)?.interestPaid ?? 0,
                  )}
                </Num>
              ))}
              <Num accent="interest">{formatINR(y.interestPaid)}</Num>
            </tr>
          ))}
        </DataTable>
        <div className="mt-3">
          <Banner kind="info">
            These figures are computed from the schedule in this app, not issued by the lender. File
            the bank&rsquo;s own interest certificate — ask for it under Section 80E — and use this
            table to check it or to split the year between people. 80E covers interest only, never
            principal, and applies to a loan taken for higher education.
          </Banner>
        </div>
      </Section>

      <Section boxed title="Per-person statements" hint={`As of ${formatDate(asOf)} — principal & interest recovered, EMIs left, current APR`}>
        <div className="space-y-2">
          {result.borrowers.map(({ borrower: b, schedule, allocatedPrincipal }) => {
            const startDate = b.startDate ?? loan.startDate
            const snap = snapshotFor(schedule, startDate)
            return (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-surface0 p-3">
                <div className="text-sm">
                  <p className="font-medium text-text">{b.name}</p>
                  <p className="text-subtext0 tnum">
                    Share {formatINR(allocatedPrincipal)} · Outstanding {formatINR(snap.outstanding)} · {snap.emisLeft} EMIs left · APR {snap.apr.toFixed(2)}%
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    onClick={() => {
                      exportStatementPDF({
                        borrowerName: b.name,
                        principal: allocatedPrincipal,
                        schedule,
                        interestPaidToDate: snap.interestPaid,
                        principalPaidToDate: snap.principalPaid,
                        outstanding: snap.outstanding,
                        emisLeft: snap.emisLeft,
                        currentApr: snap.apr,
                        asOf,
                      })
                      toast(`Statement PDF for ${b.name} downloaded`)
                    }}
                  >
                    Statement PDF
                  </Button>
                  <Button onClick={() => { exportICS({ borrowerName: b.name, rows: schedule.rows, fromDate: asOf }); toast(`Calendar reminders for ${b.name} downloaded`) }}>
                    .ics reminders
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      </Section>

      <Section boxed title="Data backup" hint="Everything is stored locally in your browser">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            onClick={() => {
              exportJSON(snapshotData(), 'loan-division-backup')
              toast('Backup exported')
            }}
          >
            Export JSON
          </Button>
          <Button onClick={() => fileInput.current?.click()}>Import JSON</Button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])}
          />
          <Button
            variant="danger"
            onClick={() => {
              if (confirm('Reset all data to the seed example?')) {
                resetToSeed()
                toast('Reset to sample data', 'info')
              }
            }}
          >
            Reset to sample
          </Button>
        </div>
        <div className="mt-3">
          <Banner kind="info">
            A browser-only app can't push notifications when closed — the .ics export adds your EMI
            due dates to Google / Apple / Outlook calendars instead.
          </Banner>
        </div>
      </Section>

      <Section
        boxed
        title="Server storage (optional backend)"
        hint="Persist this dataset on the backend so it survives across browsers/devices"
        actions={backendOk ? <Tag color="green">backend online</Tag> : <Tag color="overlay0">backend offline</Tag>}
      >
        {backendOk ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={syncing} onClick={saveToServer}>
              Save to server
            </Button>
            <Button disabled={syncing} onClick={loadFromServer}>
              Load from server
            </Button>
          </div>
        ) : (
          <Banner kind="info">
            Start the backend (<span className="font-mono">docker compose up -d</span>) to enable
            server-side storage and Claude-powered PDF import. The app works fully without it.
          </Banner>
        )}
      </Section>
    </div>
  )
}
