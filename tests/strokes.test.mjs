import assert from 'node:assert/strict'
import test from 'node:test'
import { PDFDocument, PDFName, decodePDFRawStream } from 'pdf-lib'
import { prepareStrokes } from '../dist/embedpdf/strokes.js'

const plan = [{ page: 1 }]

async function documentWith(...streams) {
  const pdf = await PDFDocument.create()
  const { context } = pdf
  const page = pdf.addPage()
  const refs = streams.map(stream => context.register(context.flateStream(stream)))
  page.node.set(PDFName.Contents, context.obj(refs))
  return pdf
}

test('adjusts only stroked text, respecting graphics state across streams and shared pages', async () => {
  const pdf = await documentWith(
    'q /Bold gs .25 0 0 .25 0 0 cm 2 Tr',
    'BT /F1 32 Tf (Glucose) Tj 0 Tr ( units) Tj ET 10 20 40 60 re S Q',
  )
  const page = pdf.getPage(0)
  page.node.Resources().set(PDFName.ExtGState, pdf.context.obj({ Bold: { LW: 3 } }))
  const shared = page.node.Contents()
  const other = pdf.addPage()
  other.node.set(PDFName.Contents, shared)
  await prepareStrokes(pdf, plan)
  const stream = page.node.Contents()
  const content = Buffer.from(decodePDFRawStream(stream).decode()).toString().replace(/\s+/g, ' ')
  assert.ok(content.includes('0.75 w (Glucose) Tj 3 w 0 Tr ( units) Tj ET 10 20 40 60 re S Q'))
  assert.equal(other.node.Contents(), shared)
})

test('ignores operator-like data, hairlines and unscaled strokes', async () => {
  const pdf = await documentWith(String.raw`
    q .25 0 0 .25 0 0 cm
    % 2 Tr (comment) Tj
    /Span << /ActualText (2 Tr) >> BDC
    BT /F1 18 Tf (test \( 2 Tr (inner) Tj \)) Tj [(2 Tr) 10 (Tj)] TJ ET EMC
    0 w BT 1 Tr (hairline) Tj ET Q
    2 w BT 2 Tr (normal) Tj ET
  `)
  assert.equal(await prepareStrokes(pdf, plan), undefined)
})

test('rejects a stretched stroke that cannot be represented by one width', async () => {
  const pdf = await documentWith('1 0 0 .5 0 0 cm BT /F1 12 Tf 2 Tr (Glucose) Tj ET')
  await assert.rejects(prepareStrokes(pdf, plan), { code: 'UNSUPPORTED_PDF' })
})
