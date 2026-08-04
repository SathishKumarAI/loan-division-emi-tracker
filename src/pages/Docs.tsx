/**
 * The math, read inside the app.
 *
 * `docs/math/` is the written form of the engine — the formula, why that formula
 * and not another, a worked example, and the invariant it must satisfy. It was
 * only readable on disk, which meant the one screen where a surprising figure
 * appears was the one place the explanation was missing.
 *
 * The markdown is imported at build time (`?raw`) and rendered with `marked`, so
 * there is one copy of each doc and it is the copy the repo tests
 * (`src/engine/docs.test.ts` asserts every worked number in them).
 *
 * On the HTML: the source is our own markdown, bundled at build time — no user
 * input, no network fetch, nothing to sanitize between the file and the page.
 * That is the whole reason this reads from `?raw` imports rather than loading
 * files at runtime.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { marked } from 'marked'
import { PageHeader } from '../components/layout'
import { MATH_DOCS, slug } from '../lib/mathDocs'

export function Docs() {
  const [file, setFile] = useState(MATH_DOCS[0].file)
  const bodyRef = useRef<HTMLDivElement>(null)
  const doc = MATH_DOCS.find((d) => d.file === file) ?? MATH_DOCS[0]

  const html = useMemo(() => marked.parse(doc.markdown, { async: false }) as string, [doc])

  // marked no longer emits heading ids, and the docs link between their own
  // sections. Add them back from the rendered text.
  useEffect(() => {
    bodyRef.current?.querySelectorAll('h2, h3, h4').forEach((h) => {
      h.id = slug(h.textContent ?? '')
    })
    bodyRef.current?.parentElement?.scrollTo?.({ top: 0 })
  }, [html])

  /**
   * Links between the docs switch the pane rather than leaving the app, and a
   * `#section` link scrolls. Anything else (an external URL) behaves normally.
   */
  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const anchor = (e.target as HTMLElement).closest('a')
    const href = anchor?.getAttribute('href')
    if (!href) return

    if (href.startsWith('#')) {
      e.preventDefault()
      bodyRef.current?.querySelector(href)?.scrollIntoView({ block: 'start' })
      return
    }

    const target = href.split('/').pop() ?? ''
    const [name, hash] = target.split('#')
    const found = MATH_DOCS.find((d) => d.file === name)
    if (!found) return // leave external links alone

    e.preventDefault()
    setFile(found.file)
    if (hash) {
      // The new doc has to render before its headings exist.
      requestAnimationFrame(() =>
        bodyRef.current?.querySelector(`#${CSS.escape(hash)}`)?.scrollIntoView({ block: 'start' }),
      )
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Setup & data"
        title="The math"
        answers="Every calculation this app performs, written out: the formula, why that one, a worked example, and the invariant it has to satisfy."
      />

      <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <nav aria-label="Documents" className="lg:sticky lg:top-20 lg:self-start">
          <ul className="space-y-1">
            {MATH_DOCS.map((d) => (
              <li key={d.file}>
                <button
                  onClick={() => setFile(d.file)}
                  aria-current={d.file === file ? 'page' : undefined}
                  className={`w-full rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    d.file === file
                      ? 'bg-primary/10 font-medium text-primary'
                      : 'text-subtext0 hover:bg-surface0/40 hover:text-text'
                  }`}
                >
                  <span className="block">{d.label}</span>
                  <span className="mt-0.5 block text-xs text-overlay0">{d.blurb}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <article className="min-w-0 rounded-xl border border-surface0 bg-card p-5 sm:p-7">
          <div
            ref={bodyRef}
            className="doc-prose"
            onClick={onClick}
            dangerouslySetInnerHTML={{ __html: html }}
          />
          <p className="mt-8 border-t border-surface0 pt-4 text-xs text-overlay0">
            Source: <code className="font-mono">docs/math/{doc.file}</code> — every worked number in
            these docs is asserted in <code className="font-mono">src/engine/docs.test.ts</code>.
          </p>
        </article>
      </div>
    </div>
  )
}
