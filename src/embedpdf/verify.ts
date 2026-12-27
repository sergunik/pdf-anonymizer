import type { DocumentHandle } from '@embedpdf/engine/portable'
import { requireSupported } from '../errors.js'
import { contains, geometry, pageControls, type Control } from './text.js'
import type { PageCheck } from './write.js'

// After redaction PDFium can read columns in a different order without moving any glyphs.
function byPosition({ rect: a }: Control, { rect: b }: Control) {
  return a.y - b.y || a.x - b.x || a.width - b.width || a.height - b.height
}

function verifyControls(expected: Control[], actual: Control[]) {
  requireSupported(actual.length === expected.length)
  expected.sort(byPosition)
  actual.sort(byPosition)
  for (const [i, { value, rect }] of actual.entries()) {
    const before = expected[i]!
    requireSupported(value === before.value && contains(rect, before.rect) && contains(before.rect, rect))
  }
}

export async function verifyPages(doc: DocumentHandle, checks: PageCheck[]) {
  const { pages } = await doc.pages.list()
  requireSupported(pages.length === checks.length)
  for (const [index, layout] of pages.entries()) {
    const check = checks[index]!
    requireSupported(layout.index === index && geometry(layout) === check.geometry)
    const page = doc.page(layout.ref)
    const snapshot = await page.text.get()
    const text = await page.text.layout()

    verifyControls(check.controls, pageControls(snapshot, text, layout.size, check.regions))
  }
}
