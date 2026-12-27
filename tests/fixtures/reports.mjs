// Expected entries give page, NFC UTF-16 start and end, and type.
const uk = {
  language: 'uk',
  pages: [
    'Пацієнт: Олена Мельник\nТелефон: +380 00 000 0000\nГлюкоза 5,2 ммоль/л',
    'Пацієнт: ОЛЕНА МЕЛЬНИК\nГемоглобін 135 г/л',
  ],
  sensitiveWords: ['Олена Мельник'],
  controls: [['Пацієнт:', 'Телефон:', 'Глюкоза 5,2 ммоль/л'], ['Пацієнт:', 'Гемоглобін 135 г/л']],
  expected: [
    [1, 9, 22, 'person'],
    [1, 32, 48, 'phone'],
    [2, 9, 22, 'person'],
  ],
}

const en = {
  language: 'en',
  pages: ['Email: sample@example.test\nOrder ID: 123456\nGlucose 5.2 mmol/L\nVitamin B12 427 pg/ml 232 - 1245'],
  sensitiveWords: [],
  controls: [['Email:', 'Order ID:', 'Glucose 5.2 mmol/L', 'Vitamin B12 427 pg/ml 232 - 1245']],
  expected: [[1, 7, 26, 'email'], [1, 37, 43, 'number']],
}

const frenchResults = 'Date de naissance : 07/03/1985\nCalcium 2,30 mmol/L'
const fr = {
  language: 'fr',
  pages: [`Patient : Élodie\nMartin\n${frenchResults}`],
  sensitiveWords: ['Élodie Martin'],
  controls: [['Patient :', 'Date de naissance :', 'Calcium 2,30 mmol/L']],
  expected: [[1, 10, 23, 'person'], [1, 44, 54, 'date']],
}

const platelets = 'Thrombozyten 165 10^3/mm^3 132 - 356'
const de = {
  language: 'de',
  pages: [`Telefon: 030 000 0000\nProbenentnahme: 2024-10-02\n${platelets}`],
  sensitiveWords: [],
  controls: [['Telefon:', 'Probenentnahme:', platelets]],
  expected: [[1, 9, 21, 'phone'], [1, 38, 48, 'date']],
}

const widePlatelets = platelets.replace(' 132', ' '.repeat(12) + '132')

export function expectedPages({ pages, expected }) {
  const result = pages.map(text => text.normalize('NFC'))
  // Remove rightmost matches first to preserve earlier offsets.
  for (const [page, start, end] of expected.toReversed()) {
    const text = result[page - 1]
    result[page - 1] = text.slice(0, start) + text.slice(end)
  }
  return result
}

export const reports = {
  uk, en, fr, de,
  'uk-no-dictionary': {
    ...uk,
    sensitiveWords: [],
    controls: [[...uk.controls[0], 'Олена Мельник'], [...uk.controls[1], 'ОЛЕНА МЕЛЬНИК']],
    expected: [uk.expected[1]],
  },
  'uk-word-boundary': {
    language: 'uk',
    pages: ['Мельник, Мельникова'],
    sensitiveWords: ['Мельник'],
    controls: [['Мельникова']],
    expected: [[1, 0, 7, 'person']],
  },
  'fr-decomposed': {
    ...fr,
    pages: [fr.pages[0].normalize('NFD')],
  },
  'fr-page-break': {
    language: 'fr',
    pages: ['Patient : Élodie', `Martin\n${frenchResults}`],
    sensitiveWords: fr.sensitiveWords,
    controls: [['Patient : Élodie'], ['Martin', 'Date de naissance :', 'Calcium 2,30 mmol/L']],
    expected: [[2, 27, 37, 'date']],
  },
  'de-columns': {
    ...de,
    pages: [de.pages[0].replace(platelets, widePlatelets)],
    controls: [['Telefon:', 'Probenentnahme:', widePlatelets]],
  },
  'de-date-tie': { ...de, sensitiveWords: ['2024-10-02'] },
  'no-matches': {
    language: 'en',
    pages: ['Glucose 5.2 mmol/L'],
    sensitiveWords: [],
    controls: [['Glucose 5.2 mmol/L']],
    expected: [],
  },
}
