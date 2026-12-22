import { PDFArray, PDFDict, PDFDocument, PDFName, PDFStream, type PDFObject } from 'pdf-lib'
import { AnonymizeError, requireSupported } from '../errors.js'

const metadata = PDFName.of('Metadata')

// Page extraction removes catalog and page XMP, but can copy it inside resources.
function checkMetadata(object: PDFObject, allowed: Set<PDFDict>): void {
  if (object instanceof PDFStream) checkMetadata(object.dict, allowed)
  if (object instanceof PDFArray) {
    for (const item of object.asArray()) checkMetadata(item, allowed)
  }
  if (object instanceof PDFDict) {
    requireSupported(!object.has(metadata) || allowed.has(object))
    for (const value of object.values()) checkMetadata(value, allowed)
  }
}

export async function inspectInput(bytes: Uint8Array): Promise<number> {
  const decoder = new TextDecoder()
  const header = decoder.decode(bytes.subarray(0, 8))
  const trailer = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(decoder.decode(bytes.subarray(-1024)))
  const offset = Number(trailer?.[1])
  // A cross-reference table starts with xref, a cross-reference stream with an object.
  if (!/^%PDF-\d\.\d$/.test(header) || !Number.isSafeInteger(offset)
    || !/^(?:xref\b|\d+\s+\d+\s+obj\b)/.test(decoder.decode(bytes.subarray(offset, offset + 64)))) {
    throw new AnonymizeError('INVALID_PDF')
  }
  const pdf = await PDFDocument.load(bytes, {
    ignoreEncryption: true,
    updateMetadata: false,
    throwOnInvalidObject: true,
  })
  requireSupported(!pdf.context.trailerInfo.Encrypt)
  const pages = pdf.getPages()
  if (!pages.length) throw new AnonymizeError('INVALID_PDF')
  const allowed = new Set<PDFDict>([pdf.catalog, ...pages.map(page => page.node)])
  for (const [, object] of pdf.context.enumerateIndirectObjects()) checkMetadata(object, allowed)
  return pages.length
}
