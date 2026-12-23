// Expected entries give page, NFC UTF-16 start and end, type and placeholder.
// PHP spans and browser exceptions use document-wide UTF-8 byte offsets.
const uk = {
  language: 'uk',
  pages: [
    'Пацієнт: Олена Мельник\nТелефон: +380 00 000 0000\nГлюкоза 5,2 ммоль/л',
    'Пацієнт: ОЛЕНА МЕЛЬНИК\nГемоглобін 135 г/л',
  ],
  sensitiveWords: ['Олена Мельник'],
  controls: [['Пацієнт:', 'Телефон:', 'Глюкоза 5,2 ммоль/л'], ['Пацієнт:', 'Гемоглобін 135 г/л']],
  expected: [
    [1, 9, 22, 'person', 'person_1'],
    [1, 32, 48, 'phone', 'phone_1'],
    [2, 9, 22, 'person', 'person_1'],
  ],
  php: [
    [16, 41, 'person', 'PERSON_1'],
    [58, 74, 'phone', 'PHONE_1'],
    [124, 149, 'person', 'PERSON_1'],
  ],
}

const en = {
  language: 'en',
  pages: ['Email: sample@example.test\nOrder ID: 123456\nGlucose 5.2 mmol/L\nVitamin B12 427 pg/ml 232 - 1245'],
  sensitiveWords: [],
  controls: [['Email:', 'Order ID:', 'Glucose 5.2 mmol/L', 'Vitamin B12 427 pg/ml 232 - 1245']],
  expected: [[1, 7, 26, 'email', 'email_1'], [1, 37, 43, 'id', 'number_1']],
  php: [[7, 26, 'email', 'EMAIL_1'], [37, 43, 'id', 'ID_1']],
}

const frenchResults = 'Date de naissance : 07/03/1985\nCalcium 2,30 mmol/L'
const fr = {
  language: 'fr',
  pages: [`Patient : Élodie\nMartin\n${frenchResults}`],
  sensitiveWords: ['Élodie Martin'],
  controls: [['Patient :', 'Date de naissance :', 'Calcium 2,30 mmol/L']],
  expected: [[1, 10, 23, 'person', 'person_1'], [1, 44, 54, 'date', 'date_1']],
  php: [[10, 24, 'person', 'PERSON_1'], [45, 55, 'date', 'DATE_1']],
}

const platelets = 'Thrombozyten 165 10^3/mm^3 132 - 356'
const de = {
  language: 'de',
  pages: [`Telefon: 030 000 0000\nProbenentnahme: 2024-10-02\n${platelets}`],
  sensitiveWords: [],
  controls: [['Telefon:', 'Probenentnahme:', platelets]],
  expected: [[1, 9, 21, 'phone', 'phone_1'], [1, 38, 48, 'date', 'date_1']],
  php: [[9, 21, 'phone', 'PHONE_1'], [38, 48, 'date', 'DATE_1']],
}

const widePlatelets = platelets.replace(' 132', ' '.repeat(12) + '132')

export function expectedPages({ pages, expected }) {
  const result = pages.map(text => text.normalize('NFC'))
  // Apply rightmost replacements first so earlier offsets still refer to the original text.
  for (const [page, start, end, , label] of expected.toReversed()) {
    const text = result[page - 1]
    result[page - 1] = text.slice(0, start) + label + text.slice(end)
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
    php: [uk.php[1]],
  },
  'uk-word-boundary': {
    language: 'uk',
    pages: ['Мельник, Мельникова'],
    sensitiveWords: ['Мельник'],
    controls: [['Мельникова']],
    expected: [[1, 0, 7, 'person', 'person_1']],
    php: [[0, 14, 'person', 'PERSON_1']],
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
    expected: [[2, 27, 37, 'date', 'date_1']],
    php: fr.php,
    browser: [[45, 55, 'date', 'date_1']],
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
    php: [],
  },
}
