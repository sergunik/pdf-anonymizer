import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluate } from './evaluation.mjs'
import { expectedPages, reports } from './fixtures/reports.mjs'

function expectedPlan(report) {
  return report.expected.map(([page, start, end, type, placeholder]) => ({ page, start, end, type, placeholder }))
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

test('evaluation checks page numbers even for identical repeated labels', () => {
  const uk = reports.uk
  const wrongPage = expectedPlan(uk).map(entry => ({ ...entry, page: 1 }))
  const text = ['Пацієнт: person_1 Телефон: phone_1 Глюкоза 5,2 ммоль/л person_1', 'Пацієнт: Гемоглобін 135 г/л']
  const counts = evaluate(uk, wrongPage, { pages: 2, redactions: 3 }, text)
  assert.deepEqual(counts, { ...clean, missed: 1, extra: 1 })
})

test('evaluation checks types, numbering and extracted labels separately', () => {
  const wrong = [{ ...plan[0], type: 'person' }, { ...plan[1], placeholder: 'number_2' }]
  assert.deepEqual(evaluate(report, wrong, stats, [pages[0].replace('number_1', 'number_2')]), { ...clean, wrong: 2 })
  assert.deepEqual(evaluate(report, plan, stats, [pages[0].replace('number_1', 'number_2')]), { ...clean, wrong: 1 })
  assert.deepEqual(evaluate(report, plan, stats, [pages[0].replace('Email: email_1', 'email_1 Email:')]), { ...clean, wrong: 1 })
})

test('evaluation reports changes to controls and inconsistent statistics', () => {
  const changed = [pages[0].replace('5.2', '5.3')]
  assert.deepEqual(evaluate(report, plan, { ...stats, redactions: 1 }, changed), { ...clean, controls: 1, stats: 1 })
})

test('a lost first label does not change the classification of the second', () => {
  const missing = [pages[0].replace('email_1', '')]
  assert.deepEqual(evaluate(report, plan, stats, missing), { ...clean, missed: 1, stats: 1 })
})

test('evaluation accepts the approved reports including decomposed accents', () => {
  for (const item of Object.values(reports)) {
    const entries = expectedPlan(item)
    const actual = { pages: item.pages.length, redactions: entries.length }
    assert.deepEqual(evaluate(item, entries, actual, expectedPages(item)), clean)
  }
})
