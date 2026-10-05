/**
 * The hash is the address of a page, so the parse has to be exact: a bad hash
 * must land on the Dashboard rather than on no page at all, and Compare's
 * `#compare?amount=…` must still read as Compare.
 *
 * The store reads the hash once at module evaluation, so each case re-imports
 * the module with the hash already set.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const storeWithHash = async (hash: string) => {
  window.location.hash = hash
  vi.resetModules()
  return (await import('./useUiStore')).useUiStore
}

describe('tab from the hash', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', window.location.pathname)
  })

  it('opens the page the hash names', async () => {
    const useUiStore = await storeWithHash('#insights')
    expect(useUiStore.getState().tab).toBe('insights')
  })

  it('reads Compare through its own query string', async () => {
    const useUiStore = await storeWithHash('#compare?amount=3000000&months=120')
    expect(useUiStore.getState().tab).toBe('compare')
  })

  it.each(['', '#', '#nope', '#../etc/passwd', '#<script>'])(
    'falls back to the Dashboard for %j',
    async (hash) => {
      const useUiStore = await storeWithHash(hash)
      expect(useUiStore.getState().tab).toBe('dashboard')
    },
  )

  it('writes the page name into the hash when navigating', async () => {
    const useUiStore = await storeWithHash('')
    useUiStore.getState().setTab('settlement')
    expect(window.location.hash).toBe('#settlement')
    expect(useUiStore.getState().tab).toBe('settlement')
  })

  it('follows the hash when it changes underneath — back button, pasted link', async () => {
    const useUiStore = await storeWithHash('#dashboard')
    window.location.hash = '#ledger'
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    expect(useUiStore.getState().tab).toBe('ledger')
  })
})
