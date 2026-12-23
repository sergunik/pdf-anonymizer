import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { PDFDocument, PDFRawStream, decodePDFRawStream, degrees } from 'pdf-lib'
import { chromium } from 'playwright'
import { reportPdf } from '../fixtures/pdf.mjs'
import { reports } from '../fixtures/reports.mjs'
import { cases, controls, fixture } from '../embedpdf/fixtures.mjs'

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

function overlappingLetters(page) {
  for (const text of ['A', 'B']) page.drawText(text, textPosition)
}

function overlappingResult(page) {
  page.drawText('Alexandra', textPosition)
  page.drawText('5.2', { x: 12, y: 80, size: 12 })
}

function checkOverlay(pdf, test) {
  const streams = pdf.context.enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter(object => object instanceof PDFRawStream)
    .map(stream => new TextDecoder().decode(decodePDFRawStream(stream).decode()))
  const content = streams.join('\n')
  assert.doesNotMatch(content, /SECRET_|OLD_REVISION/)
  const overlays = [...content.matchAll(/\/Helv (\d+) Tf\s+([\d.]+) ([\d.]+) Td\s+\(person_1\) Tj/g)]
  assert.equal(overlays.length, test.words.length ? 1 : 0)
  if (!overlays.length) return
  const [, size, x, y] = overlays[0].map(Number)
  const target = test.regions[test.target ?? 0]
  assert.equal(size, test.size ?? 10)
  assert.ok(x >= target.x && x < target.x + target.width)
  assert.ok(120 - y >= target.y && 120 - y < target.y + target.height)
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
  ['three pages with rotation', input, expected, 'read'],
  ['NFC to original glyphs', await reportPdf(['Élodie'.normalize('NFD')]), {
    pages: [{ page: 1, text: 'Élodie' }], first: [0, 1], rest: [2, 3, 4, 5, 6],
  }, 'map'],
  ['overlapping letters', await documentWith(overlappingLetters), unsupported],
  ['generated spaces and line breaks', multiline, [
    { page: 1, text: 'Patient: Glucose 5.2 mmol/L\nCalcium 2.30 mmol/L\nAlexandra\nSilverstone' },
  ], 'read'],
  ['image only', await documentWith(imagePage), unsupported],
  ['mixed pages', await documentWith(textPage('First'), imagePage, textPage('Last')), unsupported],
  ['encrypted', await readFile('../fixtures/encrypted.pdf'), unsupported],
  ['font XMP', fixture(cases.find(test => test.name === 'font-xmp')), unsupported],
  ['truncated', input.slice(0, -40), invalid],
  ['broken cross-reference offset', brokenXref, invalid],
  ['invalid Blob', [1, 2, 3], invalid, 'blob'],
  ['too narrow', fixture(cases.find(test => test.name === 'narrow')), unsupported, 'file', [['Jo']]],
  ['overlapping result', await documentWith(overlappingResult), unsupported, 'file', [['Alexandra']]],
  ['corrupt output with matches', multiline, error('VERIFICATION_FAILED'), 'corrupt', [['Alexandra Silverstone']]],
  ['corrupt output without matches', input, error('VERIFICATION_FAILED'), 'corrupt'],
]

