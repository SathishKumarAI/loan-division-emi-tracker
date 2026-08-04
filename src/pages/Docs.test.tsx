/**
 * The Docs page renders `docs/math/` and lets the docs link to each other. Both
 * of those break silently: a renamed file leaves a link that navigates out of
 * the app, and a markdown feature the renderer drops just looks like missing
 * prose. These are the two checks that fail loudly instead.
 */
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Docs } from './Docs'
import { MATH_DOCS } from '../lib/mathDocs'

describe('Docs page', () => {
  it('lists every doc and opens the index first', () => {
    render(<Docs />)
    MATH_DOCS.forEach((d) => expect(screen.getByText(d.label)).toBeInTheDocument())
    expect(screen.getByText('The math')).toBeInTheDocument()
    expect(screen.getByText(/docs\/math\/README\.md/)).toBeInTheDocument()
  })

  it('switches the rendered doc when another is picked', () => {
    render(<Docs />)
    fireEvent.click(screen.getByText('2 · EMI and the schedule'))
    expect(screen.getByText(/docs\/math\/02-emi-and-schedule\.md/)).toBeInTheDocument()
    // A figure that only appears in that doc, so this proves the body changed.
    expect(screen.getAllByText(/₹8,884\.88/).length).toBeGreaterThan(0)
  })

  it('every cross-link between the docs resolves to a doc the page can open', () => {
    const known = new Set(MATH_DOCS.map((d) => d.file))
    const dangling: string[] = []

    for (const doc of MATH_DOCS) {
      // Markdown links whose target is a .md file — i.e. one doc pointing at another.
      for (const [, target] of doc.markdown.matchAll(/\]\(([^)]+\.md[^)]*)\)/g)) {
        const file = (target.split('/').pop() ?? '').split('#')[0]
        if (!known.has(file)) dangling.push(`${doc.file} → ${target}`)
      }
    }

    expect(dangling).toEqual([])
  })

  it('renders the markdown as real HTML, not escaped source', () => {
    const { container } = render(<Docs />)
    const prose = container.querySelector('.doc-prose')!
    expect(prose.querySelector('h1')).toBeTruthy()
    expect(prose.querySelector('table')).toBeTruthy()
    expect(prose.textContent).not.toContain('|---')
  })
})
