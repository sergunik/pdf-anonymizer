import assert from 'node:assert/strict'
import test from 'node:test'
import { intersectsGlyph, mapPageText, overlaps } from '../dist/embedpdf/text.js'

const size = { width: 320, height: 120 }
const box = index => ({ loose: { x: 10 * index, y: 10, width: 10, height: 12 } })
const empty = { empty: true }

test('a small side bearing may cross a redaction while the ink stays outside', () => {
  const region = { x: 67.692626953125, y: 84.48492431640625, width: 58.152008056640625, height: 8.17626953125 }
  const loose = { ...region, x: 125.79962921142578, width: 2.0349197387695312 }
  const tight = { x: 126.40718078613281, y: 87.31036376953125, width: 0.7759017944335938, height: 4.83111572265625 }
  assert.ok(overlaps(region, loose))
  assert.ok(!overlaps(region, tight))
  assert.ok(!intersectsGlyph(region, loose, tight))
})

test('only allow side overlaps up to 0.1 pt with reliable bounds', () => {
  const region = { x: 10, y: 10, width: 20, height: 10 }
  const loose = { ...region, x: 29.9, width: 2 }
  const tight = { x: 30.5, y: 12, width: 1, height: 6 }
  assert.ok(!intersectsGlyph(region, loose, tight))
  assert.ok(!intersectsGlyph(region, { ...loose, x: 8.1 }, { ...tight, x: 8.5 }))
  assert.ok(intersectsGlyph(region, { ...loose, x: 29.89 }, tight))
  assert.ok(intersectsGlyph(region, { ...loose, x: 8.11 }, { ...tight, x: 8.5 }))
  assert.ok(intersectsGlyph(region, { ...loose, x: 15, y: 19.95 }, { ...tight, x: 15, y: 21 }))
  assert.ok(intersectsGlyph(region, { ...loose, x: 31 }, { ...tight, x: 29.9 }))
  for (const invalid of [undefined, { ...tight, x: 29.95 }, { ...tight, x: 80 },
    { ...tight, width: 0 }, { ...tight, height: 0 }, { ...tight, x: NaN }, { ...tight, y: Infinity }]) {
    assert.ok(intersectsGlyph(region, loose, invalid))
  }
})

function map(text, glyphs, charMap) {
  const charCount = glyphs.length
  return mapPageText({ text, charCount, charMap }, { charCount, runs: [{ start: 0, glyphs }] }, size)
}

test('NFC, astral characters, generated whitespace and a dropped CR use PDF character indices', () => {
  const mapped = map('E\u0301 𐐀\nі\u0308A',
    [box(0), box(1), empty, box(3), empty, empty, box(6), box(7), box(8)],
    [[4, 5], [5, 5]])
  assert.equal(mapped.text, 'É 𐐀\nїA')
  assert.deepEqual(mapped.characters(0, 1), [0, 1])
  assert.deepEqual(mapped.characters(1, 2), [])
  assert.deepEqual(mapped.characters(2, 4), [3])
  assert.deepEqual(mapped.characters(4, 5), [])
  assert.deepEqual(mapped.characters(5, 6), [6, 7])
  assert.deepEqual(mapped.characters(6, 7), [8])
  assert.deepEqual(mapped.characters(0, 7), [0, 1, 3, 6, 7, 8])
  for (const [start, end] of [[0, 3], [3, 4], [1, 1], [-1, 2], [0, 8]]) {
    assert.throws(() => mapped.characters(start, end), { code: 'UNSUPPORTED_PDF' })
  }
})

test('preserves case, original spaces and separate marks in unchanged graphemes', () => {
  const text = 'a  B\u0301'
  const mapped = map(text, [...text].map((_, i) => box(i)))
  assert.equal(mapped.text, text)
  assert.deepEqual(mapped.characters(1, 3), [1, 2])
  assert.deepEqual(mapped.characters(4, 5), [4])
})

test('already normalized text uses UTF-16 boundaries, including around astral letters', () => {
  const mapped = map('É𐐀A', [box(0), box(1), box(2)], [[2, 3]])
  assert.deepEqual(mapped.characters(1, 3), [1])
  assert.deepEqual(mapped.characters(3, 4), [2])
  for (const [start, end] of [[0, 2], [2, 3], [1.5, 3], [1, 5]]) {
    assert.throws(() => mapped.characters(start, end), { code: 'UNSUPPORTED_PDF' })
  }
})

for (const [name, text, glyphs, anchors] of [
  ['whitespace only', ' ', [box(0)]],
  ['missing geometry', 'A', [empty]],
  ['duplicate geometry', 'AB', [box(0), box(0)]],
  ['invalid box', 'A', [box(NaN)]],
  ['off-page text', 'A', [box(42)]],
  ['broken character map', 'AB', [box(0)]],
  ['unmapped visible glyph', 'A', [box(0), box(1)], [[2, 1]]],
  ['split surrogate', '𐐀', [box(0), box(1)]],
  ['replacement character', 'a�', [box(0), box(1)]],
  ['ambiguous combining marks', 'e\u0301\u0323', [box(0), box(1), box(2)]],
]) {
  test(`rejects ${name}`, () => {
    assert.throws(() => map(text, glyphs, anchors), { code: 'UNSUPPORTED_PDF' })
  })
}
