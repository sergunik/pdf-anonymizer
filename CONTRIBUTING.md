# Contributing

Use synthetic data only, including in PDFs, metadata, screenshots, logs and pull requests.

## Run the checks

Use Node.js with native TypeScript support (tested on 25.6.0), npm, Poppler (`pdftotext`, `pdftoppm`) and Fontconfig. Run from the repository root.

```sh
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.cache/browsers"
npm ci
npx playwright install chromium --only-shell
npm run build
npm test
npm run eval
```

`npm ci` runs the build through `prepare`. The build emits ESM and declarations in `dist/`. Tests cover the core, TypeScript integration and offline Chromium processing. Poppler checks the output text and rendered pages independently.

## Add a synthetic report

Add an entry to `reports` in `tests/fixtures/reports.mjs`. For example, this report should retain the glucose result and replace one ID.

```js
'order-id': {
  language: 'en',
  pages: ['Order ID: 123456\nGlucose 5.2 mmol/L'],
  sensitiveWords: [],
  controls: [['Order ID:', 'Glucose 5.2 mmol/L']],
  expected: [[1, 10, 16, 'number', 'number_1']],
},
```

- Supply one string and one list of unchanged control values per page. The test suite generates the PDF.
- Write expectations independently of the detector. Each `expected` row gives the one-based page, zero-based start, exclusive end, type and label in reading order. Count UTF-16 code units on the NFC-normalized page.

Run both checks again. For a rule change, include the example, expected outcome and before/after `npm run eval` reports in the pull request. Compare time and file sizes per document. Every document and language must have zero missed, extra or incorrect replacements, control text changes and statistics mismatches. Negative tests must return the expected error without a file.
