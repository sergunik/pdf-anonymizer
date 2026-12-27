import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib'
import { withBrowser } from './session.mjs'
import { checkFixture, checkReport, extractPages, render } from './poppler.mjs'
import { compact } from '../evaluation.mjs'
import { reportPdf } from '../fixtures/pdf.mjs'
import { expectedPages, reports } from '../fixtures/reports.mjs'
import { cleanupCases, controls, fixture, fontXmp, multiline as multilineCase } from '../fixtures/cleanup.mjs'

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

const compactRows = [
  ['Phone', '+12345678901'], ['Date', '2024-01-02'], ['Date', '2024-02-03'],
  ['ID', '1234567890'], ['ID', '23456789'], ['ID', '345678'], ['Date', '2024-02-03'],
]

function compactReport(overlap) {
  return documentWith(async page => {
    const font = await page.doc.embedFont(StandardFonts.Helvetica)
    for (const [i, [field, value]] of compactRows.entries()) {
      const options = { size: 7, y: 105 - i * 14, font }
      page.drawText(field, { ...options, x: 10 })
      page.drawText(value, { ...options, x: 50 })
      if (i === 0 && overlap !== undefined) {
        const x = 50 + font.widthOfTextAtSize(value, options.size) - overlap
        page.drawText(':', { ...options, x })
      }
    }
  })
}

const input = await documentWith(textPage('Élodie  Martin\nGlucose 5.2'), textPage('Müller', 90), textPage('Calcium'))
const multiline = fixture(multilineCase)
const brokenXref = Buffer.from(multiline.toString().replace(/startxref\s+\d+/, 'startxref\n0'))
const expected = [
  { page: 1, text: 'Élodie Martin\nGlucose 5.2' },
  { page: 2, text: 'Müller' },
  { page: 3, text: 'Calcium' },
]
const error = code => ({ code, message: code, hasFile: false, hasCause: false })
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
  ['font XMP', fixture(fontXmp), unsupported],
  ['truncated', input.slice(0, -40), invalid],
  ['broken cross-reference offset', brokenXref, invalid],
  ['invalid Blob', [1, 2, 3], invalid, 'blob'],
  ['overlapping result', await documentWith(overlappingResult), unsupported, 'file', [['Alexandra']]],
  ['substantial side overlap', await compactReport(0.2), unsupported],
  ['corrupt output with matches', multiline, error('VERIFICATION_FAILED'), 'corrupt', [['Alexandra Silverstone']]],
  ['corrupt output without matches', input, error('VERIFICATION_FAILED'), 'corrupt'],
]

