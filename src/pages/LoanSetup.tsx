import { useLoanStore } from '../store/useLoanStore'
import { Button, Input, Select, Field, Banner } from '../components/ui'
import { PageHeader, Section } from '../components/layout'
import { formatINR, balanceAllocations, controlTotal } from '../engine'
import { formatDate } from '../lib/format'

export function LoanSetup() {
  const {
    loan,
    borrowers,
    balanceUnlocked,
    setLoanField,
    setInterestType,
    setDayCount,
    setResetStrategy,
    addRateChange,
    updateRateChange,
    removeRateChange,
    addPhase,
    updatePhase,
    removePhase,
  } = useLoanStore()
  const phases = loan.phases ?? []

  // Changing the principal here silently strands the split set up on People.
  // Say so at the point of breakage, and offer the same repair.
  const target = controlTotal(loan.principal, loan.allocationMode)
  const allocated = borrowers.reduce((a, b) => a + b.allocation, 0)
  const gap = target === null ? 0 : Math.round((target - allocated) * 100) / 100
  const balance = balanceAllocations(borrowers, loan.principal, loan.allocationMode, loan.roundTo)

  return (
    <div className="space-y-5">
        <PageHeader
          eyebrow="Setup & data"
          title="Loan setup"
          answers="The loan's own terms — how much, from when, for how long — and the rate timeline everything else is computed from."
        />

      <Section boxed title="Master loan" hint="Principal, dates, tenure and frequency">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field
            label="Principal (₹)"
            hint={formatINR(loan.principal)}
            error={loan.principal <= 0 ? 'Principal must be greater than zero' : undefined}
          >
            <Input
              type="number"
              value={loan.principal}
              min={0}
              inputMode="decimal"
              onChange={(e) => setLoanField('principal', Number(e.target.value))}
            />
          </Field>
          <Field label="Start / disbursement date">
            <Input
              type="date"
              value={loan.startDate}
              onChange={(e) => setLoanField('startDate', e.target.value)}
            />
          </Field>
          <Field label="Original tenure (months)" hint={`${(loan.tenureMonths / 12).toFixed(1)} years`}>
            <Input
              type="number"
              value={loan.tenureMonths}
              min={1}
              onChange={(e) => setLoanField('tenureMonths', Number(e.target.value))}
            />
          </Field>
          <Field
            label="Posting rounding"
            hint="rupee = match a bank statement"
          >
            <Select
              value={loan.roundTo ?? 'paise'}
              onChange={(e) => setLoanField('roundTo', e.target.value as 'paise' | 'rupee')}
            >
              <option value="paise">Paise (2 dp)</option>
              <option value="rupee">Whole rupees</option>
            </Select>
          </Field>
          <Field
            label="Broken-period interest (₹)"
            hint="stub between disbursement and the first due date"
          >
            <Input
              type="number"
              value={loan.brokenPeriodInterest ?? ''}
              min={0}
              inputMode="decimal"
              placeholder="0"
              onChange={(e) =>
                setLoanField(
                  'brokenPeriodInterest',
                  e.target.value ? Number(e.target.value) : undefined,
                )
              }
            />
          </Field>
        </div>
        {gap !== 0 && (
          <div className="mt-4">
            <Banner kind="warning">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>
                  The {borrowers.length} people no longer add up to this —{' '}
                  {gap > 0 ? 'short by' : 'over by'} {formatINR(Math.abs(gap))}. Their schedules are
                  computed from the split, so they are wrong until it ties.
                </span>
                {balance.ok && (
                  <Button variant="outline" onClick={balanceUnlocked}>
                    Balance {formatINR(balance.residue)} across {balance.unlockedCount} unlocked
                  </Button>
                )}
              </div>
            </Banner>
          </div>
        )}
      </Section>

      <Section boxed title="Conventions" hint="How interest is computed and what happens on a rate reset">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Interest type">
            <Select value={loan.interestType} onChange={(e) => setInterestType(e.target.value as 'reducing' | 'flat')}>
              <option value="reducing">Reducing balance</option>
              <option value="flat">Flat</option>
            </Select>
          </Field>
          <Field label="Day count" hint="daily/365 = SBI-style">
            <Select value={loan.dayCount} onChange={(e) => setDayCount(e.target.value as 'monthly' | 'daily365')} disabled={loan.interestType === 'flat'}>
              <option value="monthly">Monthly reducing</option>
              <option value="daily365">Daily / 365</option>
            </Select>
          </Field>
          <Field label="Rate-reset strategy" hint="default behaviour on a rate change">
            <Select value={loan.resetStrategy} onChange={(e) => setResetStrategy(e.target.value as 'TENURE' | 'EMI' | 'COMBINATION')}>
              <option value="TENURE">Extend tenure (keep EMI)</option>
              <option value="EMI">Raise EMI (keep tenure)</option>
              <option value="COMBINATION">Combination (cap then raise)</option>
            </Select>
          </Field>
          <Field label="Max tenure cap (months)" hint="used by combination">
            <Input
              type="number"
              value={loan.maxTenureMonths}
              min={loan.tenureMonths}
              onChange={(e) => setLoanField('maxTenureMonths', Number(e.target.value))}
            />
          </Field>
        </div>
        {loan.interestType === 'flat' && (
          <div className="mt-4">
            <Banner kind="info">
              Flat interest charges interest on the original principal for the whole term and ignores
              later rate changes (only the start rate is used).
            </Banner>
          </div>
        )}
      </Section>

      <Section
        boxed
        title="Repayment phases"
        hint="A moratorium where only a token amount is paid, then full EMI. Leave empty for one EMI regime throughout."
        actions={
          <div className="flex gap-1">
            <Button variant="outline" onClick={() => addPhase({ kind: 'grace' })}>
              + Grace
            </Button>
            <Button variant="primary" onClick={() => addPhase({ kind: 'emi' })}>
              + EMI
            </Button>
          </div>
        }
      >
        <div className="space-y-2">
          <div className="grid grid-cols-12 gap-2 px-1 text-xs uppercase tracking-wide text-subtext0">
            <span className="col-span-2">Kind</span>
            <span className="col-span-3">Starts</span>
            <span className="col-span-2">Fixed payment ₹</span>
            <span className="col-span-2">Capitalize</span>
            <span className="col-span-2">Note</span>
            <span className="col-span-1" />
          </div>
          {phases.map((p) => (
            <div key={p.id} className="grid grid-cols-12 items-center gap-2">
              <Select
                className="col-span-2"
                aria-label="Phase kind"
                value={p.kind}
                onChange={(e) =>
                  updatePhase(p.id, { kind: e.target.value as 'grace' | 'emi' })
                }
              >
                <option value="grace">Grace</option>
                <option value="emi">EMI</option>
              </Select>
              <Input
                className="col-span-3"
                type="date"
                aria-label="Phase start date"
                value={p.startDate}
                onChange={(e) => updatePhase(p.id, { startDate: e.target.value })}
              />
              <Input
                className="col-span-2"
                type="number"
                inputMode="decimal"
                aria-label="Fixed payment"
                placeholder={p.kind === 'emi' ? 'solve' : '0'}
                value={p.fixedPayment ?? ''}
                onChange={(e) =>
                  updatePhase(p.id, {
                    fixedPayment: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
              <label className="col-span-2 flex items-center gap-2 text-sm text-subtext0">
                <input
                  type="checkbox"
                  aria-label="Capitalize shortfall"
                  checked={p.capitalizeShortfall}
                  disabled={p.kind === 'emi'}
                  onChange={(e) => updatePhase(p.id, { capitalizeShortfall: e.target.checked })}
                />
                shortfall
              </label>
              <Input
                className="col-span-2"
                aria-label="Phase note"
                value={p.note ?? ''}
                placeholder="e.g. moratorium"
                onChange={(e) => updatePhase(p.id, { note: e.target.value })}
              />
              <div className="col-span-1 flex justify-end">
                <Button variant="danger" onClick={() => removePhase(p.id)} aria-label="Remove phase">
                  ✕
                </Button>
              </div>
            </div>
          ))}
          {phases.length === 0 && (
            <p className="py-4 text-center text-sm text-subtext0">
              No phases — the loan runs on a single EMI regime for the whole tenure.
            </p>
          )}
        </div>
        {phases.some((p) => p.kind === 'grace' && p.capitalizeShortfall) && (
          <div className="mt-4">
            <Banner kind="warning">
              A grace phase that capitalizes its shortfall is deliberate negative amortization — the
              balance grows while you pay. It is allowed only inside a phase; the plain schedule
              still refuses it.
            </Banner>
          </div>
        )}
      </Section>

      <Section
        boxed
        title="Variable-rate timeline"
        hint="Each (effective date, annual rate) drives recomputation from that point"
        actions={<Button variant="primary" onClick={() => addRateChange()}>+ Add rate change</Button>}
      >
        <div className="space-y-2">
          <div className="grid grid-cols-12 gap-2 px-1 text-xs uppercase tracking-wide text-subtext0">
            <span className="col-span-3">Effective date</span>
            <span className="col-span-2">Rate %</span>
            <span className="col-span-6">Note</span>
            <span className="col-span-1" />
          </div>
          {loan.rateTimeline.map((rc) => (
            <div key={rc.id} className="grid grid-cols-12 items-center gap-2">
              <Input
                className="col-span-3"
                type="date"
                aria-label="Effective date"
                value={rc.effectiveDate}
                onChange={(e) => updateRateChange(rc.id, { effectiveDate: e.target.value })}
              />
              <Input
                className="col-span-2"
                type="number"
                step="0.05"
                inputMode="decimal"
                aria-label="Annual rate percent"
                value={rc.annualRatePct}
                onChange={(e) => updateRateChange(rc.id, { annualRatePct: Number(e.target.value) })}
              />
              <Input
                className="col-span-6"
                aria-label="Rate change note"
                value={rc.note ?? ''}
                placeholder="e.g. Repo hike +25bps"
                onChange={(e) => updateRateChange(rc.id, { note: e.target.value })}
              />
              <div className="col-span-1 flex justify-end">
                <Button variant="danger" onClick={() => removeRateChange(rc.id)} aria-label="Remove">✕</Button>
              </div>
            </div>
          ))}
          {loan.rateTimeline.length === 0 && (
            <p className="py-4 text-center text-sm text-subtext0">
              No rate changes — add at least one to set the starting rate.
            </p>
          )}
        </div>
        {loan.rateTimeline.length > 0 && (
          <p className="mt-3 text-xs text-overlay0">
            Starting rate {loan.rateTimeline[0].annualRatePct}% from {formatDate(loan.rateTimeline[0].effectiveDate)}.
            Prefer to import? Use the “Import PDF” tab to parse a bank statement into this timeline.
          </p>
        )}
      </Section>
    </div>
  )
}
