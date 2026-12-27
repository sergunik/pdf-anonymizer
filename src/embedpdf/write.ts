import type { DocumentHandle, TextLayout } from '@embedpdf/engine/portable'
import { requireSupported } from '../errors.js'
import type { Match } from '../pdf.js'
import { contains, geometry, overlaps, pageControls, type Control, type Rect, type SourcePage } from './text.js'

export interface PageCheck {
  geometry: string
  regions: Rect[]
  controls: Control[]
}

function preparePage(source: SourcePage, layout: TextLayout, matches: readonly Match[]): PageCheck {
  const regions: Rect[] = []
  const selected = new Map<number, Rect[]>()
  const bounds = { x: 0, y: 0, ...source.layout.size }
  for (const match of matches) {
    const indices = source.characters(match.start, match.end)
    const start = indices[0]
    const end = indices.at(-1)
    requireSupported(start !== undefined && end !== undefined)
    const parts = layout.segments({ start, count: end - start + 1 }).map(({ rect }) => rect)
    requireSupported(parts.length > 0)
    for (const part of parts) {
      requireSupported(part.width > 0 && part.height > 0 && contains(bounds, part))
      requireSupported(!regions.some(other => overlaps(part, other)))
      regions.push(part)
    }
    for (const index of indices) selected.set(index, parts)
  }

  const controls = pageControls(source.snapshot, layout, source.layout.size, regions, selected)
  return { geometry: geometry(source.layout), regions, controls }
}

export async function clearInfo(doc: DocumentHandle) {
  for (const fields of [doc.metadata, doc.metadata.custom]) {
    const current = await fields.get()
    const keys = Object.keys(current).filter(key => key !== 'trapped')
    if (keys.length) await fields.update(Object.fromEntries(keys.map(key => [key, null])))
  }
}

export async function writePages(doc: DocumentHandle, sources: SourcePage[], plan: readonly Match[]) {
  const checks: PageCheck[] = []
  let nextMatch = 0
  for (const source of sources) {
    const page = doc.page(source.layout.ref)
    const start = nextMatch
    while (plan[nextMatch]?.page === source.layout.index + 1) nextMatch++
    const check = preparePage(source, await page.text.layout(), plan.slice(start, nextMatch))
    checks.push(check)
    const annotations = []
    for (const rect of check.regions) {
      const { annotation } = await page.annotations.create({
        subtype: 'redact', rect, interiorColor: '#000000',
      })
      annotations.push(annotation.ref)
    }
    if (annotations.length) {
      const { results } = await doc.redaction.apply({ annotations })
      requireSupported(results.length === 1 && results[0]?.status === 'applied')
    }
    for (const { ref } of (await page.annotations.list()).annotations) await page.annotations.delete(ref)
  }
  requireSupported(nextMatch === plan.length)
  for (const { ref } of (await doc.attachments.list()).attachments) await doc.attachments.delete(ref)
  for (const { ref } of (await doc.outline.get()).items) await doc.outline.delete(ref)
  await clearInfo(doc)
  return checks
}
