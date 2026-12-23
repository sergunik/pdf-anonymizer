# Contributing

Fork the repository, make your change, and open a pull request against `main`. Describe the change and list the checks you ran. Use only synthetic data in issues, pull requests, PDFs, screenshots and logs.

## Run the checks

Use Node.js 24 LTS or newer, npm, Poppler (`pdftotext`, `pdftoppm`) and Fontconfig. Run from the repository root.

```sh
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.cache/browsers"
npm ci
npx playwright install chromium --only-shell
npm test
```

On Linux, pass `--with-deps` to the Playwright install command if you need Chromium's system dependencies. `npm test` builds the package and runs the Node.js and offline Chromium tests.

## Add a synthetic report

For detection changes, add a case to [`tests/fixtures/reports.mjs`](tests/fixtures/reports.mjs). Supply page text, values that should remain, and expected replacements. Offsets count UTF-16 code units on NFC-normalized text, with a zero-based start and an exclusive end. The tests generate the PDF.

Run `npm run eval` for rule changes and summarize any changes in detection counts, processing time or file size in the pull request.
