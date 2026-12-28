import { standardFontMetrics } from '@embedpdf/core-fonts'

const metrics = standardFontMetrics('helvetica')

export const controls = ['Patient:', 'Glucose 5.2 mmol/L', 'Calcium 2.30 mmol/L']

const patient = { words: ['Alexandra'], widths: [88] }
const small = { widths: [36] }
const medium = { widths: [40] }

export const fontXmp = { ...patient, xmp: 'font' }
export const multiline = { name: 'multiline', words: ['Alexandra', 'Silverstone'], widths: [88, 88] }

export const cleanupCases = [
  multiline,
  { name: 'narrow', words: ['Jo'], widths: [18] },
  { name: 'second-line', words: ['Jo', 'Silverstone'], widths: [18, 88] },
  { name: 'rotated', ...patient, rotation: 90 },
  { name: 'scaled text strokes', ...patient, stroked: true },
  { name: 'scaled text strokes without matches', words: [], widths: [], stroked: true },
  { name: 'history', ...patient, history: true },
  { name: 'xmp', ...patient, xmp: 'catalog' },
  { name: 'page-xmp', ...patient, xmp: 'page' },
  { name: 'no-match', words: [], widths: [], xmp: 'catalog', history: true },
  { name: 'small', ...small, words: ['James'] },
  { name: 'medium', ...medium, words: ['Sandra'] },
  { name: 'small-overlap', ...small, words: ['Rachel'], touchesBorder: true },
  { name: 'medium-overlap', ...medium, words: ['Jessica'], touchesBorder: true },
]

const stream = (data, attributes = '') =>
  `<< ${attributes} /Length ${data.length} >>\nstream\n${data}\nendstream`

// ASCII only, so offsets are byte offsets even for the incremental update.
export function fixture({ words, widths, rotation = 0, xmp, history, stroked }, reference = false) {
  const text = (x, y, value) => `BT /F1 12 Tf ${x} ${y} Td (${value}) Tj ET`
  // PDFium positions surviving text with cm instead of Td. Poppler rounds them differently.
  const control = reference && words.length
    ? (x, y, value) => `q 1 0 0 1 ${x} ${y} cm BT /F1 12 Tf (${value}) Tj ET Q`
    : text
  const values = words.map((word, i) => {
    const y = 80 - 24 * i
    if (!reference) return text(78, y, word)
    const width = [...word].reduce((sum, char) => sum + metrics.advance(char.charCodeAt(0)), 0)
    const rect = `78 ${y + metrics.descent * 0.012} ${width * 0.012} ${(metrics.ascent - metrics.descent) * 0.012} re`
    return `q ${rect} W n ${rect} f Q`
  })
  const content = [
    control(18, 80, controls[0]),
    stroked
      ? `q 3.6 w 2 Tr q .0451843 0 0 -.0451843 170 80 cm BT 134 0 0 -134 0 0 Tm /F1 1 Tf (${controls[1]}) Tj ET Q Q`
      : control(170, 80, controls[1]),
    stroked
      ? `q .5 0 0 .5 170 56 cm q .25 0 0 .25 0 0 cm BT /F1 64 Tf 1 Tr [(${controls[2]})] TJ ET Q Q`
      : control(170, 56, controls[2]),
    ...values,
    ...widths.map((width, i) => `74 ${74 - 24 * i} ${width + 4} 22 re S`),
  ].join('\n')
  const metadata = location => xmp === location ? '/Metadata 13 0 R' : ''
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R /Outlines 7 0 R /Names << /EmbeddedFiles << /Names [(file.txt) 9 0 R] >> >> ${metadata('catalog')} >>`,
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 320 120] /Rotate ${rotation} /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R /Annots [11 0 R 12 0 R] ${metadata('page')} >>`,
    `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica ${metadata('font')} >>`,
    stream(history ? text(78, 80, 'OLD_REVISION') : content),
    '<< /Author (SECRET_AUTHOR) /Record (SECRET_CUSTOM) >>',
    '<< /Type /Outlines /First 8 0 R /Last 8 0 R /Count 1 >>',
    '<< /Title (SECRET_OUTLINE) /Parent 7 0 R /Dest [3 0 R /Fit] >>',
    '<< /Type /Filespec /F (file.txt) /EF << /F 10 0 R >> >>',
    stream('SECRET_ATTACHMENT', '/Type /EmbeddedFile'),
    '<< /Type /Annot /Subtype /Text /Rect [10 10 30 30] /Contents (SECRET_COMMENT) /F 2 >>',
    '<< /Type /Annot /Subtype /Redact /Rect [168 72 290 94] /Contents (SECRET_MARK) /F 2 >>',
  ]
  if (xmp) objects.push(stream(
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:test="urn:example:test" test:owner="SECRET_XMP"/></rdf:RDF></x:xmpmeta>',
    '/Type /Metadata /Subtype /XML',
  ))

  let pdf = '%PDF-1.7\n'
  function revision(start, entries, previous) {
    const offsets = entries.map((object, i) => {
      const offset = pdf.length
      pdf += `${start + i} 0 obj\n${object}\nendobj\n`
      return String(offset).padStart(10, '0') + ' 00000 n \n'
    })
    const xref = pdf.length
    pdf += 'xref\n' + (previous ? '' : '0 1\n0000000000 65535 f \n')
    pdf += `${start} ${entries.length}\n${offsets.join('')}`
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 6 0 R ${previous ? '/Prev ' + previous : ''} >>\nstartxref\n${xref}\n%%EOF\n`
    return xref
  }
  const previous = revision(1, objects)
  if (history) revision(5, [stream(content)], previous)
  return Buffer.from(pdf)
}
