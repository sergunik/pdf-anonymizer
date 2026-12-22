import type { Match, PageText } from '../pdf.js'

const word = String.raw`[\p{L}\p{M}\p{N}]`

export function createDictionaryDetector(sensitiveWords: readonly string[]) {
  const patterns = new Map<string, RegExp>()
  for (const value of sensitiveWords) {
    const term = value.normalize('NFC').replace(/\p{White_Space}+/gu, ' ').trim()
    if (!term) continue

    const literal = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll(' ', '\\p{White_Space}+')
    // A lookahead also finds the second occurrence of "A A" in "A A A".
    const pattern = new RegExp(`(?<!${word})(?=(${literal})(?!${word}))`, 'giu')
    // Lowercasing can expand a character, so only use it for the key.
    patterns.set(term.toLowerCase(), pattern)
  }

  return ({ page, text }: PageText): Match[] => {
    const matches: Match[] = []
    for (const pattern of patterns.values()) {
      for (const match of text.matchAll(pattern)) {
        const start = match.index
        matches.push({ page, start, end: start + match[1]!.length, type: 'person' })
      }
    }
    return matches
  }
}
