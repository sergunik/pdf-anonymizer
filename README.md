# pdf-anonymizer
Lightweight, browser-based TypeScript library for automatic PDF anonymization and custom sensitive text redaction. Powered by EmbedPDF. No backend, no uploads.

Work in progress. `anonymize(file, { sensitiveWords: ['Alexandra Silverstone'] })` returns a verified PDF in `result.file` after awaiting the call. Review the copy before sharing. Names outside the dictionary, text in images and visual codes may remain.

Run the tests from the project root with Node.js (tested on 25.6.0 with native TypeScript support), npm, Poppler (`pdftotext`, `pdftoppm`) and Fontconfig.

```sh
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.cache/browsers"
npm ci
npx playwright install chromium --only-shell
npm test
npm run eval
```
