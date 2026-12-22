import { EngineError, localEngine, type DocumentHandle } from '@embedpdf/engine/portable'
import { AnonymizeError, requireSupported } from '../errors.js'
import type { PageText, PdfReader } from '../pdf.js'
import { inspectInput } from './structure.js'
import { mapPageText } from './text.js'

type CharacterMap = (start: number, end: number) => number[]

export class EmbedPdfReader implements PdfReader {
  private engine?: ReturnType<typeof localEngine>
  private document?: DocumentHandle
  private pageCount = 0
  private characterMaps: CharacterMap[] = []

  characters(page: number, start: number, end: number): number[] {
    const characters = this.characterMaps[page - 1]
    requireSupported(characters !== undefined)
    return characters(start, end)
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
    this.characterMaps = []
    for (const [index, layout] of pages.entries()) {
      const { width, height } = layout.size
      requireSupported(layout.index === index)
      requireSupported([width, height].every(value => Number.isFinite(value) && value > 0))
      const service = this.document.page(layout.ref).text
      const { text, characters } = mapPageText(await service.get(), await service.layout(), layout.size)
      this.characterMaps.push(characters)
      result.push({ page: index + 1, text })
    }
    return result
  }

  async close(): Promise<void> {
    this.characterMaps = []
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
