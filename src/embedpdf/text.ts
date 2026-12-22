import { boundaryTextOffset, charMapViolation } from '@embedpdf/engine-core'
import type { PageLayout, PageTextSnapshot, TextLayout } from '@embedpdf/engine/portable'
import { requireSupported } from '../errors.js'

function mapGlyphs(snapshot: PageTextSnapshot, layout: TextLayout, size: PageLayout['size']) {
  const { text, charCount, charMap } = snapshot
  requireSupported(layout.charCount === charCount)
  requireSupported(!charMapViolation(charCount, text.length, charMap))
  const glyphs = new Int32Array(text.length).fill(-1)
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
        glyphs[start] = index
      }
      index++
    }
  }
  requireSupported(index === charCount)
  return glyphs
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
  const glyphs = mapGlyphs(snapshot, layout, size)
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
