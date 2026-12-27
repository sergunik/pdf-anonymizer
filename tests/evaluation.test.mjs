import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluate } from './evaluation.mjs'
import { expectedPages, reports } from './fixtures/reports.mjs'

function expectedPlan(report) {
  return report.expected.map(([page, start, end, type]) => ({ page, start, end, type }))
}

const report = reports.en
const plan = expectedPlan(report)
const stats = { pages: 1, redactions: 2 }
const pages = expectedPages(report)
const clean = { missed: 0, extra: 0, wrong: 0, controls: 0, stats: 0 }

test('evaluation separates a missed span and an extra span at the same total', () => {
  const shifted = [plan[0], { ...plan[1], start: plan[1].start + 1 }]
  assert.deepEqual(evaluate(report, shifted, stats, pages), { ...clean, missed: 1, extra: 1 })
})

test('evaluation checks page numbers even for repeated values', () => {
  const uk = reports.uk
  const wrongPage = expectedPlan(uk).map(entry => ({ ...entry, page: 1 }))
  const text = expectedPages(uk)
  const counts = evaluate(uk, wrongPage, { pages: 2, redactions: 3 }, text)
  assert.deepEqual(counts, { ...clean, missed: 1, extra: 1 })
})

test('evaluation checks types and detects retained original text', () => {
  const wrong = [{ ...plan[0], type: 'person' }, plan[1]]
  assert.deepEqual(evaluate(report, wrong, stats, pages), { ...clean, wrong: 1 })
  assert.deepEqual(evaluate(report, plan, stats, report.pages), { ...clean, controls: 1 })
})

test('evaluation reports changes to controls and inconsistent statistics', () => {
  const changed = [pages[0].replace('5.2', '5.3')]
  assert.deepEqual(evaluate(report, plan, { ...stats, redactions: 1 }, changed), { ...clean, controls: 1, stats: 1 })
})

test('evaluation accepts the approved reports including decomposed accents', () => {
  for (const item of Object.values(reports)) {
    const entries = expectedPlan(item)
    const actual = { pages: item.pages.length, redactions: entries.length }
    assert.deepEqual(evaluate(item, entries, actual, expectedPages(item)), clean)
  }
})
