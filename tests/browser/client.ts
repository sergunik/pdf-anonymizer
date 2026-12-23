import {
  anonymize, AnonymizeError,
  type AnonymizeErrorCode, type AnonymizeOptions, type AnonymizeResult,
} from '@bioreport/pdf-anonymizer'
import { anonymizePdf } from '../../dist/anonymize.js'
import { EmbedPdfAdapter } from '../../dist/embedpdf/read.js'

type Mode = 'read' | 'map' | 'file' | 'blob' | 'corrupt' | 'substitute'

async function readPdf(input: number[], map = false) {
  const reader = new EmbedPdfAdapter()
  try {
    await reader.open(new Uint8Array(input))
    const pages = await reader.read()
    if (!map) return { pages }
    return {
      pages,
      first: reader.characters(1, 0, 1),
      rest: reader.characters(1, 1, pages[0].text.length),
    }
  } finally {
    await reader.close()
  }
}

async function probe(input: number[], mode: Mode, dictionaries: string[][] = [[]], substitute?: number[]) {
  const file = new File([new Uint8Array(input)], 'private.pdf', { type: 'application/pdf' })
  const original = mode === 'blob' ? file.slice() : file
  try {
    if (mode === 'read') return (await readPdf(input)).pages
    if (mode === 'map') return await readPdf(input, true)
    if (mode === 'corrupt' || mode === 'substitute') {
      const adapter = new EmbedPdfAdapter()
      const write = adapter.write.bind(adapter)
      adapter.write = async plan => {
        const bytes = await write(plan)
        return substitute ? new Uint8Array(substitute) : bytes.slice(0, -40)
      }
      return await anonymizePdf(original, adapter, { sensitiveWords: dictionaries[0] })
    }

    const results = []
    for (const sensitiveWords of dictionaries) {
      const options: AnonymizeOptions = { sensitiveWords }
      const result: AnonymizeResult = sensitiveWords.length
        ? await anonymize(original, options)
        : await anonymize(original)
      if (!(result.file instanceof Blob) || result.file === original || result.file.type !== 'application/pdf') {
        throw new Error('Expected a new PDF Blob')
      }
      const { file: copy, ...stats } = result
      const bytes = Array.from(new Uint8Array(await copy.arrayBuffer()))
      const { pages } = await readPdf(bytes)
      results.push({ stats, text: pages.map(page => page.text), bytes })
    }
    return results
  } catch (error) {
    if (!(error instanceof AnonymizeError)) throw error
    const code: AnonymizeErrorCode = error.code
    return { code, message: error.message, hasFile: 'file' in error }
  } finally {
    const current = new Uint8Array(await original.arrayBuffer())
    if (current.length !== input.length || current.some((byte, i) => byte !== input[i])) {
      throw new Error('Original PDF changed')
    }
  }
}

Object.assign(window, { probe })
