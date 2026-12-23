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

## Test detection changes

If a change affects what gets redacted, add or update a focused test. A short text example usually works. When the issue depends on PDF layout, use a synthetic case in [`tests/fixtures/reports.mjs`](tests/fixtures/reports.mjs). The tests generate the PDF from the example text.

For rule changes, run `npm run eval` and mention any changes in the results in your pull request.
