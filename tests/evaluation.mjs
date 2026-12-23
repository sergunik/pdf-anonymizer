import { expectedPages } from './fixtures/reports.mjs'

export const labelPattern = /(?:email|phone|number|date|person)_\d+/g

export function compact(text) {
  return text.normalize('NFC').replace(/\s+/g, ' ').trim().replace(/ ,/g, ',')
}

export function evaluate(report, plan, stats, pages) {
  const counts = { missed: 0, extra: 0, wrong: 0, controls: 0, stats: 0 }
  const remaining = [...plan]
  for (const [page, start, end, type, placeholder] of report.expected) {
    const i = remaining.findIndex(item => item.page === page && item.start === start && item.end === end)
    if (i === -1) {
      counts.missed++
      continue
    }
    const [match] = remaining.splice(i, 1)
    if (match.type !== type || match.placeholder !== placeholder) counts.wrong++
  }
  counts.extra = remaining.length

  // Compare the actual labels with the writer's plan separately to avoid counting a detector error twice.
  const control = value => compact(value.replace(labelPattern, ''))
  const expected = expectedPages(report)
  let visible = 0
  for (let i = 0; i < Math.max(expected.length, pages.length); i++) {
    const text = pages[i] ?? ''
    const labels = text.match(labelPattern) ?? []
    visible += labels.length
    const planned = plan.filter(item => item.page === i + 1).map(item => item.placeholder)
    if (planned.length === labels.length) {
      counts.wrong += planned.filter((name, index) => name !== labels[index]).length
    } else {
      // A missing label should not shift all later comparisons on the page.
      const unmatched = [...labels]
      for (const name of planned) {
        const index = unmatched.indexOf(name)
        if (index !== -1) unmatched.splice(index, 1)
      }
      const extra = Math.max(0, labels.length - planned.length)
      counts.missed += Math.max(0, planned.length - labels.length)
      counts.extra += extra
      counts.wrong += unmatched.length - extra
    }
    const target = expected[i] ?? ''
    if (control(text) !== control(target)) counts.controls++
    else if (compact(text) !== compact(target) && labels.join() === (target.match(labelPattern) ?? []).join()) counts.wrong++
  }
  if (stats.pages !== expected.length || stats.pages !== pages.length ||
    stats.redactions !== report.expected.length || stats.redactions !== visible || stats.redactions !== plan.length) {
    counts.stats++
  }
  return counts
}
