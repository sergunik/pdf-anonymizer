import {
  anonymize, AnonymizeError,
  type AnonymizeErrorCode, type AnonymizeOptions, type AnonymizeResult,
} from '@bioreport/pdf-anonymizer'
import { anonymizePdf } from '../../dist/anonymize.js'
import { EmbedPdfAdapter } from '../../dist/embedpdf/read.js'
import type { Replacement } from '../../dist/pdf.js'

type Mode = 'read' | 'map' | 'file' | 'blob' | 'corrupt' | 'parallel' | 'eval'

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

async function unpack(original: Blob, { file, ...stats }: AnonymizeResult) {
  if (!(file instanceof Blob) || file === original || file.type !== 'application/pdf') {
    throw new Error('Expected a new PDF Blob')
  }
  return { stats, bytes: Array.from(new Uint8Array(await file.arrayBuffer())) }
}

async function probeWrite(original: Blob, mode: 'eval' | 'corrupt', sensitiveWords: string[], substitute?: number[]) {
  const adapter = new EmbedPdfAdapter()
  const write = adapter.write.bind(adapter)
  let plan: readonly Replacement[] = []
  adapter.write = async replacements => {
    plan = replacements
    const bytes = await write(plan)
    if (mode === 'eval') return bytes
    return substitute ? new Uint8Array(substitute) : bytes.slice(0, -40)
  }
  const start = performance.now()
  const result = await anonymizePdf(original, adapter, { sensitiveWords })
  const ms = performance.now() - start
  return { plan, ms, ...await unpack(original, result) }
}

async function probe(input: number[], mode: Mode, dictionaries: string[][] = [[]], substitute?: number[]) {
  const file = new File([new Uint8Array(input)], 'private.pdf', { type: 'application/pdf' })
  const original = mode === 'blob' ? file.slice() : file
  try {
    if (mode === 'read') return (await readPdf(input)).pages
    if (mode === 'map') return await readPdf(input, true)
    if (mode === 'corrupt' || mode === 'eval') {
      return await probeWrite(original, mode, dictionaries[0], substitute)
    }

    async function processFile(sensitiveWords: string[]) {
      const options: AnonymizeOptions = { sensitiveWords }
      const result: AnonymizeResult = sensitiveWords.length
        ? await anonymize(original, options)
        : await anonymize(original)
      const { bytes, stats } = await unpack(original, result)
      const { pages } = await readPdf(bytes)
      return { stats, text: pages.map(page => page.text), bytes }
    }
    if (mode === 'parallel') return await Promise.all(dictionaries.map(processFile))
    const results = []
    for (const words of dictionaries) results.push(await processFile(words))
    return results
  } catch (error) {
    if (!(error instanceof AnonymizeError)) throw error
    const code: AnonymizeErrorCode = error.code
    return { code, message: error.message, hasFile: 'file' in error, hasCause: 'cause' in error }
  } finally {
    const current = new Uint8Array(await original.arrayBuffer())
    if (current.length !== input.length || current.some((byte, i) => byte !== input[i])) {
      throw new Error('Original PDF changed')
    }
  }
}

Object.assign(window, { probe })
