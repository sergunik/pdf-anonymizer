import assert from 'node:assert/strict'
import test from 'node:test'
import { buildPlan } from '../dist/core/plan.js'
import { cases } from './fixtures/bioreport.mjs'

function byteRanges({ pages, sensitiveWords }) {
  const input = pages.map((text, index) => ({ page: index + 1, text: text.normalize('NFC') }))
  const starts = []
  let offset = 0
  for (const { text } of input) {
    starts.push(offset)
    offset += Buffer.byteLength(text) + 1 // PHP separates pages with a form feed.
  }

  return buildPlan(input, sensitiveWords).map(({ page, start, end, type, placeholder }) => {
    const byte = index => starts[page - 1] + Buffer.byteLength(input[page - 1].text.slice(0, index))
    return [byte(start), byte(end), type, placeholder]
  })
}

test('browser labels use lowercase and number_N for ID_N while retaining every occurrence', () => {
  const input = cases['repeated-ids']
  assert.deepEqual(input.php.map(range => range[3]), ['ID_1', 'ID_2', 'ID_1'])
  assert.deepEqual(byteRanges(input).map(range => range[3]), ['number_1', 'number_2', 'number_1'])
})

for (const [name, input] of Object.entries(cases)) {
  const check = input.browser ? 'intentional difference from BioReport' : 'BioReport UTF-8 spans, types and numbering'
  test(`${check}: ${name}`, () => {
    const reference = input.php.map(([start, end, type, label]) =>
      [start, end, type, label.toLowerCase().replace(/^id_/, 'number_')])
    const actual = byteRanges(input)
    if (input.browser) assert.notDeepEqual(actual, reference)
    assert.deepEqual(actual, input.browser ?? reference)
  })
}
