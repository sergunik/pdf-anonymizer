import { AnonymizeError, type AnonymizeErrorCode } from './errors.js'
import type { PageText, PdfReader } from './pdf.js'

export interface AnonymizeOptions {
  sensitiveWords?: readonly string[]
}

export interface AnonymizeResult {
  file: Blob
  redactions: number
  pages: number
  warnings: string[]
}

export async function withPdf<T>(
  file: File | Blob,
  reader: PdfReader,
  process: (pages: readonly PageText[]) => Promise<T>,
): Promise<T> {
  let fallback: AnonymizeErrorCode = 'INVALID_PDF'
  let failed = false
  try {
    await reader.open(new Uint8Array(await file.arrayBuffer()))
    fallback = 'UNSUPPORTED_PDF'
    const pages = await reader.read()
    return await process(pages)
  } catch (error) {
    failed = true
    throw error instanceof AnonymizeError ? error : new AnonymizeError(fallback)
  } finally {
    try {
      await reader.close()
    } catch {
      if (!failed) throw new AnonymizeError('UNSUPPORTED_PDF')
    }
  }
}
