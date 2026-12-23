import type { DocumentHandle } from '@embedpdf/engine/portable'
import { requireSupported } from '../errors.js'
import type { Replacement } from '../pdf.js'
import { contains, geometry, overlaps, pageGlyphs, tolerance } from './text.js'
import type { Control, PageCheck } from './write.js'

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

export async function verifyPages(doc: DocumentHandle, checks: PageCheck[], plan: readonly Replacement[]) {
  const { pages } = await doc.pages.list()
  requireSupported(pages.length === checks.length)
  let verified = 0
  for (const [index, layout] of pages.entries()) {
    const check = checks[index]!
    requireSupported(layout.index === index && geometry(layout) === check.geometry)
    const page = doc.page(layout.ref)
    const snapshot = await page.text.get()
    const text = await page.text.layout()

    // Overlays can appear in any order in the text stream. Locate them by region.
    const regions = check.regions.map(region => ({ ...region, start: -1, count: 0 }))
    const controls: Control[] = []
    for (const glyph of pageGlyphs(snapshot, text, layout.size)) {
      if (!glyph.value.trim()) continue
      const region = regions.find(region => overlaps(region.rect, glyph.rect))
      if (!region) {
        controls.push(glyph)
        continue
      }
      requireSupported(region.overlay !== undefined && glyph.fontSize === region.overlay.fontSize)
      requireSupported(contains(region.rect, glyph.rect))
      if (!region.count) region.start = glyph.index
      requireSupported(glyph.index === region.start + region.count)
      region.count++
    }
    verifyControls(check.controls, controls)

    for (const { overlay, start, count } of regions) {
      if (!overlay) continue
      const { replacement, width } = overlay
      requireSupported(replacement === plan[verified] && replacement.page === index + 1)
      requireSupported(count === replacement.placeholder.length)
      requireSupported(await page.text.slice({ start, count }) === replacement.placeholder)
      const segments = text.segments({ start, count })
      requireSupported(segments.length === 1 && Math.abs(segments[0]!.rect.width - width) <= tolerance)
      verified++
    }
  }
  requireSupported(verified === plan.length)
}
