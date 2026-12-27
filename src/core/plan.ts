import type { Match, PageText } from '../pdf.js'
import { detectAutomatic } from './detectors.js'
import { createDictionaryDetector } from './sensitive-words.js'

function resolveMatches(matches: Match[]): Match[] {
  // Stable sorting preserves detector priority for identical ranges.
  matches.sort((a, b) => a.start - b.start || b.end - a.end)

  const merged: Match[] = []
  let automaticEnd = 0
  for (const match of matches) {
    // Dictionary matches may widen a range but never suppress an automatic match.
    if (match.type !== 'person') {
      if (match.start < automaticEnd) continue
      automaticEnd = match.end
    }

    const previous = merged.at(-1)
    if (!previous || match.start >= previous.end) {
      merged.push(match)
    } else {
      merged[merged.length - 1] = {
        ...previous,
        end: Math.max(previous.end, match.end),
        type: previous.type === 'person' ? match.type : previous.type,
      }
    }
  }
  return merged
}

export function buildPlan(
  pages: readonly PageText[],
  sensitiveWords: readonly string[] = [],
): readonly Match[] {
  const detectWords = createDictionaryDetector(sensitiveWords)
  const plan: Match[] = []

  for (const { page, text } of [...pages].sort((a, b) => a.page - b.page)) {
    const input = { page, text: text.normalize('NFC') }
    const ranges = resolveMatches([...detectAutomatic(input), ...detectWords(input)])
    for (const range of ranges) plan.push(Object.freeze(range))
  }
  return Object.freeze(plan)
}