await withBrowser(async probe => {
  for (const [name, bytes, expected, mode = 'file', dictionaries] of scenarios) {
    const actual = await probe(bytes, mode, dictionaries)
    assert.deepEqual(actual, expected, name)
    console.log('OK', name)
  }

  const small = await compactReport(0.045)
  const [masked] = await probe(small, 'file')
  assert.equal(masked.stats.pages, 1)
  assert.equal(masked.stats.redactions, 7)
  const output = Buffer.from(masked.bytes)
  for (const [text] of [masked.text, extractPages(output)]) {
    assert.equal(text.replace(/\s/g, ''), 'Phone:DateDateIDIDIDDate')
  }
  // Sample the first 22 pt of every rectangle at the text baseline, at two pixels per point.
  const pixels = render(output).subarray(-640 * 240)
  for (const i of compactRows.keys()) {
    const start = (15 + i * 14) * 2 * 640 + 100
    assert.deepEqual(pixels.subarray(start, start + 44), Buffer.alloc(44))
  }
  const [missing] = await probe(await compactReport(), 'file')
  assert.deepEqual(await probe(small, 'corrupt', [[]], missing.bytes), error('VERIFICATION_FAILED'))
  console.log('OK compact report, seven black rectangles and adjacent punctuation')

  const onlyValue = await probe(await documentWith(textPage('123456')), 'eval')
  assert.equal(onlyValue.stats.redactions, 1)
  assert.deepEqual(extractPages(Buffer.from(onlyValue.bytes)), [''])
  console.log('OK fully redacted page')

  function checkResult(result, report) {
    const pages = expectedPages(report)
    const redactions = report.expected.length
    const warnings = redactions ? ['VISUAL_CODES_NOT_CHECKED'] : ['NO_MATCHES', 'VISUAL_CODES_NOT_CHECKED']
    assert.deepEqual(result.stats, { pages: pages.length, redactions, warnings })
    assert.equal(result.text.length, pages.length)
    for (const [i, text] of result.text.entries()) {
      assert.equal(text.replace(/\s/g, ''), pages[i].replace(/\s/g, ''))
      for (const control of report.controls[i]) {
        assert.ok(text.includes(control.replace(/ +/g, ' ')), 'Missing control: ' + control)
      }
    }
    const output = Buffer.from(result.bytes)
    assert.deepEqual(extractPages(output).map(compact), pages.map(compact))
    return output
  }

  const outputs = {}
  for (const [name, report] of Object.entries(reports)) {
    const bytes = await reportPdf(report.pages)
    const results = await probe(bytes, report.sensitiveWords.length ? 'file' : 'blob', [report.sensitiveWords])
    assert.ok(Array.isArray(results), name + ': ' + results.code)
    const output = checkResult(results[0], report)
    outputs[name] = results[0].bytes
    const rounding = await checkReport(bytes, output, report)
    console.log('OK report', name, { rounding })
  }

  const repeats = await probe(await reportPdf(reports.uk.pages), 'file', [[], reports.uk.sensitiveWords, []])
  checkResult(repeats[0], reports['uk-no-dictionary'])
  checkResult(repeats[1], reports.uk)
  checkResult(repeats[2], reports['uk-no-dictionary'])
  console.log('OK add and remove words on one File')

  const contexts = await reportPdf(['ID 123456, ID 654321, ID 123456', 'Alexandra\nAlexandra Silverstone'])
  const [context] = await probe(contexts, 'file', [['Alexandra Silverstone']])
  assert.equal(context.stats.redactions, 4)
  assert.equal(compact(context.text[0]), 'ID, ID, ID')
  assert.equal(context.text[1].trim(), 'Alexandra')
  console.log('OK repeated IDs and a name outside the matched phrase')

  const [partial] = await probe(multiline, 'file', [['Alexandra']])
  assert.equal(partial.stats.redactions, 1)
  assert.ok(partial.text[0].includes('Silverstone') && !partial.text[0].includes('Alexandra'))
  assert.ok(controls.every(value => partial.text[0].includes(value)))
  console.log('OK unchanged columns after removing only the first name')

  const incomplete = await probe(multiline, 'corrupt', [['Alexandra Silverstone']], partial.bytes)
  assert.deepEqual(incomplete, error('VERIFICATION_FAILED'))
  console.log('OK original left in second segment')

  for (const test of cleanupCases) {
    const { name } = test
    const original = fixture(test)
    const results = await probe(original, 'file', [test.words.length ? [test.words.join(' ')] : []])
    assert.ok(Array.isArray(results), name + ': ' + results.code)
    const [{ stats, bytes, text: [text] }] = results
    const count = test.words.length ? 1 : 0
    assert.equal(stats.redactions, count)
    assert.equal(stats.warnings.includes('NO_MATCHES'), count === 0)
    assert.equal(text.replace(/\s/g, ''), controls.join('').replace(/\s/g, ''))
    assert.ok(controls.every(value => text.includes(value)))
    assert.ok(test.words.every(word => !text.includes(word)))
    await checkFixture(original, Buffer.from(bytes), test)
    console.log('OK cleanup', name)
  }

  const differentControl = await reportPdf(['Glucose 5.3 mmol/L'])
  assert.deepEqual(await probe(differentControl, 'corrupt', [[]], outputs['no-matches']), error('VERIFICATION_FAILED'))
  console.log('OK changed control with no matches')
  const otherName = await reportPdf(['Мельник, Мельникова'])
  assert.deepEqual(await probe(otherName, 'corrupt', [['Мельникова']], outputs['uk-word-boundary']), error('VERIFICATION_FAILED'))
  console.log('OK wrong word removed')

  const parallel = await probe(await reportPdf(['Alexandra\nSilverstone']), 'parallel', [['Alexandra'], ['Silverstone']])
  assert.equal(parallel.length, 2)
  for (const [index, result] of parallel.entries()) {
    assert.deepEqual(result.stats, { pages: 1, redactions: 1, warnings: ['VISUAL_CODES_NOT_CHECKED'] })
    const other = index === 0 ? 'Silverstone' : 'Alexandra'
    assert.equal(result.text[0].trim(), other)
  }
  console.log('OK parallel dictionaries on one File')
})
