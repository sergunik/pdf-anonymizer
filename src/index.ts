import { withPdf, type AnonymizeOptions, type AnonymizeResult } from './anonymize.js'
import { EmbedPdfReader } from './embedpdf/read.js'
import { AnonymizeError } from './errors.js'

export type { AnonymizeOptions, AnonymizeResult }
export { AnonymizeError, type AnonymizeErrorCode } from './errors.js'

export function anonymize(
  file: File | Blob,
  options?: AnonymizeOptions,
): Promise<AnonymizeResult> {
  return withPdf(file, new EmbedPdfReader(), async () => {
    // Until writing and verification are implemented, never return the input as a result.
    throw new AnonymizeError('UNSUPPORTED_PDF')
  })
}
