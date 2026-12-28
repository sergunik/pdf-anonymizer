import {
  PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, arrayAsString, decodePDFRawStream,
  numberToString, type PDFDocument, type PDFPage,
} from 'pdf-lib'
import { AnonymizeError, requireSupported } from '../errors.js'
import type { Match } from '../pdf.js'

// Avoid tokenizing pages that only use fill, invisible or clipping text.
const mayStrokeText = /[1256](?:\.0*)?(?:[\s\0]|%[^\r\n]*[\r\n])+Tr\b/

// Strings can contain arbitrary bytes, escaped parentheses and nested strings.
function endOfString(content: string, start: number) {
  let depth = 1
  for (let i = start; i < content.length; i++) {
    if (content[i] === '\\') i++
    else if (content[i] === '(') depth++
    else if (content[i] === ')' && --depth === 0) return i + 1
  }
  throw new AnonymizeError('UNSUPPORTED_PDF')
}

function* operators(content: string) {
  const tokens = /%[^\r\n]*|<<|>>|<[^>]*>|\(|\[|\]|\/?[^\0\t\n\f\r ()<>[\]{}/%]+/g
  let depth = 0
  let start = 0
  let args: string[] = []
  let match
  while ((match = tokens.exec(content))) {
    const token = match[0]
    if (token === '(') tokens.lastIndex = endOfString(content, tokens.lastIndex)
    else if (token === '[' || token === '<<') depth++
    else if (token === ']' || token === '>>') depth--
    else if (depth || token.startsWith('%') || token.startsWith('<')) continue
    else if (/^[+\d./-]/.test(token)) args.push(token)
    else {
      // Inline images contain binary data with no reliable token boundaries.
      requireSupported(token !== 'BI')
      yield { token, args, start, end: tokens.lastIndex }
      start = tokens.lastIndex
      args = []
    }
  }
}

function strokeWidth(page: PDFPage, name: string) {
  const states = page.node.Resources()?.lookupMaybe(PDFName.ExtGState, PDFDict)
  const state = states?.lookupMaybe(PDFName.of(name.slice(1)), PDFDict)
  return state?.lookupMaybe(PDFName.of('LW'), PDFNumber)?.asNumber()
}

// Only a uniform scale, possibly rotated or reflected, has a single equivalent pen width.
function scaleOf(args: string[]) {
  const a = Number(args[0])
  const b = Number(args[1])
  const c = Number(args[2])
  const d = Number(args[3])
  if ((a === d && b === -c) || (a === -d && b === c)) return Math.hypot(a, b)
  return NaN
}

function adjustStrokes(page: PDFPage, content: string) {
  let state = { scale: 1, width: 1, mode: 0 }
  const stack = []
  let offset = 0
  const parts = []
  for (const { token, args, start, end } of operators(content)) {
    switch (token) {
      case 'q':
        stack.push({ ...state })
        break
      case 'Q':
        state = stack.pop() ?? state
        break
      case 'cm':
        state.scale *= scaleOf(args)
        break
      case 'gs':
        state.width = strokeWidth(page, args[0]!) ?? state.width
        break
      case 'w':
        state.width = Number(args[0])
        break
      case 'Tr':
        state.mode = Number(args[0])
        break
      case 'Tj':
      case 'TJ':
      case "'":
      case '"': {
        const { scale, width, mode } = state
        if (![1, 2, 5, 6].includes(mode) || scale === 1 || width === 0) break
        requireSupported(Number.isFinite(width * scale) && width * scale > 0)
        // PDFium folds the page scale into the text matrix but copies w unscaled.
        // Restore the original width immediately so subsequent paths keep their stroke.
        parts.push(content.slice(offset, start), ` ${numberToString(width * scale)} w `,
          content.slice(start, end), ` ${numberToString(width)} w `)
        offset = end
        break
      }
    }
  }
  if (offset) return parts.join('') + content.slice(offset)
}

export async function prepareStrokes(pdf: PDFDocument, plan: readonly Match[]) {
  let changed = false
  for (const pageNumber of new Set(plan.map(match => match.page))) {
    const page = pdf.getPage(pageNumber - 1)
    const contents = page.node.Contents()
    const streams = contents instanceof PDFArray ? contents.asArray() : [contents]
    const content = streams.map(ref => {
      const stream = pdf.context.lookup(ref)
      requireSupported(stream instanceof PDFRawStream)
      return arrayAsString(decodePDFRawStream(stream).decode())
    }).join('\n')
    if (!content.includes('cm') || !mayStrokeText.test(content)) continue
    const adjusted = adjustStrokes(page, content)
    if (!adjusted) continue
    page.node.set(PDFName.Contents, pdf.context.register(pdf.context.flateStream(adjusted)))
    changed = true
  }
  if (changed) return pdf.save({ useObjectStreams: false, updateFieldAppearances: false })
}
