export type AnonymizeErrorCode = 'INVALID_PDF' | 'UNSUPPORTED_PDF' | 'VERIFICATION_FAILED'

export class AnonymizeError extends Error {
  constructor(readonly code: AnonymizeErrorCode) {
    super(code)
    this.name = 'AnonymizeError'
  }
}

export function requireSupported(condition: boolean): asserts condition {
  if (!condition) throw new AnonymizeError('UNSUPPORTED_PDF')
}
