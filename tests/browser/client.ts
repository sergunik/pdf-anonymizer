import {
  anonymize, AnonymizeError,
  type AnonymizeErrorCode, type AnonymizeOptions, type AnonymizeResult,
} from '@bioreport/pdf-anonymizer'
import { withPdf } from '../../dist/anonymize.js'
import { EmbedPdfReader } from '../../dist/embedpdf/read.js'

async function probe(input: number[], mode: 'read' | 'map' | 'file' | 'blob') {
  const file = new File([new Uint8Array(input)], 'private.pdf', { type: 'application/pdf' })
  try {
    if (mode === 'read' || mode === 'map') {
      const reader = new EmbedPdfReader()
      return await withPdf(file, reader, async pages => {
        if (mode === 'read') return pages
        return {
          pages,
          first: reader.characters(1, 0, 1),
          rest: reader.characters(1, 1, pages[0].text.length),
        }
      })
    }
    const options: AnonymizeOptions = { sensitiveWords: ['Private'] as const }
    const result: AnonymizeResult = mode === 'file'
      ? await anonymize(file, options)
      : await anonymize(file.slice())
    return result
  } catch (error) {
    if (!(error instanceof AnonymizeError)) throw error
    const code: AnonymizeErrorCode = error.code
    return { code, message: error.message, hasFile: 'file' in error }
  } finally {
    const current = new Uint8Array(await file.arrayBuffer())
    if (current.length !== input.length || current.some((byte, i) => byte !== input[i])) {
      throw new Error('Original PDF changed')
    }
  }
}

Object.assign(window, { probe })
