import assert from 'node:assert/strict'
import test from 'node:test'
import { buildPlan } from '../dist/core/plan.js'
import { createDictionaryDetector } from '../dist/core/sensitive-words.js'
import { detections } from './fixtures/detections.mjs'
import { expectedPages, reports } from './fixtures/reports.mjs'

function plan(pages, words) {
  const input = pages.map((text, index) => ({ page: index + 1, text }))
  return buildPlan(input, words).map(({ page, start, end, type, placeholder }) =>
    [page, start, end, type, placeholder])
}

for (const [name, { pages, sensitiveWords, expected }] of Object.entries(detections)) {
  test(`detection: ${name}`, () => {
    assert.deepEqual(plan(pages, sensitiveWords), expected)
  })
}

for (const [name, report] of Object.entries(reports)) {
  test(`report UTF-16 ranges and control text: ${name}`, () => {
    assert.deepEqual(plan(report.pages, report.sensitiveWords), report.expected)
    const result = expectedPages(report)
    report.controls.forEach((lines, index) => {
      for (const line of lines) assert.ok(result[index].includes(line), line)
    })
  })
}

test('only explicit dictionary entries apply and each call starts fresh', () => {
  const original = ['Smith, Jones, SMITH, 123456']
  const automatic = [[1, 21, 27, 'number', 'number_1']]
  assert.deepEqual(plan(original), automatic)
  assert.deepEqual(plan(original, ['Jones', 'Smith']), [
    [1, 0, 5, 'person', 'person_1'],
    [1, 7, 12, 'person', 'person_2'],
    [1, 14, 19, 'person', 'person_1'],
    ...automatic,
  ])
  assert.deepEqual(plan(original, ['Jones']), [[1, 7, 12, 'person', 'person_1'], ...automatic])
  assert.deepEqual(plan(original, []), automatic)
})

test('terms normalize to NFC and deduplicate before scanning, preserving accents and page positions', () => {
  const detect = createDictionaryDetector(['  E\u0301lodie\n MARTIN ', 'élodie Martin', '', ' \t\n'])
  assert.deepEqual(detect({ page: 3, text: '🧪 ÉLODIE\u00a0\nMartin, Elodie Martin' }), [
    { page: 3, start: 3, end: 17, type: 'person' },
  ])
})

test('letters, combining marks and numbers block either boundary, punctuation does not', () => {
  const text = 'Smithson Blacksmith 𐐀Smith SmithЖ ²Smith Smith١ \u0301Smith Smith\u0301'
  assert.deepEqual(plan([text], ['Smith']), [])
  assert.deepEqual(plan(['_Smith!'], ['smith']), [[1, 1, 6, 'person', 'person_1']])
})

test('pattern syntax in dictionary entries is literal', () => {
  const term = 'X.*+?^${}()|[]\\/Y'
  assert.deepEqual(plan([`XabcY, ${term}`], [term]), [[1, 7, 7 + term.length, 'person', 'person_1']])
})

test('lowercase expansion in a dictionary key does not alter the literal or its offsets', () => {
  const expected = [[1, 3, 7, 'person', 'person_1']]
  assert.deepEqual(plan(['🧪 İpek, Ipek'], ['İpek']), expected)
  assert.deepEqual(plan(['🧪 İpek, i\u0307pek'], ['i\u0307pek', 'İpek']), expected)
})

test('overlaps of one phrase with itself form a single range', () => {
  assert.deepEqual(plan(['A A A A'], ['A A']), [[1, 0, 7, 'person', 'person_1']])
})

test('dictionary chains bridge automatic ranges and retain the first automatic type', () => {
  const words = ['Code 123456', '123456 and', 'and 2024', 'Code']
  const text = 'Code 123456 and 2024-10-02'
  assert.deepEqual(plan([text, '654321, 2024-10-02', text], words), [
    [1, 0, 26, 'number', 'number_1'],
    [2, 0, 6, 'number', 'number_2'],
    [2, 8, 18, 'date', 'date_1'],
    [3, 0, 26, 'number', 'number_1'],
  ])
})

test('the full normalized value is the key, including its original whitespace', () => {
  assert.deepEqual(plan(['Jean Dupont, JEAN\nDupont, Jean  Dupont', 'JEAN DUPONT'], ['Jean Dupont']), [
    [1, 0, 11, 'person', 'person_1'],
    [1, 13, 24, 'person', 'person_2'],
    [1, 26, 38, 'person', 'person_3'],
    [2, 0, 11, 'person', 'person_1'],
  ])
})

test('the same key reuses its first label even when the automatic type changes', () => {
  // Three spaces invalidate the second phone, leaving its ID inside the dictionary term.
  assert.deepEqual(plan(['+1234567, +1234567   0, 654321'], ['+1234567']), [
    [1, 0, 8, 'phone', 'phone_1'],
    [1, 10, 18, 'number', 'phone_1'],
    [1, 24, 30, 'number', 'number_1'],
  ])
})

test('an immutable plan contains only ranges, types and labels in document order', () => {
  const pages = Object.freeze([
    { page: 2, text: 'OTHER@test.de, МЕЛЬНИК' },
    { page: 1, text: 'a@b.fr, Мельник' },
    { page: 3, text: 'МЕЛЬНИК, A@B.FR' },
  ])
  const actual = buildPlan(pages, ['Мельник'])
  assert.ok(Object.isFrozen(actual) && actual.every(Object.isFrozen))
  assert.deepEqual(actual, [
    { page: 1, start: 0, end: 6, type: 'email', placeholder: 'email_1' },
    { page: 1, start: 8, end: 15, type: 'person', placeholder: 'person_1' },
    { page: 2, start: 0, end: 13, type: 'email', placeholder: 'email_2' },
    { page: 2, start: 15, end: 22, type: 'person', placeholder: 'person_1' },
    { page: 3, start: 0, end: 7, type: 'person', placeholder: 'person_1' },
    { page: 3, start: 9, end: 15, type: 'email', placeholder: 'email_1' },
  ])
})
