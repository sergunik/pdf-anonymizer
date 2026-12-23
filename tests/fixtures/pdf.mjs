import { readFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'

const fontBytes = await readFile(new URL(import.meta.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf')))

export async function reportPdf(pages) {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  const font = await pdf.embedFont(fontBytes, { subset: true })
  for (const text of pages) {
    const page = pdf.addPage([540, 240])
    page.drawText(text, { x: 20, y: 205, size: 16, lineHeight: 28, font })
  }
  return pdf.save()
}
