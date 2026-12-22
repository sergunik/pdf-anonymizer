import { localEngine } from '@embedpdf/engine/portable'
import { standardFontMetrics } from '@embedpdf/core-fonts'
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib'
import { controls, label } from './fixtures.mjs'

const engine = localEngine({ defaultFallbackFonts: false })
window.closeProbe = () => engine.destroy()

const metrics = standardFontMetrics('helvetica')
const width = [...label].reduce((sum, c) => sum + metrics.advance(c.codePointAt(0)), 0) / 1000
const height = (metrics.ascent - metrics.descent) / 1000

function placement(regions) {
  for (const rect of regions) {
    for (const fontSize of [10, 9, 8]) {
      if (width * fontSize <= rect.width && height * fontSize <= rect.height) {
        return { rect, fontSize }
      }
    }
  }
}

async function withDocument(bytes, action) {
  const doc = await engine.open({ kind: 'bytes', bytes })
  try {
    const { pages } = await doc.pages.list()
    if (pages.length !== 1) throw new Error('Expected a single-page fixture')
    return await action(doc, doc.page(pages[0].ref), pages[0])
  } finally {
    await doc.close()
  }
}

async function clearInfo(doc) {
  for (const fields of [doc.metadata, doc.metadata.custom]) {
    const current = await fields.get()
    const keys = Object.keys(current).filter(key => current[key] !== null && key !== 'trapped')
    if (keys.length) await fields.update(Object.fromEntries(keys.map(key => [key, null])))
  }
}

async function redact(doc, page, regions, target) {
  const annotations = []
  for (const rect of regions) {
    const overlay = rect === target.rect
      ? { overlayText: label, repeat: false, fontFamily: 'helvetica', fontSize: target.fontSize }
      : {}
    const { annotation } = await page.annotations.create({
      subtype: 'redact', rect, interiorColor: '#ffffff', ...overlay,
    })
    annotations.push(annotation.ref)
  }
  if (annotations.length) {
    const { results } = await doc.redaction.apply({ annotations })
    if (results[0]?.status !== 'applied') throw new Error('Redaction failed')
  }
  for (const { ref } of (await page.annotations.list()).annotations) await page.annotations.delete(ref)
  for (const { ref } of (await doc.attachments.list()).attachments) await doc.attachments.delete(ref)
  for (const { ref } of (await doc.outline.get()).items) await doc.outline.delete(ref)
  await clearInfo(doc)
}

function geometry({ size, rotation, boxes, userUnit }) {
  return JSON.stringify({ size, rotation, boxes, userUnit })
}

async function verifyCleanup(doc, page) {
  const { trapped, ...info } = await doc.metadata.get()
  const custom = await doc.metadata.custom.get()
  const outline = await doc.outline.get()
  const { attachments } = await doc.attachments.list()
  const { annotations } = await page.annotations.list()
  if (trapped !== 'unknown' || Object.values(info).some(value => value !== null) || Object.keys(custom).length) {
    throw new Error('Metadata remains')
  }
  if (outline.incomplete || outline.items.length || attachments.length || annotations.length) {
    throw new Error('Incomplete cleanup')
  }
}

async function verifyText(doc, page, words, target) {
  const { text } = await page.text.get()
  if (words.some(word => text.includes(word))) throw new Error('Source text remains')
  if (!controls.every(value => text.includes(value))) throw new Error('Missing control text')

  const { matches } = await doc.search.query({ text: label })
  if (matches.length !== (target ? 1 : 0)) throw new Error('Unexpected placeholder count')
  if (!target) return

  const [{ start, count, segments }] = matches
  if (segments.length !== 1 || await page.text.slice({ start, count }) !== label) {
    throw new Error('Invalid placeholder text')
  }
  const { rect, fontSize } = target
  const box = segments[0].rect
  if (box.x < rect.x || box.y < rect.y ||
      box.x + box.width > rect.x + rect.width || box.y + box.height > rect.y + rect.height ||
      Math.abs(box.width - width * fontSize) > 0.01) throw new Error('Unexpected overlay geometry')
}

// Check XMP independently of /Info, including streams referenced by a font.
async function structure(bytes) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false })
  const form = pdf.catalog.lookup(PDFName.of('AcroForm'))
  const metadata = pdf.context.enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter(object => object instanceof PDFRawStream && object.dict.get(PDFName.of('Type')) === PDFName.of('Metadata'))
  return {
    metadataStream: metadata.length > 0,
    xmpMarker: metadata.some(stream => new TextDecoder().decode(decodePDFRawStream(stream).decode()).includes('SECRET_XMP')),
    catalogXmp: pdf.catalog.has(PDFName.of('Metadata')),
    pageXmp: pdf.getPage(0).node.has(PDFName.of('Metadata')),
    missingFields: Boolean(form && !form.has(PDFName.of('Fields'))),
  }
}

window.probe = async ({ input, regions, words, direct }) => {
  const target = placement(regions)
  if (regions.length && !target) return { error: 'UNSUPPORTED_PDF' }

  const { before, data } = await withDocument(new Uint8Array(input), async (doc, page, layout) => {
    const { text } = await page.text.get()
    if (!words.every(word => text.includes(word))) throw new Error('Missing source text')
    await redact(doc, page, regions, target)
    const data = direct ? await doc.download({ mode: 'rewrite' }) : await doc.pages.extract([page.ref])
    return { before: geometry(layout), data }
  })
  const bytes = direct ? data : await withDocument(data, async doc => {
    // Extract creates a fresh /Info containing PDFium and the creation date.
    await clearInfo(doc)
    return doc.download({ mode: 'rewrite' })
  })

  // The worker takes ownership of the input buffer. Keep the final bytes for structural checks.
  await withDocument(bytes.slice(), async (doc, page, layout) => {
    if (geometry(layout) !== before) throw new Error('Page geometry changed')
    await verifyText(doc, page, words, target)
    await verifyCleanup(doc, page)
  })
  const findings = await structure(bytes)
  if (Object.values(findings).some(Boolean)) return { error: 'UNSUPPORTED_PDF', findings }
  return { output: Array.from(bytes), size: target?.fontSize }
}