const bundle = await build({ entryPoints: ['client.ts'], bundle: true, write: false, format: 'esm' })
const browser = await chromium.launch()
try {
  console.log('Chromium', browser.version())
  const page = await browser.newPage({ offline: true })
  await page.route('https://reader.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await page.goto('https://reader.test/')
  const requests = []
  let workers = 0
  page.on('worker', () => workers++)
  page.on('request', request => requests.push(request.url()))
  await page.addScriptTag({ type: 'module', content: bundle.outputFiles[0].text })
  async function probe(bytes, mode, dictionaries, substitute) {
    const result = await page.evaluate(args => window.probe(...args), [[...bytes], mode, dictionaries, substitute])
    await Promise.all(page.workers().map(worker => worker.waitForEvent('close', { timeout: 3000 })))
    return result
  }
  for (const [name, bytes, expected, mode = 'file', dictionaries] of scenarios) {
    const actual = await probe(bytes, mode, dictionaries)
    assert.deepEqual(actual, expected, name)
    console.log('OK', name)
  }

  function checkResult(result, expected) {
    const { pages, controls, expected: entries } = expected
    const warnings = entries.length ? ['VISUAL_CODES_NOT_CHECKED'] : ['NO_MATCHES', 'VISUAL_CODES_NOT_CHECKED']
    assert.deepEqual(result.stats, { pages: pages.length, redactions: entries.length, warnings })
    assert.equal(result.text.length, pages.length)
    for (const [i, text] of result.text.entries()) {
      const matches = entries.filter(([page]) => page === i + 1)
      const labels = /(?:email|number|phone|date|person)_\d+/g
      assert.deepEqual((text.match(labels) ?? []).sort(), matches.map(entry => entry[4]).sort())
      let remaining = pages[i].normalize('NFC')
      for (const [, start, end] of matches.reverse()) {
        remaining = remaining.slice(0, start) + remaining.slice(end)
      }
      assert.equal(text.replace(labels, '').replace(/\s/g, ''), remaining.replace(/\s/g, ''))
      for (const control of controls[i]) {
        assert.ok(text.includes(control.replace(/ +/g, ' ')), 'Missing control: ' + control)
      }
    }
  }

  const outputs = {}
  for (const [name, report] of Object.entries(reports)) {
    const bytes = await reportPdf(report.pages)
    const results = await probe(bytes, report.sensitiveWords.length ? 'file' : 'blob', [report.sensitiveWords])
    assert.ok(Array.isArray(results), name + ': ' + results.code)
    checkResult(results[0], report)
    outputs[name] = results[0].bytes
    console.log('OK report', name)
  }

  const repeats = await probe(await reportPdf(reports.uk.pages), 'file', [[], reports.uk.sensitiveWords, []])
  checkResult(repeats[0], reports['uk-no-dictionary'])
  checkResult(repeats[1], reports.uk)
  checkResult(repeats[2], reports['uk-no-dictionary'])
  console.log('OK add and remove words on one File')

  const contexts = await reportPdf(['ID 123456, ID 654321, ID 123456', 'Alexandra\nAlexandra Silverstone'])
  const [context] = await probe(contexts, 'file', [['Alexandra Silverstone']])
  assert.equal(context.stats.redactions, 4)
  assert.deepEqual(context.text[0].match(/number_\d+/g), ['number_1', 'number_2', 'number_1'])
  assert.equal(context.text[1], 'Alexandra\nperson_1')
  console.log('OK repeated IDs and a name outside the matched phrase')

  const [partial] = await probe(multiline, 'file', [['Alexandra']])
  assert.equal(partial.stats.redactions, 1)
  assert.ok(partial.text[0].includes('Silverstone') && !partial.text[0].includes('Alexandra'))
  assert.ok(controls.every(value => partial.text[0].includes(value)))
  console.log('OK unchanged columns after removing only the first name')

  const incomplete = await probe(multiline, 'substitute', [['Alexandra Silverstone']], partial.bytes)
  assert.deepEqual(incomplete, error('VERIFICATION_FAILED'))
  console.log('OK original left in second segment')

  for (const name of ['multiline', 'second-line', 'minimum', 'medium', 'rotated', 'history', 'xmp', 'page-xmp', 'no-match']) {
    const test = { ...cases.find(item => item.name === name) }
    // The public API measures the actual glyphs, not the surrounding table cell.
    if (name === 'minimum') test.words = ['Rachel']
    if (name === 'medium') test.words = ['Jessica']
    if (name === 'no-match') Object.assign(test, { xmp: 'catalog', history: true })
    const results = await probe(fixture(test), 'file', [[test.words.join(' ')]])
    assert.ok(Array.isArray(results), name + ': ' + results.code)
    const [{ stats, bytes, text: [text] }] = results
    const count = test.words.length ? 1 : 0
    assert.equal(stats.redactions, count)
    assert.equal(text.match(/person_1/g)?.length ?? 0, count)
    assert.ok(controls.every(value => text.includes(value)))
    assert.ok(test.words.every(word => !text.includes(word)))
    const output = Buffer.from(bytes).toString('latin1')
    assert.doesNotMatch(output, /SECRET_|OLD_REVISION|\/Prev\b|\/Metadata\b|\/EmbeddedFiles\b|\/Outlines\b/)
    assert.equal(output.match(/%%EOF/g)?.length, 1)
    const pdf = await PDFDocument.load(Uint8Array.from(bytes), { updateMetadata: false })
    checkOverlay(pdf, test)
    assert.equal(pdf.getPage(0).getRotation().angle, test.rotation ?? 0)
    assert.equal(pdf.getPage(0).node.Annots()?.size() ?? 0, 0)
    assert.equal(pdf.context.lookup(pdf.context.trailerInfo.Info)?.keys().length ?? 0, 0)
    console.log('OK cleanup', name)
  }

  const differentControl = await reportPdf(['Glucose 5.3 mmol/L'])
  assert.deepEqual(await probe(differentControl, 'substitute', [[]], outputs['no-matches']), error('VERIFICATION_FAILED'))
  console.log('OK changed control with no matches')
  const otherName = await reportPdf(['Мельник, Мельникова'])
  assert.deepEqual(await probe(otherName, 'substitute', [['Мельникова']], outputs['uk-word-boundary']), error('VERIFICATION_FAILED'))
  console.log('OK same label at the wrong position')
  assert.ok(workers > 0)
  assert.equal(page.workers().length, 0)
  console.log('Closed workers', workers)
  assert.deepEqual(requests, [])
} finally {
  await browser.close()
}
