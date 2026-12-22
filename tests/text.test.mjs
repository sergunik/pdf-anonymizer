import assert from 'node:assert/strict'
import test from 'node:test'
import { mapPageText } from '../dist/embedpdf/text.js'

const size = { width: 320, height: 120 }
const box = index => ({ loose: { x: 10 * index, y: 10, width: 10, height: 12 } })
const empty = { empty: true }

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
