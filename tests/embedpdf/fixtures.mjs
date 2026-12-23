export const label = 'person_1'
export const controls = ['Patient:', 'Glucose 5.2 mmol/L', 'Calcium 2.30 mmol/L']

const first = { x: 76, y: 26, width: 88, height: 18 }
const second = { ...first, y: 50 }

const patient = { words: ['Alexandra'], regions: [first] }
const narrow = { ...first, width: 18 }

export const cases = [
  { name: 'multiline', words: ['Alexandra', 'Silverstone'], regions: [first, second] },
  { name: 'second-line', target: 1, words: ['Jo', 'Silverstone'], regions: [narrow, second] },
  { name: 'minimum', size: 8, words: ['Lane'], regions: [{ ...first, width: 36 }] },
  { name: 'medium', size: 9, words: ['Lane'], regions: [{ ...first, width: 40 }] },
  { name: 'narrow', reject: true, words: ['Jo'], regions: [narrow] },
  { name: 'rotated', ...patient, rotation: 90 },
  { name: 'history', ...patient, history: true },
  { name: 'no-match', words: [], regions: [] },
  { name: 'xmp', ...patient, xmp: 'catalog' },
  { name: 'direct', ...patient, xmp: 'catalog', direct: true, reject: true },
  { name: 'page-xmp', ...patient, xmp: 'page' },
  { name: 'font-xmp', ...patient, xmp: 'font', reject: true },
]

const stream = (data, attributes = '') =>
  `<< ${attributes} /Length ${data.length} >>\nstream\n${data}\nendstream`

// ASCII only, so offsets are byte offsets even for the incremental update.
export function fixture({ words, regions, rotation = 0, xmp, history, target = 0, size = 10 }, reference = false) {
  const text = (x, y, value, points = 12) => `BT /F1 ${points} Tf ${x} ${y} Td (${value}) Tj ET`
  // PDFium positions surviving text with cm instead of Td. Poppler rounds them differently.
  const control = reference && words.length
    ? (x, y, value) => `q 1 0 0 1 ${x} ${y} cm BT /F1 12 Tf (${value}) Tj ET Q`
    : text
  let values = words.map((word, i) => text(78, 80 - 24 * i, word))
  if (reference && words.length) {
    // Unclipped page text at the expected Helvetica baseline.
    const { x, y } = reference === true ? regions[target] : reference
    values = [text(x, 120 - y - 0.945 * size, label, size)]
  }
  const content = [
    control(18, 80, controls[0]),
    control(170, 80, controls[1]),
    control(170, 56, controls[2]),
    ...values,
    ...regions.map(r => `74 ${120 - r.y - r.height - 2} ${r.width + 4} ${r.height + 4} re S`),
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
