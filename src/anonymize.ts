import { buildPlan } from './core/plan.js'
import { AnonymizeError, type AnonymizeErrorCode } from './errors.js'
import type { PdfAdapter } from './pdf.js'

export interface AnonymizeOptions {
  sensitiveWords?: readonly string[]
}

export interface AnonymizeResult {
  file: Blob
  redactions: number
  pages: number
  warnings: string[]
}

export async function anonymizePdf(
  file: File | Blob,
  adapter: PdfAdapter,
  options?: AnonymizeOptions,
): Promise<AnonymizeResult> {
  let fallback: AnonymizeErrorCode = 'INVALID_PDF'
  let failed = false
  try {
    await adapter.open(new Uint8Array(await file.arrayBuffer()))
    fallback = 'UNSUPPORTED_PDF'
    const pages = await adapter.read()
    const plan = buildPlan(pages, options?.sensitiveWords)
    const bytes = await adapter.write(plan)
    fallback = 'VERIFICATION_FAILED'
    await adapter.verify(bytes, plan)

    const warnings = ['VISUAL_CODES_NOT_CHECKED']
    if (!plan.length) warnings.unshift('NO_MATCHES')
    return {
      file: new Blob([bytes], { type: 'application/pdf' }),
      redactions: plan.length,
      pages: pages.length,
      warnings,
    }
  } catch (error) {
    failed = true
    if (fallback !== 'VERIFICATION_FAILED' && error instanceof AnonymizeError) throw error
    throw new AnonymizeError(fallback)
  } finally {
    try {
      await adapter.close()
    } catch {
      if (!failed) throw new AnonymizeError('UNSUPPORTED_PDF')
    }
  }
}
