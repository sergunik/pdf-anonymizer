import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { standardFontProgram } from '@embedpdf/core-fonts'
import { build } from 'esbuild'
import { PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib'
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { cases, controls, fixture, label } from './fixtures.mjs'

function poppler(command, args, input) {
  const { status, stderr, stdout } = spawnSync(command, args, { input })
  assert.equal(status, 0, String(stderr))
  assert.equal(String(stderr), '')
  return stdout
}

function render(input) {
  return poppler('pdftoppm', ['-hide-annotations', '-r', '144', '-singlefile', '-png', '-'], input)
}

function checkPixels(test, input, output) {
  const original = PNG.sync.read(render(input))
  const reference = PNG.sync.read(render(fixture(test, true)))
  const png = render(output)
  const actual = PNG.sync.read(png)
  assert.equal(actual.width, original.width)
  assert.equal(actual.height, original.height)
  const changed = new Set()
  let outside = 0
  assert.ok(actual.data.equals(reference.data), 'Rendered page differs from the unclipped reference')
  for (let y = 0; y < actual.height; y++) {
    for (let x = 0; x < actual.width; x++) {
      const offset = (y * actual.width + x) * 4
      if (actual.data.readUInt32BE(offset) === original.data.readUInt32BE(offset)) continue

      const [u, v] = test.rotation === 90 ? [y, actual.width - 1 - x] : [x, y]
      const region = test.regions.find(r =>
        u >= 2 * r.x && u < 2 * (r.x + r.width) && v >= 2 * r.y && v < 2 * (r.y + r.height))
      if (region) changed.add(region)
      else outside++
    }
  }
  if (!test.words.length) assert.equal(outside, 0)
  assert.equal(changed.size, test.regions.length, 'Unchanged target region')
  writeFileSync(`out/${test.name}-result.png`, png)
  return outside
}

function controlBoxes(bytes, omit) {
  const xml = poppler('pdftotext', ['-bbox', '-', '-'], bytes).toString()
  return Array.from(xml.matchAll(/<word [^>]+>([^<]+)<\/word>/g))
    .filter(([, word]) => !omit.includes(word))
    .map(([box]) => box)
    .sort()
}

async function checkBytes(test, input, bytes) {
  assert.deepEqual(controlBoxes(bytes, [label]), controlBoxes(input, test.words))
  const text = poppler('pdftotext', ['-layout', '-', '-'], bytes).toString()
  for (const value of controls) assert.ok(text.includes(value))
  assert.equal(text.split(label).length - 1, test.words.length ? 1 : 0)

  const raw = bytes.toString('latin1')
  assert.equal(raw.match(/%%EOF/g)?.length, 1)
  assert.equal(raw.match(/startxref/g)?.length, 1)
  assert.doesNotMatch(raw, /\/Prev\b|\/Metadata\b|\/EmbeddedFile|\/Outlines|\/AcroForm/)
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false })
  assert.equal(pdf.context.lookup(pdf.context.trailerInfo.Info)?.keys().length ?? 0, 0)
  const contents = [raw, text]
  for (const [, object] of pdf.context.enumerateIndirectObjects()) {
    if (object instanceof PDFRawStream) {
      contents.push(Buffer.from(decodePDFRawStream(object).decode()).toString('latin1'))
    }
  }
  // PDFium may rewrite ASCII strings as hex strings in the compressed streams.
  const decoded = contents.join('\n').replace(/<([\da-f]+)>/gi, (_, hex) => Buffer.from(hex, 'hex').toString('latin1'))
  for (const value of ['SECRET_', 'OLD_REVISION', ...test.words]) {
    assert.ok(!decoded.includes(value), `Retained marker in ${test.name}`)
  }
}

async function run(page, test) {
  const input = fixture(test)
  writeFileSync(`out/${test.name}.pdf`, input)
  if (test.history) {
    assert.match(input.toString(), /OLD_REVISION[\s\S]*%%EOF[\s\S]*\/Prev \d+[\s\S]*%%EOF/)
    assert.match(poppler('pdftotext', ['-', '-'], input).toString(), /Alexandra/)
  }
  const { regions, words, direct } = test
  const result = await page.evaluate(data => window.probe(data), { input: [...input], regions, words, direct })
  if (test.reject) {
    assert.equal(result.error, 'UNSUPPORTED_PDF')
    assert.ok(!result.output)
    if (test.xmp) assert.ok(result.findings.metadataStream && result.findings.xmpMarker)
    if (direct) assert.ok(result.findings.catalogXmp && result.findings.missingFields)
    console.log(test.name, result.error, result.findings ?? 'no fit')
    return
  }
  assert.ok(result.output)
  if (words.length) assert.equal(result.size, test.size ?? 10)
  const output = Buffer.from(result.output)
  await checkBytes(test, input, output)
  const outside = checkPixels(test, input, output)
  writeFileSync(`out/${test.name}-result.pdf`, output)
  console.log(test.name, result.size ? `${result.size} pt` : 'no matches', 'OK', { outside })
}

mkdirSync('out', { recursive: true })
// Give Poppler a deterministic replacement for the unembedded standard font.
writeFileSync('out/Helvetica.otf', await standardFontProgram('helvetica').load())
writeFileSync('out/fonts.conf', `<fontconfig><dir>${resolve('out')}</dir><cachedir>${resolve('out')}</cachedir></fontconfig>`)
process.env.FONTCONFIG_FILE = resolve('out/fonts.conf')
const bundle = await build({ entryPoints: ['browser.js'], bundle: true, write: false, format: 'esm' })
const browser = await chromium.launch()
try {
  console.log('Chromium', browser.version())
  const page = await browser.newPage({ offline: true })
  await page.route('https://probe.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await page.goto('https://probe.test/')
  await page.addScriptTag({ type: 'module', content: bundle.outputFiles[0].text })
  try {
    for (const test of cases) await run(page, test)
  } finally {
    await page.evaluate(() => window.closeProbe())
  }
} finally {
  await browser.close()
}
