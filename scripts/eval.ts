import { extractPages } from '../tests/browser/poppler.mjs'
import { withBrowser } from '../tests/browser/session.mjs'
import { evaluate } from '../tests/evaluation.mjs'
import { reportPdf } from '../tests/fixtures/pdf.mjs'
import { reports } from '../tests/fixtures/reports.mjs'

type Counts = ReturnType<typeof evaluate>

const languages = new Map<string, Counts>()
const documents = []

await withBrowser(async probe => {
  for (const [name, report] of Object.entries(reports)) {
    const { language } = report
    const input = await reportPdf(report.pages)
    const result = await probe(input, 'eval', [report.sensitiveWords])
    if (result.code) {
      console.error(name, result.code)
      process.exitCode = 1
      continue
    }
    const output = Buffer.from(result.bytes)
    const counts = evaluate(report, result.plan, result.stats, extractPages(output))
    documents.push({
      name, language, ...counts, redactions: result.stats.redactions,
      ms: Math.round(result.ms), inputBytes: input.length, outputBytes: output.length,
    })
    const total = languages.get(language) ?? { missed: 0, extra: 0, wrong: 0, controls: 0, stats: 0 }
    for (const key of Object.keys(counts) as (keyof Counts)[]) total[key] += counts[key]
    languages.set(language, total)
    if (Object.values(counts).some(value => value > 0)) process.exitCode = 1
  }
})
console.table(documents)
console.table(Object.fromEntries(languages))
