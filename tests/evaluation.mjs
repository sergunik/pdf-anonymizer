import { expectedPages } from './fixtures/reports.mjs'

export function compact(text) {
  return text.normalize('NFC').replace(/\s+/g, ' ').trim().replace(/ ,/g, ',')
}

export function evaluate(report, plan, stats, pages) {
  const counts = { missed: 0, extra: 0, wrong: 0, controls: 0, stats: 0 }
  const remaining = [...plan]
  for (const [page, start, end, type] of report.expected) {
    const i = remaining.findIndex(item => item.page === page && item.start === start && item.end === end)
    if (i === -1) {
      counts.missed++
      continue
    }
    const [match] = remaining.splice(i, 1)
    if (match.type !== type) counts.wrong++
  }
  counts.extra = remaining.length

  const expected = expectedPages(report)
  for (let i = 0; i < Math.max(expected.length, pages.length); i++) {
    if (compact(pages[i] ?? '') !== compact(expected[i] ?? '')) counts.controls++
  }
  if (stats.pages !== expected.length || stats.pages !== pages.length ||
    stats.redactions !== report.expected.length || stats.redactions !== plan.length) {
    counts.stats++
  }
  return counts
}
