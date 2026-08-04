/**
 * Browser-only bank-PDF ingestion (pdf.js layer).
 *
 * Extracts text with x/y coordinates and reconstructs lines by grouping items
 * on the same row; the pure parsers that turn lines into (date, rate) rows live
 * in `pdfParseCore.ts` (unit-tested without a DOM). Table extraction is
 * imperfect, so callers always show parsed rows for review before they drive
 * any calculation, with the raw text as a manual-entry fallback.
 */
import * as pdfjs from 'pdfjs-dist'
// Vite resolves this to a URL string for the worker bundle.
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { rowsFromLines } from './pdfParseCore'
import type { ParsedRateRow } from './pdfParseCore'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export { parseDate, parseRate } from './pdfParseCore'
export type { ParsedRateRow } from './pdfParseCore'

export interface PdfParseResult {
  rows: ParsedRateRow[]
  rawText: string
  pageCount: number
}

/**
 * Extract text from a PDF File and reconstruct lines by their on-screen row.
 *
 * Coordinates are mapped through the page viewport before grouping, so pages
 * with an intrinsic rotation (many bank exports are landscape tables rendered
 * `/Rotate 90`) come out in reading order rather than transposed. In viewport
 * space y increases downward, so rows sort ascending; a tolerance groups items
 * whose baselines differ by a hair.
 */
export async function extractPdfLines(
  file: File,
): Promise<{ lines: string[]; rawText: string; pageCount: number }> {
  const buf = await file.arrayBuffer()
  const doc = await pdfjs.getDocument({ data: buf }).promise
  const lines: string[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    // A scale-1 viewport carries the page's own rotation.
    const viewport = page.getViewport({ scale: 1 })
    const content = await page.getTextContent()

    // Project each item into viewport (rendered) space.
    const items: { x: number; y: number; s: string }[] = []
    for (const item of content.items as { str: string; transform: number[] }[]) {
      if (!item.str.trim()) continue
      const t = pdfjs.Util.transform(viewport.transform, item.transform)
      items.push({ x: t[4], y: t[5], s: item.str })
    }

    // Cluster into rows by y, tolerating small baseline differences, then read
    // each row left-to-right.
    items.sort((a, b) => a.y - b.y || a.x - b.x)
    const ROW_TOL = 3
    let rowY = Number.NEGATIVE_INFINITY
    let row: { x: number; s: string }[] = []
    const flush = () => {
      if (!row.length) return
      row.sort((a, b) => a.x - b.x)
      lines.push(row.map((r) => r.s).join(' ').replace(/\s+/g, ' ').trim())
      row = []
    }
    for (const it of items) {
      if (it.y - rowY > ROW_TOL) {
        flush()
        rowY = it.y
      }
      row.push({ x: it.x, s: it.s })
    }
    flush()
  }
  return { lines, rawText: lines.join('\n'), pageCount: doc.numPages }
}

/** Full parse: lines → candidate (date, rate) rows, de-duplicated by date. */
export async function parseBankPdf(file: File): Promise<PdfParseResult> {
  const { lines, rawText, pageCount } = await extractPdfLines(file)
  return { rows: rowsFromLines(lines), rawText, pageCount }
}
