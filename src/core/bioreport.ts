import type { Match, PageText } from '../pdf.js'

// PCRE2 10.44 includes nonspacing marks and connector punctuation in Unicode \w.
// Consume a failed local part once, without retrying every suffix of a long word.
const email = /[\p{L}\p{N}\p{Mn}\p{Pc}.+-]+(@[\p{L}\p{N}\p{Mn}\p{Pc}.-]+\.[a-z]{2,})?/giu
const phone = /\+?[\p{Nd}\p{White_Space}()-]{7,30}/gu
// PHP trim removes only ASCII whitespace from this candidate alphabet.
const phonePadding = /^[ \t\n\r\v]+|[ \t\n\r\v]+$/g
const id = /(?<!\p{Nd})\p{Nd}{6,20}(?!\p{Nd})/gu
const date = /\p{Nd}{1,2}[./-]\p{Nd}{1,2}[./-]\p{Nd}{4}|\p{Nd}{4}[./-]\p{Nd}{1,2}[./-]\p{Nd}{1,2}/gu
const wholeDate = new RegExp(`^(?:${date.source})$`, 'u')

function validPhone(value: string): boolean {
  const digits = value.match(/\p{Nd}/gu)?.length ?? 0
  if (digits < 7 || digits > 20 || /\p{White_Space}{3}/u.test(value) || wholeDate.test(value)) {
    return false
  }
  return value.startsWith('+') || (
    /^\p{Nd}+(?:[ ()-]{1,2}\p{Nd}+)+$/u.test(value) &&
    !/^\p{Nd}+ *- *\p{Nd}+$/u.test(value)
  )
}

export function detectBioReport({ page, text }: PageText): Match[] {
  const matches: Match[] = []
  function add(type: Match['type'], start: number, value: string) {
    matches.push({ page, start, end: start + value.length, type })
  }

  for (const match of text.matchAll(email)) {
    if (match[1]) add('email', match.index, match[0])
  }
  for (const match of text.matchAll(phone)) {
    const value = match[0].replace(phonePadding, '')
    if (validPhone(value)) add('phone', match.index + match[0].indexOf(value), value)
  }
  for (const match of text.matchAll(id)) add('id', match.index, match[0])
  for (const match of text.matchAll(date)) add('date', match.index, match[0])
  return matches
}
