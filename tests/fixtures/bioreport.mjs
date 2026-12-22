import { reports } from './reports.mjs'

// BioReport 45d7af1. Ranges use UTF-8 bytes in NFC text with form feeds between pages.
// Each row contains start, end, type and label. Only intentional differences need a browser row.
export const cases = {
  ...reports,
  'unicode-email': {
    pages: ['🧪 їжак+über@例子.test, b\u0301b‿c@hôte.FR, x@b.c, a@localhost, x@t.éé'],
    php: [[5, 31, 'email', 'EMAIL_1'], [33, 50, 'email', 'EMAIL_2']],
  },
  'unicode-id': {
    pages: ['𐐀A١٢٣٤٥٦B, １２３４５６, 𝟙𝟚𝟛𝟜𝟝𝟞, ²³⁴⁵⁶⁷'],
    php: [[5, 17, 'id', 'ID_1'], [20, 38, 'id', 'ID_2'], [40, 64, 'id', 'ID_3']],
  },
  'id-length': {
    pages: ['12345, A123456B, 12345678901234567890, 123456789012345678901'],
    php: [[8, 14, 'id', 'ID_1'], [17, 37, 'id', 'ID_2']],
  },
  'date-formats': {
    pages: ['١٩٩٩/٢.٣, 99-8/1234, A2024-10-021, 1.1.24, 25/13/2020'],
    php: [
      [0, 14, 'date', 'DATE_1'],
      [16, 25, 'date', 'DATE_2'],
      [28, 39, 'phone', 'PHONE_1'],
      [49, 59, 'date', 'DATE_3'],
    ],
  },
  'phone-limits': {
    pages: ['+123456, +1234567, +12345678901234567890, +123456789012345678901'],
    php: [[1, 7, 'id', 'ID_1'], [9, 17, 'phone', 'PHONE_1'], [19, 40, 'phone', 'PHONE_2']],
  },
  'phone-width': {
    pages: ['+12-34-56-78-90-12-34-56-78-90-1, 123456' + ' '.repeat(12) + '789012'],
    php: [[0, 31, 'phone', 'PHONE_1'], [34, 40, 'id', 'ID_1'], [52, 58, 'id', 'ID_2']],
  },
  'phone-spaces': {
    pages: ['\t 030 000 0000\r\nX +１２３\u0085４５６７, +123\u00a0\u00a0\u00a04567, 123\t4567'],
    php: [[2, 14, 'phone', 'PHONE_1'], [18, 42, 'phone', 'PHONE_2']],
  },
  'phone-groups': {
    pages: ['1234567, 123-4567, 123 -4567, 123- 4567, 123 4567, 12(34)567, 12-34-567, 12   34567'],
    php: [
      [0, 7, 'id', 'ID_1'],
      [41, 49, 'phone', 'PHONE_1'],
      [51, 60, 'phone', 'PHONE_2'],
      [62, 71, 'phone', 'PHONE_3'],
    ],
  },
  'phone-date': {
    pages: ['01-01-2020, 2001-12-31, 02-03-04, +380 (50) 123-45-67'],
    php: [[0, 10, 'date', 'DATE_1'], [12, 22, 'date', 'DATE_2'], [34, 53, 'phone', 'PHONE_1']],
  },
  'automatic-overlaps': {
    pages: ['123456@example.test, 123456 789, 123456-01-02, 2024-10-02123456'],
    php: [
      [0, 19, 'email', 'EMAIL_1'],
      [21, 31, 'phone', 'PHONE_1'],
      [33, 45, 'phone', 'PHONE_2'],
      [47, 63, 'phone', 'PHONE_3'],
    ],
  },
  leftmost: {
    pages: ['01/02/2024123456@lab.test'],
    php: [[0, 10, 'date', 'DATE_1']],
  },
  adjacent: {
    pages: ['a@b.de+c@d.fr123456'],
    php: [[0, 6, 'email', 'EMAIL_1'], [6, 13, 'email', 'EMAIL_2'], [13, 19, 'id', 'ID_1']],
  },
  'repeated-ids': {
    pages: ['ID 123456, ID 654321, ID 123456'],
    php: [[3, 9, 'id', 'ID_1'], [14, 20, 'id', 'ID_2'], [25, 31, 'id', 'ID_1']],
  },
  'repeated-names': {
    pages: ['John SMITH, Jones, Smith', 'Jones'],
    sensitiveWords: ['Smith', 'Jones'],
    php: [
      [5, 10, 'person', 'PERSON_1'],
      [12, 17, 'person', 'PERSON_2'],
      [19, 24, 'person', 'PERSON_1'],
      [25, 30, 'person', 'PERSON_2'],
    ],
  },
  apostrophe: {
    pages: ["Мар'яна, Мар’яна"],
    sensitiveWords: ['Мар’яна'],
    php: [[0, 13, 'person', 'PERSON_1'], [15, 30, 'person', 'PERSON_2']],
    browser: [[15, 30, 'person', 'person_1']],
  },
  hyphen: {
    pages: ['Anne-Marie, Anne‑Marie'],
    sensitiveWords: ['Anne‑Marie'],
    php: [[0, 10, 'person', 'PERSON_1'], [12, 24, 'person', 'PERSON_2']],
    browser: [[12, 24, 'person', 'person_1']],
  },
  'extended-date': {
    pages: ['Date: 2024-10-02 test'],
    sensitiveWords: ['02 test'],
    php: [[6, 16, 'date', 'DATE_1']],
    browser: [[6, 21, 'date', 'date_1']],
  },
}
