import { boundaryTextOffset, charMapViolation } from '@embedpdf/engine-core'
import type { PageLayout, PageTextSnapshot, TextLayout } from '@embedpdf/engine/portable'
import { requireSupported } from '../errors.js'

export interface SourcePage {
  layout: PageLayout
  snapshot: PageTextSnapshot
  characters: (start: number, end: number) => number[]
}

function* pageGlyphs(snapshot: PageTextSnapshot, layout: TextLayout, size: PageLayout['size']) {
  const { text, charCount, charMap } = snapshot
  requireSupported(layout.charCount === charCount)
  requireSupported(!charMapViolation(charCount, text.length, charMap))
  const boxes = new Set<string>()
  let index = 0
  for (const run of layout.runs) {
    requireSupported(run.start === index && !('rotation' in run))
    for (const glyph of run.glyphs) {
      const start = boundaryTextOffset(snapshot, index)
      const value = text.slice(start, boundaryTextOffset(snapshot, index + 1))
      requireSupported(!value || /^[^\p{Cs}\u0000\uFFFD]$/u.test(value))
      if (glyph.empty) {
        // PDFium inserts spaces and line breaks, including a dropped CR before LF.
        requireSupported(!value || /^\s$/u.test(value))
      } else {
        const { x, y, width, height } = glyph.loose
        requireSupported(value.length > 0 && [x, y, width, height].every(Number.isFinite))
        requireSupported(width > 0 && height > 0)
        requireSupported(x < size.width && y < size.height && x + width > 0 && y + height > 0)
        const key = [x, y, width, height].join(',')
        requireSupported(!boxes.has(key))
        boxes.add(key)
        yield { index, start, value, rect: glyph.loose, tight: glyph.tight }
      }
      index++
    }
  }
  requireSupported(index === charCount)
}

function sourceBoundaries(source: string, text: string) {
  if (source === text) return

  const graphemes = new Intl.Segmenter('und', { granularity: 'grapheme' })
  const boundaries = new Int32Array(text.length + 1)
  let offset = 0
  for (const { segment, index } of graphemes.segment(source)) {
    const normalized = segment.normalize('NFC')
    // A composition can cover several glyphs. Never guess a split after mark reordering.
    requireSupported(normalized === segment || [...normalized].length === 1)
    for (let i = 0; i < normalized.length; i++) boundaries[offset++] = index + i
  }
  requireSupported(offset === text.length)
  boundaries[offset] = source.length
  return boundaries
}

export function mapPageText(snapshot: PageTextSnapshot, layout: TextLayout, size: PageLayout['size']) {
  const source = snapshot.text
  requireSupported(/[\p{L}\p{N}]/u.test(source))
  const glyphs = new Int32Array(source.length).fill(-1)
  for (const { start, index } of pageGlyphs(snapshot, layout, size)) glyphs[start] = index
  const text = source.normalize('NFC')
  const boundaries = sourceBoundaries(source, text)

  function sourceOffset(offset: number) {
    requireSupported(Number.isInteger(offset) && offset >= 0 && offset <= text.length)
    // The second half of a surrogate pair is never a valid range boundary.
    requireSupported(!/[\uDC00-\uDFFF]/.test(text.charAt(offset)))
    return boundaries?.[offset] ?? offset
  }

  function characters(start: number, end: number): number[] {
    const from = sourceOffset(start)
    const to = sourceOffset(end)
    requireSupported(from < to)
    const indices = []
    for (let i = from; i < to; i++) {
      const glyph = glyphs[i]
      if (glyph !== undefined && glyph >= 0) indices.push(glyph)
    }
    return indices
  }

  return { text, characters }
}

export type Rect = PageLayout['boxes']['crop']

export function geometry({ size, rotation, boxes, userUnit, pdfCropBox }: PageLayout) {
  return JSON.stringify({ size, rotation, boxes, userUnit, pdfCropBox })
}

// PDFium rounds coordinates when rewriting page content.
const tolerance = 0.01

export function overlaps(a: Rect, b: Rect) {
  return a.x < b.x + b.width - tolerance && b.x < a.x + a.width - tolerance
    && a.y < b.y + b.height - tolerance && b.y < a.y + a.height - tolerance
}

export function contains(outer: Rect, inner: Rect) {
  return inner.x >= outer.x - tolerance && inner.y >= outer.y - tolerance
    && inner.x + inner.width <= outer.x + outer.width + tolerance
    && inner.y + inner.height <= outer.y + outer.height + tolerance
}

// A glyph's side bearing can extend just inside a neighboring redaction.
const sideOverlap = 0.1

export function intersectsGlyph(region: Rect, loose: Rect, tight?: Rect) {
  if (tight && overlaps(region, tight)) return true
  if (!overlaps(region, loose)) return false
  if (!tight || ![tight.x, tight.y, tight.width, tight.height].every(Number.isFinite)
    || tight.width <= 0 || tight.height <= 0 || !contains(loose, tight)) return true

  const right = region.x + region.width
  const looseRight = loose.x + loose.width
  if (looseRight > right && loose.x >= right - sideOverlap && tight.x >= right) return false
  if (loose.x < region.x && looseRight <= region.x + sideOverlap && tight.x + tight.width <= region.x) return false
  return true
}

export interface Control {
  value: string
  rect: Rect
}

export function pageControls(
  snapshot: PageTextSnapshot,
  layout: TextLayout,
  size: PageLayout['size'],
  regions: Rect[],
  selected?: Map<number, Rect[]>,
): Control[] {
  const controls = []
  for (const { index, value, rect, tight } of pageGlyphs(snapshot, layout, size)) {
    if (!value.trim()) continue
    const parts = selected?.get(index)
    if (parts) {
      requireSupported(parts.some(part => contains(part, rect)))
      continue
    }
    requireSupported(!regions.some(region => intersectsGlyph(region, rect, tight)))
    controls.push({ value, rect })
  }
  return controls
}
