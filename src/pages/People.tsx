import { useState } from 'react'
import { useLoanStore } from '../store/useLoanStore'
import { useUiStore } from '../store/useUiStore'
import { useLoanResult } from '../lib/useLoanResult'
import { Button, Input, Field, Banner, Tag, EmptyState } from '../components/ui'
import { PageHeader, Section } from '../components/layout'
import { formatINR, balanceAllocations } from '../engine'
import { formatPct } from '../lib/format'

export function People() {
  const {
    loan,
    borrowers,
    addBorrower,
    updateBorrower,
    removeBorrower,
    restoreBorrower,
    setAllocationMode,
    balanceUnlocked,
    toggleBorrowerLock,
  } = useLoanStore()
  const toast = useUiStore((s) => s.toast)
  const result = useLoanResult()
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  // Asked before the click so the button can say what it will do, and refuse
  // out loud instead of doing nothing.
  const balance = balanceAllocations(
    borrowers,
    loan.principal,
    loan.allocationMode,
    loan.roundTo,
  )
  const lockedCount = borrowers.filter((b) => b.locked).length

  const applyBalance = () => {
    const before = borrowers.map((b) => ({ ...b }))
    balanceUnlocked()
    toast(
      `Spread ${formatINR(balance.residue)} across ${balance.unlockedCount} unlocked ${
        balance.unlockedCount === 1 ? 'person' : 'people'
      }`,
      'success',
      {
        label: 'Undo',
        run: () => before.forEach((b) => updateBorrower(b.id, { allocation: b.allocation })),
      },
    )
  }

  const deletePerson = (id: string) => {
    const index = borrowers.findIndex((b) => b.id === id)
    const person = borrowers[index]
    removeBorrower(id)
    setConfirmDelete(null)
    if (person) {
      toast(`Removed ${person.name}`, 'info', {
        label: 'Undo',
        run: () => restoreBorrower(person, index),
      })
    }
  }

  const allocUnit =
    loan.allocationMode === 'amount' ? '₹' : loan.allocationMode === 'percent' ? '%' : 'shares'

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="The people"
        title="People"
        answers={`Who shares this loan and how the ${formatINR(loan.principal)} principal is split between them. Changes recompute everything live.`}
        actions={
          <Button variant="primary" onClick={() => addBorrower()}>
            Add person
          </Button>
        }
      />

      <Section
        boxed
        title="Allocation method"
        hint="How the master principal is split across people"
        actions={
          <div className="flex gap-1">
            {(['amount', 'percent', 'shares'] as const).map((m) => (
              <Button
                key={m}
                variant={loan.allocationMode === m ? 'primary' : 'outline'}
                onClick={() => setAllocationMode(m)}
              >
                {m}
              </Button>
            ))}
          </div>
        }
      >
        {!result.allocation.ok ? (
          <Banner kind={result.allocation.gap > 0 ? 'warning' : 'error'}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                {result.allocation.gap > 0
                  ? `Under-allocated by ${formatINR(result.allocation.gap)} — the people don't cover the full principal.`
                  : `Over-allocated by ${formatINR(Math.abs(result.allocation.gap))} — the shares exceed the principal.`}
                {balance.reason === 'all-locked' &&
                  ' Every row is locked, so there is nothing left to adjust — unlock one.'}
                {balance.reason === 'locked-exceeds-total' &&
                  ' The locked rows alone are over budget — retype or unlock one of them.'}
              </span>
              {balance.ok && (
                <Button variant="outline" onClick={applyBalance}>
                  Balance {formatINR(balance.residue)} across {balance.unlockedCount} unlocked
                </Button>
              )}
            </div>
          </Banner>
        ) : (
          <Banner kind="success">
            Allocations reconcile exactly to {formatINR(loan.principal)}.
            {lockedCount > 0 && ` ${lockedCount} locked and held exactly as entered.`}
          </Banner>
        )}
        <p className="mt-3 text-xs text-overlay0">
          Type a share and it locks itself — that figure is then treated as a fact and never moves.
          Everything you leave unlocked absorbs the difference, keeping the split tied to{' '}
          {loan.allocationMode === 'percent' ? '100%' : formatINR(loan.principal)}.
        </p>
      </Section>

      {borrowers.length === 0 ? (
        <EmptyState title="No people yet" hint="Add a person to start dividing the loan." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {result.borrowers.map(({ borrower: b, allocatedPrincipal, schedule }) => {
            const pctComplete =
              schedule.principal > 0
                ? ((schedule.principal - (schedule.rows.at(-1)?.closingBalance ?? 0)) /
                    schedule.principal) *
                  100
                : 0
            return (
              <Section boxed key={b.id} className="!p-0">
                <div className="flex items-start justify-between gap-3 border-b border-surface0 p-4">
                  <div className="flex-1 space-y-2">
                    <Input
                      value={b.name}
                      onChange={(e) => updateBorrower(b.id, { name: e.target.value })}
                      className="!font-semibold"
                      aria-label="Name"
                    />
                    <Input
                      value={b.contact ?? ''}
                      placeholder="Contact (optional)"
                      onChange={(e) => updateBorrower(b.id, { contact: e.target.value })}
                      aria-label="Contact"
                    />
                  </div>
                  {confirmDelete === b.id ? (
                    <div className="flex flex-col gap-1">
                      <Button variant="danger" onClick={() => deletePerson(b.id)}>
                        Remove {b.name}
                      </Button>
                      <Button variant="ghost" onClick={() => setConfirmDelete(null)}>Cancel</Button>
                    </div>
                  ) : (
                    <Button variant="danger" onClick={() => setConfirmDelete(b.id)}>Remove</Button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 p-4">
                  <Field
                    label={`Allocation (${allocUnit})`}
                    hint={b.locked ? 'Locked — held exactly as entered' : 'Absorbs the difference'}
                    error={b.allocation < 0 ? 'Cannot be negative' : undefined}
                  >
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        value={b.allocation}
                        min={0}
                        inputMode="decimal"
                        // Typing a figure means you meant it, so it locks itself.
                        // Nothing else may overwrite it until you unlock.
                        onChange={(e) =>
                          updateBorrower(b.id, { allocation: Number(e.target.value), locked: true })
                        }
                      />
                      <Button
                        variant={b.locked ? 'primary' : 'ghost'}
                        onClick={() => toggleBorrowerLock(b.id)}
                        aria-label={b.locked ? `Unlock ${b.name}'s share` : `Lock ${b.name}'s share`}
                        aria-pressed={!!b.locked}
                        title={
                          b.locked
                            ? 'Locked: rebalancing will not touch this'
                            : 'Unlocked: this absorbs the difference'
                        }
                      >
                        {b.locked ? '🔒' : '🔓'}
                      </Button>
                    </div>
                  </Field>
                  <Field label="Tenure override (months)" hint="blank = master tenure">
                    <Input
                      type="number"
                      value={b.tenureMonthsOverride ?? ''}
                      placeholder={String(loan.tenureMonths)}
                      onChange={(e) =>
                        updateBorrower(b.id, {
                          tenureMonthsOverride: e.target.value ? Number(e.target.value) : undefined,
                        })
                      }
                    />
                  </Field>
                  <Field label="Disbursement date" hint="blank = master start" className="col-span-2">
                    <Input
                      type="date"
                      value={b.startDate ?? ''}
                      onChange={(e) =>
                        updateBorrower(b.id, { startDate: e.target.value || undefined })
                      }
                    />
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-surface0 p-4 text-sm tnum">
                  <Stat label="Allocated principal" value={formatINR(allocatedPrincipal)} />
                  <Stat label="First EMI" value={formatINR(schedule.firstEmi)} />
                  <Stat label="Total interest" value={formatINR(schedule.totalInterest)} accent="interest" />
                  <Stat label="Total payable" value={formatINR(schedule.totalPaid)} />
                  <Stat label="Installments" value={String(schedule.actualTenureMonths)} />
                  <Stat label="Progress" value={formatPct(pctComplete, 1)} />
                </div>
                {schedule.warnings.length > 0 && (
                  <div className="border-t border-surface0 p-3">
                    {schedule.warnings.map((w, i) => (
                      <Tag key={i} color="yellow">{w}</Tag>
                    ))}
                  </div>
                )}
              </Section>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: 'interest' }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-subtext0">{label}</span>
      <span className={`t-figure-inline ${accent === 'interest' ? 'text-interest' : 'text-text'}`}>
        {value}
      </span>
    </div>
  )
}
