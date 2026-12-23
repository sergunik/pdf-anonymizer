import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { standardFontProgram } from '@embedpdf/core-fonts'
import { PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib'
import { controls, fixture } from '../embedpdf/fixtures.mjs'
import { reportReference } from '../fixtures/pdf.mjs'

// Keep Poppler's Helvetica substitution independent of installed system fonts.
const cache = new URL('../../.cache/', import.meta.url)
await mkdir(cache, { recursive: true })
const fonts = await mkdtemp(new URL('fonts-', cache))
process.once('exit', () => rmSync(fonts, { recursive: true, force: true }))
const env = { ...process.env, FONTCONFIG_FILE: `${fonts}/fonts.conf` }
await writeFile(`${fonts}/Helvetica.otf`, await standardFontProgram('helvetica').load())
await writeFile(env.FONTCONFIG_FILE, `<fontconfig><dir>${fonts}</dir><cachedir>${fonts}</cachedir></fontconfig>`)

export function extractPages(input) {
  return execFileSync('pdftotext', ['-layout', '-', '-'], { input, env })
    .toString().normalize('NFC').trimEnd().split('\f').map(text => text.trim())
}

function render(input, page = 1) {
  return execFileSync('pdftoppm', ['-hide-annotations', '-gray', '-r', '144', '-f', String(page), '-singlefile', '-'],
    { input, env })
}

// Poppler emits a binary PGM with one byte per pixel and two pixels per PDF point at 144 dpi.
function* differences(actual, expected, width, height) {
  const header = `P5\n${2 * width} ${2 * height}\n255\n`
  for (const image of [actual, expected]) {
    assert.equal(image.subarray(0, header.length).toString(), header)
    assert.equal(image.length, header.length + 4 * width * height)
  }
  for (let i = header.length; i < actual.length; i++) {
    if (actual[i] === expected[i]) continue
    const pixel = i - header.length
    yield { i, x: (pixel % (2 * width)) / 2, top: Math.floor(pixel / (2 * width)) / 2 }
  }
}

async function checkStructure(input, output) {
  const raw = output.toString('latin1')
  assert.equal(raw.match(/%%EOF/g)?.length, 1)
  assert.equal(raw.match(/startxref/g)?.length, 1)
  assert.doesNotMatch(raw, /\/Prev\b|\/Metadata\b|\/EmbeddedFile|\/Filespec|\/Outlines|\/AcroForm|\/Type\s*\/Annot\b/)
  const options = { updateMetadata: false, throwOnInvalidObject: true }
  const original = await PDFDocument.load(input, options)
  const pdf = await PDFDocument.load(output, options)
  const geometry = doc => doc.getPages().map(page => [page.getMediaBox(), page.getCropBox(), page.getRotation().angle])
  assert.deepEqual(geometry(pdf), geometry(original))
  for (const page of pdf.getPages()) assert.equal(page.node.Annots()?.size() ?? 0, 0)
  assert.equal(pdf.context.lookup(pdf.context.trailerInfo.Info)?.keys().length ?? 0, 0)
  const streams = [raw]
  for (const [, object] of pdf.context.enumerateIndirectObjects()) {
    if (object instanceof PDFRawStream) {
      streams.push(Buffer.from(decodePDFRawStream(object).decode()).toString('latin1'))
    }
  }
  const content = streams.join('\n').replace(/<([\da-f]+)>/gi, (_, hex) => Buffer.from(hex, 'hex').toString('latin1'))
  assert.doesNotMatch(content, /SECRET_|OLD_REVISION/)
  return content
}

export async function checkFixture(input, output, test) {
  const source = input.toString('latin1')
  for (const marker of ['AUTHOR', 'CUSTOM', 'OUTLINE', 'ATTACHMENT', 'COMMENT', 'MARK']) {
    assert.ok(source.includes('SECRET_' + marker))
  }
  if (test.xmp) assert.match(source, /SECRET_XMP/)
  if (test.history) assert.match(source, /OLD_REVISION[\s\S]*%%EOF[\s\S]*\/Prev \d+[\s\S]*%%EOF/)
  const content = await checkStructure(input, output)
  const [text] = extractPages(output)
  for (const word of test.words) {
    assert.ok(!text.includes(word) && !content.includes(word), 'Retained ' + word)
  }
  for (const control of controls) assert.ok(text.includes(control))
  assert.equal(text.match(/person_1/g)?.length ?? 0, test.words.length ? 1 : 0)
  const labels = [...content.matchAll(/\/Helv (\d+) Tf\s+[\d.]+ [\d.]+ Td\s+\(person_1\) Tj/g)]
  assert.deepEqual(labels.map(match => Number(match[1])), test.words.length ? [test.size ?? 10] : [])
  // The API measures 12 pt Helvetica glyphs starting at x=78, with a top 11.34 pt above the baseline.
  const position = { x: 78, y: 40 + 24 * (test.target ?? 0) - 11.34 }
  const reference = render(fixture(test, position))
  const actual = render(output)
  if (test.touchesBorder) {
    // PDFium converts the intersected 1 pt stroke to a filled path. Only that stroke may differ.
    const right = 78 + test.regions[0].width
    for (const { x, top: y } of differences(actual, reference, 320, 120)) {
      const edge = Math.min(Math.abs(x - 74), Math.abs(x - right), Math.abs(y - 24), Math.abs(y - 46))
      assert.ok(x >= 73.5 && x <= right + 0.5 && y >= 23.5 && y <= 46.5 && edge <= 0.5)
    }
  } else {
    assert.ok(actual.equals(reference), test.name + ': differs from unclipped reference')
  }
  assert.equal(actual.equals(render(input)), !test.words.length)
}

function withinOnePixel(value, row, i) {
  return value >= Math.min(row[i - 1], row[i], row[i + 1]) && value <= Math.max(row[i - 1], row[i], row[i + 1])
}

export async function checkReport(input, output, report) {
  await checkStructure(input, output)
  const { reference, regions } = await reportReference(input, report)
  let rounding = 0
  for (const [index, areas] of regions.entries()) {
    const actual = render(output, index + 1)
    const expected = render(reference, index + 1)
    for (const { i, x, top } of differences(actual, expected, 540, 240)) {
      const y = 240 - top
      const inside = areas.some(rect => x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height)
      // Subpixel rounding can shift the edges of surviving glyphs horizontally.
      assert.ok(!inside && areas.length && withinOnePixel(actual[i], expected, i) && withinOnePixel(expected[i], actual, i),
        `Unexpected pixel on page ${index + 1} at ${x}, ${y}`)
      rounding++
    }
  }
  return rounding
}
