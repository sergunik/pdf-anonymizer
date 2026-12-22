import { EngineError, localEngine, type DocumentHandle, type PageLayout } from '@embedpdf/engine/portable'
import { AnonymizeError, requireSupported } from '../errors.js'
import type { PageText, PdfReader } from '../pdf.js'
import { inspectInput } from './structure.js'
import { mapPageText } from './text.js'

interface MappedPage {
  layout: PageLayout
  characters(start: number, end: number): number[]
}

export class EmbedPdfReader implements PdfReader {
  private engine?: ReturnType<typeof localEngine>
  private document?: DocumentHandle
  private pageCount = 0
  private mappedPages: MappedPage[] = []

  characters(page: number, start: number, end: number): number[] {
    const mapped = this.mappedPages[page - 1]
    requireSupported(mapped !== undefined)
    return mapped.characters(start, end)
  }

  async open(bytes: Uint8Array<ArrayBuffer>): Promise<void> {
    this.pageCount = await inspectInput(bytes)
    this.engine = localEngine({ defaultFallbackFonts: false })
    try {
      this.document = await this.engine.open({ kind: 'bytes', bytes })
    } catch (error) {
      if (EngineError.is(error, 'DocOpenFailed')) throw new AnonymizeError('INVALID_PDF')
      throw new AnonymizeError('UNSUPPORTED_PDF')
    }
  }

  async read(): Promise<PageText[]> {
    if (!this.document) throw new AnonymizeError('INVALID_PDF')
    const { pages } = await this.document.pages.list()
    if (pages.length !== this.pageCount) throw new AnonymizeError('INVALID_PDF')
    const result: PageText[] = []
    this.mappedPages = []
    for (const [index, layout] of pages.entries()) {
      const { width, height } = layout.size
      requireSupported(layout.index === index)
      requireSupported([width, height].every(value => Number.isFinite(value) && value > 0))
      const service = this.document.page(layout.ref).text
      const { text, characters } = mapPageText(await service.get(), await service.layout(), layout.size)
      this.mappedPages.push({ layout, characters })
      result.push({ page: index + 1, text })
    }
    return result
  }

  async close(): Promise<void> {
    this.mappedPages = []
    try {
      await this.document?.close()
    } finally {
      this.document = undefined
      const engine = this.engine
      this.engine = undefined
      await engine?.destroy()
    }
  }
}
