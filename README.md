# pdf-anonymizer
Lightweight, browser-based TypeScript library for automatic PDF anonymization and custom sensitive text redaction. Powered by EmbedPDF. No backend, no uploads.

Work in progress. The current build reads and validates PDFs. `anonymize()` rejects without returning a file until redaction and output verification are implemented.

Run the tests from the project root with Node.js and npm.

```sh
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.cache/browsers"
npm ci
npx playwright install chromium --only-shell
npm test
```
