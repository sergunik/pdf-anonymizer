import { EngineError, localEngine, type DocumentHandle } from '@embedpdf/engine/portable'
import { AnonymizeError, requireSupported } from '../errors.js'
import type { PageText, PdfAdapter, Replacement } from '../pdf.js'
import { inspectInput, inspectOutput } from './structure.js'
import { mapPageText, type SourcePage } from './text.js'
import { clearInfo, writePages, type PageCheck } from './write.js'
import { verifyPages } from './verify.js'

export class EmbedPdfAdapter implements PdfAdapter {
  private engine?: ReturnType<typeof localEngine>
  private document?: DocumentHandle
  private pageCount = 0
  private sources: SourcePage[] = []
  private checks: PageCheck[] = []

  characters(page: number, start: number, end: number): number[] {
    const source = this.sources[page - 1]
    requireSupported(source !== undefined)
    return source.characters(start, end)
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
    this.sources = []
    for (const [index, layout] of pages.entries()) {
      const { width, height } = layout.size
      requireSupported(layout.index === index)
      requireSupported([width, height].every(value => Number.isFinite(value) && value > 0))
      const service = this.document.page(layout.ref).text
      const snapshot = await service.get()
      const { text, characters } = mapPageText(snapshot, await service.layout(), layout.size)
      this.sources.push({ layout, snapshot, characters })
      result.push({ page: index + 1, text })
    }
    return result
  }

  private async withCopy<T>(bytes: Uint8Array, action: (doc: DocumentHandle) => Promise<T>) {
    requireSupported(this.engine !== undefined)
    const copy = await this.engine.open({ kind: 'bytes', bytes })
    try {
      return await action(copy)
    } finally {
      await copy.close()
    }
  }

  async write(plan: readonly Replacement[]) {
    requireSupported(this.document !== undefined && this.sources.length === this.pageCount)
    this.checks = await writePages(this.document, this.sources, plan)
    const extracted = await this.document.pages.extract(this.sources.map(page => page.layout.ref))
    this.sources = []
    return this.withCopy(extracted, async copy => {
      // Extraction generates fresh creator and creation date fields.
      await clearInfo(copy)
      return (await copy.download({ mode: 'rewrite' })).slice()
    })
  }

  async verify(bytes: Uint8Array<ArrayBuffer>, plan: readonly Replacement[]) {
    await inspectOutput(bytes)
    // The worker takes ownership of the buffer. Keep the verified bytes for the Blob.
    await this.withCopy(bytes.slice(), copy => verifyPages(copy, this.checks, plan))
  }

  async close(): Promise<void> {
    this.sources = []
    this.checks = []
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
