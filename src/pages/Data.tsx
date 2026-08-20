/**
 * "Your data" — where the copy of the loan that survives this browser is made.
 * Pure composition: the two panels own their own behaviour.
 */
import { PageHeader } from '../components/layout'
import { groupOf } from '../lib/nav'
import { BackupPanel } from '../components/BackupPanel'
import { BackendPanel } from '../components/BackendPanel'

export function Data() {
  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow={groupOf('data')}
        title="Your data"
        answers="Where your loan is stored, how to get a copy out, and how to put one back."
      />
      <BackupPanel />
      <BackendPanel />
    </div>
  )
}
