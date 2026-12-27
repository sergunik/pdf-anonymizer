export const detections = {
  'unicode-email': {
    pages: ['🧪 їжак+über@例子.test, b\u0301b‿c@hôte.FR, x@b.c, a@localhost, x@t.éé'],
    expected: [[1, 3, 20, 'email'], [1, 22, 35, 'email']],
  },
  'unicode-id': {
    pages: ['𐐀A١٢٣٤٥٦B, １２３４５６, 𝟙𝟚𝟛𝟜𝟝𝟞, ²³⁴⁵⁶⁷'],
    expected: [[1, 3, 9, 'number'], [1, 12, 18, 'number'], [1, 20, 32, 'number']],
  },
  'id-length': {
    pages: ['12345, A123456B, 12345678901234567890, 123456789012345678901'],
    expected: [[1, 8, 14, 'number'], [1, 17, 37, 'number']],
  },
  'date-formats': {
    pages: ['١٩٩٩/٢.٣, 99-8/1234, A2024-10-021, 1.1.24, 25/13/2020'],
    expected: [
      [1, 0, 8, 'date'],
      [1, 10, 19, 'date'],
      [1, 22, 33, 'phone'],
      [1, 43, 53, 'date'],
    ],
  },
  'phone-limits': {
    pages: ['+123456, +1234567, +12345678901234567890, +123456789012345678901'],
    expected: [[1, 1, 7, 'number'], [1, 9, 17, 'phone'], [1, 19, 40, 'phone']],
  },
  'phone-width': {
    pages: ['+12-34-56-78-90-12-34-56-78-90-1, 123456' + ' '.repeat(12) + '789012'],
    expected: [[1, 0, 31, 'phone'], [1, 34, 40, 'number'], [1, 52, 58, 'number']],
  },
  'phone-spaces': {
    pages: ['\t 030 000 0000\r\nX +１２３\u0085４５６７, +123\u00a0\u00a0\u00a04567, 123\t4567'],
    expected: [[1, 2, 14, 'phone'], [1, 18, 27, 'phone']],
  },
  'phone-unicode-padding': {
    pages: ['🧪\u00a0030 000 0000\u202fX'],
    expected: [[1, 3, 15, 'phone']],
  },
  'phone-groups': {
    pages: ['1234567, 123-4567, 123 -4567, 123- 4567, 123 4567, 12(34)567, 12-34-567, 12   34567'],
    expected: [
      [1, 0, 7, 'number'],
      [1, 41, 49, 'phone'],
      [1, 51, 60, 'phone'],
      [1, 62, 71, 'phone'],
    ],
  },
  'phone-date': {
    pages: ['01-01-2020, 2001-12-31, 02-03-04, +380 (50) 123-45-67'],
    expected: [[1, 0, 10, 'date'], [1, 12, 22, 'date'], [1, 34, 53, 'phone']],
  },
  'automatic-overlaps': {
    pages: ['123456@example.test, 123456 789, 123456-01-02, 2024-10-02123456'],
    expected: [
      [1, 0, 19, 'email'],
      [1, 21, 31, 'phone'],
      [1, 33, 45, 'phone'],
      [1, 47, 63, 'phone'],
    ],
  },
  'leftmost': {
    pages: ['01/02/2024123456@lab.test'],
    expected: [[1, 0, 10, 'date']],
  },
  'adjacent': {
    pages: ['a@b.de+c@d.fr123456'],
    expected: [[1, 0, 6, 'email'], [1, 6, 13, 'email'], [1, 13, 19, 'number']],
  },
  'repeated-ids': {
    pages: ['ID 123456, ID 654321, ID 123456'],
    expected: [[1, 3, 9, 'number'], [1, 14, 20, 'number'], [1, 25, 31, 'number']],
  },
  'repeated-names': {
    pages: ['John SMITH, Jones, Smith', 'Jones'],
    sensitiveWords: ['Smith', 'Jones'],
    expected: [
      [1, 5, 10, 'person'],
      [1, 12, 17, 'person'],
      [1, 19, 24, 'person'],
      [2, 0, 5, 'person'],
    ],
  },
  'apostrophe': {
    pages: ["Мар'яна, Мар’яна"],
    sensitiveWords: ['Мар’яна'],
    expected: [[1, 9, 16, 'person']],
  },
  'hyphen': {
    pages: ['Anne-Marie, Anne‑Marie'],
    sensitiveWords: ['Anne‑Marie'],
    expected: [[1, 12, 22, 'person']],
  },
  'extended-date': {
    pages: ['Date: 2024-10-02 test'],
    sensitiveWords: ['02 test'],
    expected: [[1, 6, 21, 'date']],
  },
}
