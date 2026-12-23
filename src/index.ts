import { anonymizePdf, type AnonymizeOptions, type AnonymizeResult } from './anonymize.js'
import { EmbedPdfAdapter } from './embedpdf/read.js'

export type { AnonymizeOptions, AnonymizeResult }
export { AnonymizeError, type AnonymizeErrorCode } from './errors.js'

export function anonymize(
  file: File | Blob,
  options?: AnonymizeOptions,
): Promise<AnonymizeResult> {
  return anonymizePdf(file, new EmbedPdfAdapter(), options)
}
