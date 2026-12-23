import { PDFArray, PDFDict, PDFDocument, PDFName, PDFStream, type PDFObject } from 'pdf-lib'
import { AnonymizeError, requireSupported } from '../errors.js'

const removedTypes = ['Metadata', 'Annot', 'Filespec', 'EmbeddedFile', 'Outlines'].map(name => PDFName.of(name))
const removedKeys = ['Metadata', 'PieceInfo', 'AF', 'EmbeddedFiles', 'AcroForm', 'Outlines', 'AA', 'Thumb']
  .map(key => PDFName.of(key))

// Indirect references are visited once by enumerateIndirectObjects.
function* dictionaries(object: PDFDocument | PDFObject): Generator<PDFDict> {
  if (object instanceof PDFDocument) {
    for (const [, value] of object.context.enumerateIndirectObjects()) yield* dictionaries(value)
  } else if (object instanceof PDFStream) {
    yield* dictionaries(object.dict)
  } else if (object instanceof PDFArray) {
    for (const item of object.asArray()) yield* dictionaries(item)
  } else if (object instanceof PDFDict) {
    yield object
    for (const value of object.values()) yield* dictionaries(value)
  }
}

async function load(bytes: Uint8Array) {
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
  return { pdf, pages, offset }
}

export async function inspectInput(bytes: Uint8Array): Promise<number> {
  const { pdf, pages } = await load(bytes)
  // Extraction drops catalog and page XMP, but can copy metadata inside resources.
  const allowed = new Set<PDFDict>([pdf.catalog, ...pages.map(page => page.node)])
  for (const dict of dictionaries(pdf)) {
    requireSupported(!dict.has(PDFName.of('Metadata')) || allowed.has(dict))
    requireSupported(!dict.has(PDFName.of('PieceInfo')))
  }
  return pages.length
}

export async function inspectOutput(bytes: Uint8Array): Promise<void> {
  const { pdf, pages, offset } = await load(bytes)
  const xref = new TextDecoder().decode(bytes.subarray(offset))
  requireSupported(xref.startsWith('xref') && !/\/Prev\b/.test(xref))
  const info = pdf.context.trailerInfo.Info
  if (info) requireSupported(pdf.context.lookup(info, PDFDict).keys().length === 0)
  requireSupported(!pdf.catalog.has(PDFName.of('Names')))
  for (const page of pages) {
    const annotations = page.node.Annots()
    requireSupported(!annotations || annotations.size() === 0)
  }
  for (const dict of dictionaries(pdf)) {
    const type = dict.lookup(PDFName.of('Type'))
    requireSupported(!removedTypes.some(name => name === type))
    requireSupported(!removedKeys.some(key => dict.has(key)))
  }
}
