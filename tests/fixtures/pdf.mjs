import { readFile } from 'node:fs/promises'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'

const fontBytes = await readFile(new URL(import.meta.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf')))
const metrics = fontkit.create(fontBytes)
const layout = { x: 20, y: 205, size: 16, lineHeight: 28 }

export async function reportPdf(pages) {
  const pdf = await PDFDocument.create()
  // Keep compressed metadata the same size across evaluation runs.
  pdf.setCreationDate(new Date(0))
  pdf.setModificationDate(new Date(0))
  pdf.registerFontkit(fontkit)
  const font = await pdf.embedFont(fontBytes, { subset: true })
  for (const text of pages) {
    const page = pdf.addPage([540, 240])
    page.drawText(text, { ...layout, font })
  }
  return pdf.save()
}

function xAfter(text) {
  const widths = metrics.layout(text).glyphs.map(g => Math.floor(g.advanceWidth * 1000 / metrics.unitsPerEm))
  return layout.x + widths.reduce((sum, width) => sum + width, 0) * layout.size / 1000
}

// Visual oracle only. Paint the expected spans on the original and draw labels without clipping.
export async function reportReference(input, report) {
  const pdf = await PDFDocument.load(input)
  const helvetica = await pdf.embedFont(StandardFonts.Helvetica)
  const regions = report.pages.map(() => [])
  for (const [page, start, end, , label] of report.expected) {
    const source = report.pages[page - 1]
    const text = source.normalize('NFC')
    const lines = text.slice(0, start).split('\n')
    const target = pdf.getPage(page - 1)
    let baseline = layout.y - layout.lineHeight * (lines.length - 1)
    for (const [index, part] of text.slice(start, end).split('\n').entries()) {
      const prefix = index === 0 ? lines.at(-1) : ''
      const x = xAfter(prefix)
      const rect = { x: x - 0.5, y: baseline - 6, width: xAfter(prefix + part) - x + 1, height: 22 }
      regions[page - 1].push(rect)
      target.drawRectangle({ ...rect, color: rgb(1, 1, 1) })
      if (index === 0) {
        // The precomposed capital É raises the top of the first line by 0.208 pt.
        const y = baseline + (source[start] === 'É' ? 5.606 : 5.398)
        target.drawText(label, { x, y, size: 10, font: helvetica })
      }
      baseline -= layout.lineHeight
    }
  }
  return { reference: await pdf.save(), regions }
}
