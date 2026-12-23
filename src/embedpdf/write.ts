import { standardFontMetrics } from '@embedpdf/core-fonts'
import type { DocumentHandle, TextLayout } from '@embedpdf/engine/portable'
import { AnonymizeError, requireSupported } from '../errors.js'
import type { Replacement } from '../pdf.js'
import { contains, geometry, overlaps, pageGlyphs, type Rect, type SourcePage } from './text.js'

const metrics = standardFontMetrics('helvetica')

interface Region {
  rect: Rect
  overlay?: { replacement: Replacement, fontSize: number, width: number }
}

export interface Control {
  value: string
  rect: Rect
}

export interface PageCheck {
  geometry: string
  regions: Region[]
  controls: Control[]
}

function placeLabel(regions: Region[], replacement: Replacement) {
  let advance = 0
  for (const char of replacement.placeholder) {
    const width = metrics.advance(char.charCodeAt(0))
    requireSupported(width !== null)
    advance += width
  }
  for (const region of regions) {
    for (const fontSize of [10, 9, 8]) {
      const width = advance * fontSize / 1000
      const height = (metrics.ascent - metrics.descent) * fontSize / 1000
      if (width <= region.rect.width && height <= region.rect.height) {
        region.overlay = { replacement, fontSize, width }
        return
      }
    }
  }
  throw new AnonymizeError('UNSUPPORTED_PDF')
}

function preparePage(source: SourcePage, layout: TextLayout, replacements: readonly Replacement[]): PageCheck {
  const regions: Region[] = []
  const selected = new Map<number, Region[]>()
  const bounds = { x: 0, y: 0, ...source.layout.size }
  for (const replacement of replacements) {
    const indices = source.characters(replacement.start, replacement.end)
    const start = indices[0]
    const end = indices.at(-1)
    requireSupported(start !== undefined && end !== undefined)
    const segments = layout.segments({ start, count: end - start + 1 })
    const parts = segments.map(({ rect }) => ({ rect }))
    for (const part of parts) {
      requireSupported(contains(bounds, part.rect))
      requireSupported(!regions.some(other => overlaps(part.rect, other.rect)))
      regions.push(part)
    }
    placeLabel(parts, replacement)
    for (const index of indices) selected.set(index, parts)
  }

  const controls = []
  for (const { index, value, rect, tight } of pageGlyphs(source.snapshot, layout, source.layout.size)) {
    if (!value.trim()) continue
    const parts = selected.get(index)
    if (parts) {
      requireSupported(parts.some(part => contains(part.rect, rect)))
    } else {
      requireSupported(!regions.some(part => overlaps(part.rect, rect) || (tight && overlaps(part.rect, tight))))
      controls.push({ value, rect })
    }
  }
  return { geometry: geometry(source.layout), regions, controls }
}

export async function clearInfo(doc: DocumentHandle) {
  for (const fields of [doc.metadata, doc.metadata.custom]) {
    const current = await fields.get()
    const keys = Object.keys(current).filter(key => key !== 'trapped')
    if (keys.length) await fields.update(Object.fromEntries(keys.map(key => [key, null])))
  }
}

export async function writePages(doc: DocumentHandle, sources: SourcePage[], plan: readonly Replacement[]) {
  const checks: PageCheck[] = []
  for (const source of sources) {
    const page = doc.page(source.layout.ref)
    const replacements = plan.filter(item => item.page === source.layout.index + 1)
    const check = preparePage(source, await page.text.layout(), replacements)
    checks.push(check)
    const annotations = []
    for (const { rect, overlay } of check.regions) {
      const { annotation } = await page.annotations.create({
        subtype: 'redact', rect, interiorColor: '#ffffff',
        ...(overlay && {
          overlayText: overlay.replacement.placeholder, repeat: false,
          fontFamily: 'helvetica', fontSize: overlay.fontSize,
        }),
      })
      annotations.push(annotation.ref)
    }
    if (annotations.length) {
      const { results } = await doc.redaction.apply({ annotations })
      requireSupported(results.length === 1 && results[0]?.status === 'applied')
    }
    for (const { ref } of (await page.annotations.list()).annotations) await page.annotations.delete(ref)
  }
  for (const { ref } of (await doc.attachments.list()).attachments) await doc.attachments.delete(ref)
  for (const { ref } of (await doc.outline.get()).items) await doc.outline.delete(ref)
  await clearInfo(doc)
  return checks
}
