# @bioreport/pdf-anonymizer

[![npm version](https://img.shields.io/npm/v/@bioreport/pdf-anonymizer)](https://www.npmjs.com/package/@bioreport/pdf-anonymizer)

Redact personal information from lab reports in the browser. The library removes matched text, fills those areas with black rectangles and keeps the remaining text searchable. It strips metadata, annotations, bookmarks and attachments, then verifies the rewritten PDF. Processing stays local and works offline once the app has loaded.

## Install

```sh
npm install @bioreport/pdf-anonymizer
```

## Use

Bundle the ESM package for a browser with Web Workers and WebAssembly. Pass the original PDF as a `File` or `Blob` with selectable text on every page.

```ts
import { anonymize } from '@bioreport/pdf-anonymizer'

const result = await anonymize(originalFile, {
  sensitiveWords: ['Adam Miller'],
})
```

The built-in rules match emails, phone numbers, numeric dates and IDs of 6–20 digits in Ukrainian, English, French and German. Add names and addresses to `sensitiveWords`, which matches whole words or phrases regardless of case. If the list changes, call `anonymize` again with the original PDF and the full updated list.

**Check the PDF before sharing it.** The rules can miss personal details. Images, QR codes and barcodes can still contain sensitive information.

Offer `result.file` (a PDF `Blob`) for download. `result.pages` counts pages and `result.redactions` counts matches after merging overlaps. `result.warnings` includes `VISUAL_CODES_NOT_CHECKED` and adds `NO_MATCHES` when no text matches.

On failure, the promise rejects with an `AnonymizeError`. Check `error.code` for `INVALID_PDF`, `UNSUPPORTED_PDF` or `VERIFICATION_FAILED`.

[Contributing and tests](CONTRIBUTING.md) · [MIT license](LICENSE)
