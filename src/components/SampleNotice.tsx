/**
 * Says out loud that the numbers on screen are the demo's, not yours.
 *
 * No dismiss button on purpose: the condition clears itself the moment any
 * real edit lands (see `lib/sampleData.ts`), so a dismiss would only let
 * someone hide a warning that is still true.
 */
import { useLoanStore } from '../store/useLoanStore'
import { useUiStore } from '../store/useUiStore'
import { isSampleLoan } from '../lib/sampleData'

export function SampleNotice() {
  const loan = useLoanStore((s) => s.loan)
  const borrowers = useLoanStore((s) => s.borrowers)
  const payments = useLoanStore((s) => s.payments)
  const setTab = useUiStore((s) => s.setTab)

  if (!isSampleLoan(loan, borrowers, payments)) return null

  const go = (tab: 'setup' | 'import') => () => setTab(tab)

  return (
    <div
      className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-blue/40 bg-blue/10 px-4 py-2.5 text-sm text-blue"
      role="status"
    >
      <p className="min-w-0 flex-1">
        <strong>This is the sample loan</strong> — ₹50,00,000 split between Asha, Bala and Chitra.
        Every figure below is worked from it, not from your loan.
      </p>
      <div className="flex shrink-0 flex-wrap gap-2">
        <button
          onClick={go('setup')}
          className="rounded-lg bg-blue/20 px-2.5 py-1 font-medium hover:bg-blue/30"
        >
          Enter my loan
        </button>
        <button
          onClick={go('import')}
          className="rounded-lg px-2.5 py-1 font-medium underline decoration-dotted underline-offset-4 hover:bg-blue/15"
        >
          Import a bank PDF
        </button>
      </div>
    </div>
  )
}
