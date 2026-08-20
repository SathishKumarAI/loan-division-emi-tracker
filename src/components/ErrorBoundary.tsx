/**
 * Last line of defence around the page area.
 *
 * A thrown render — a bad chunk after a deploy, a dataset the engine cannot
 * make sense of — used to blank the whole app, and a blank app with data only
 * in localStorage looks exactly like lost data. This keeps the shell up and,
 * more importantly, offers the raw export before anything is cleared.
 */
import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'

interface Props {
  children: ReactNode
  /** Changing this value clears the error — pass the current tab. */
  resetKey: unknown
}
interface State {
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[loan-tracker] render failed', error, info.componentStack)
  }

  /** Dump localStorage verbatim: the store may be the thing that is broken. */
  private rescue = () => {
    const dump: Record<string, unknown> = {}
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k) continue
      try {
        dump[k] = JSON.parse(localStorage.getItem(k) ?? 'null')
      } catch {
        dump[k] = localStorage.getItem(k)
      }
    }
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = 'loan-rescue.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="rounded-xl border border-red/40 bg-red/5 p-6">
        <h1 className="t-h2 text-text">This page could not be drawn</h1>
        <p className="mt-2 max-w-2xl text-sm text-subtext0">
          Your data is untouched — it is still in this browser. Rescue a copy before doing anything
          else, then reload. If it happens again on the same page, the file is worth keeping: it
          shows what the app choked on.
        </p>
        <pre className="mt-4 overflow-x-auto rounded-lg bg-surface0 p-3 font-mono text-xs text-subtext0">
          {error.message}
        </pre>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            onClick={this.rescue}
            className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-oncolor"
          >
            Rescue my data
          </button>
          <button
            onClick={() => location.reload()}
            className="rounded-lg border border-surface1 bg-card px-3 py-1.5 text-sm font-medium text-text"
          >
            Reload
          </button>
        </div>
      </div>
    )
  }
}
