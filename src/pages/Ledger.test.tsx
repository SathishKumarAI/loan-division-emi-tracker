/**
 * The timeline is a chart, and a chart that throws takes the whole page with
 * it. This mounts the real page — store, ledger, Recharts — with nothing
 * recorded and with a payment recorded, which is the switch between the empty
 * state and the chart.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { Ledger } from './Ledger'
import { useLoanStore } from '../store/useLoanStore'

describe('Ledger page', () => {
  beforeEach(() => {
    act(() => useLoanStore.getState().resetToSeed())
  })

  it('offers the timeline and says so when there is nothing to plot', () => {
    render(<Ledger />)
    expect(screen.getByText('Timeline')).toBeInTheDocument()
    expect(screen.getByText('Nothing to plot yet')).toBeInTheDocument()
  })

  it('renders the chart once a payment exists', () => {
    act(() =>
      useLoanStore.getState().addPayment({
        borrowerId: useLoanStore.getState().borrowers[0].id,
        date: '2025-03-10',
        amount: 25000,
        kind: 'regular',
        paidTo: 'bank',
      }),
    )
    const { container } = render(<Ledger />)
    expect(screen.queryByText('Nothing to plot yet')).not.toBeInTheDocument()
    expect(container.querySelector('.recharts-responsive-container')).toBeTruthy()
  })
})
