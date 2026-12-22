import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { PDFDocument, PDFName, StandardFonts, degrees } from 'pdf-lib'
import { chromium } from 'playwright'
import { cases, fixture } from '../embedpdf/fixtures.mjs'

const textPosition = { x: 10, y: 90, size: 12 }

async function documentWith(...drawPages) {
  const pdf = await PDFDocument.create()
  for (const draw of drawPages) await draw(pdf.addPage([320, 120]))
  return pdf.save()
}

function textPage(text, rotation = 0) {
  return page => {
    page.drawText(text, textPosition)
    page.setRotation(degrees(rotation))
  }
}

async function imagePage(page) {
  const image = await page.doc.embedPng('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')
  page.drawImage(image, page.getSize())
}

async function decomposedName(page) {
  const pdf = page.doc
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  page.drawText('E´lodie', { ...textPosition, font })
  await font.embed()
  // The acute accent in this font extracts as a separate combining mark.
  const cmap = pdf.context.stream(`/CIDInit /ProcSet findresource begin
12 dict begin begincmap
/CMapName /Test def /CMapType 2 def
1 begincodespacerange <00> <FF> endcodespacerange
1 beginbfrange <20> <7E> <0020> endbfrange
1 beginbfchar <B4> <0301> endbfchar
endcmap CMapName currentdict /CMap defineresource pop end end`)
  pdf.context.lookup(font.ref).set(PDFName.of('ToUnicode'), pdf.context.register(cmap))
}

function overlappingLetters(page) {
  for (const text of ['A', 'B']) page.drawText(text, textPosition)
}

const input = await documentWith(textPage('Élodie  Martin\nGlucose 5.2'), textPage('Müller', 90), textPage('Calcium'))
const multiline = fixture(cases.find(test => test.name === 'multiline'))
const brokenXref = Buffer.from(multiline.toString().replace(/startxref\s+\d+/, 'startxref\n0'))
const expected = [
  { page: 1, text: 'Élodie Martin\nGlucose 5.2' },
  { page: 2, text: 'Müller' },
  { page: 3, text: 'Calcium' },
]
const error = code => ({ code, message: code, hasFile: false })
const invalid = error('INVALID_PDF')
const unsupported = error('UNSUPPORTED_PDF')
const scenarios = [
  ['three pages with rotation', input, expected],
  ['NFC to original glyphs', await documentWith(decomposedName), {
    pages: [{ page: 1, text: 'Élodie' }], first: [0, 1], rest: [2, 3, 4, 5, 6],
  }, 'map'],
  ['overlapping letters', await documentWith(overlappingLetters), unsupported],
  ['generated spaces and line breaks', multiline, [
    { page: 1, text: 'Patient: Glucose 5.2 mmol/L\nCalcium 2.30 mmol/L\nAlexandra\nSilverstone' },
  ]],
  ['image only', await documentWith(imagePage), unsupported],
  ['mixed pages', await documentWith(textPage('First'), imagePage, textPage('Last')), unsupported],
  ['encrypted', await readFile('../fixtures/encrypted.pdf'), unsupported],
  ['font XMP', fixture(cases.find(test => test.name === 'font-xmp')), unsupported],
  ['truncated', input.slice(0, -40), invalid],
  ['broken cross-reference offset', brokenXref, invalid],
  ['invalid Blob', [1, 2, 3], invalid, 'blob'],
  ['public File before the write stage', input, unsupported, 'file'],
]

const bundle = await build({ entryPoints: ['client.ts'], bundle: true, write: false, format: 'esm' })
const browser = await chromium.launch()
try {
  console.log('Chromium', browser.version())
  const page = await browser.newPage({ offline: true })
  await page.route('https://reader.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await page.goto('https://reader.test/')
  const requests = []
  page.on('request', request => requests.push(request.url()))
  await page.addScriptTag({ type: 'module', content: bundle.outputFiles[0].text })
  for (const [name, bytes, expected, mode = 'read'] of scenarios) {
    const actual = await page.evaluate(([data, mode]) => window.probe(data, mode), [[...bytes], mode])
    assert.deepEqual(actual, expected, name)
    console.log('OK', name)
  }
  assert.deepEqual(requests, [])
} finally {
  await browser.close()
}
