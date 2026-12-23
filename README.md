# @bioreport/pdf-anonymizer

Create a searchable, redacted copy of a lab report in the browser. The library replaces matched text with labels, strips metadata, annotations, bookmarks and attachments, and verifies the rewritten PDF. Processing stays local and works offline once the app has loaded.

**Review every page before sharing.** Names and addresses need dictionary entries. Unrecognized identifiers, text in images, QR codes and barcodes can remain. Repeated labels reveal which values were identical.

## Install

Once the package is published to npm, install it in your browser app.

```sh
npm install @bioreport/pdf-anonymizer
```

To install from a checkout, run `npm ci` and `npm pack` at the repository root, then run `npm install /path/to/bioreport-pdf-anonymizer-0.1.0.tgz` in your app.

## Use

Bundle the ESM package for a browser with Web Workers and WebAssembly. Pass the original PDF as a `File` or `Blob` with selectable text on every page.

```ts
import { anonymize } from '@bioreport/pdf-anonymizer'

const result = await anonymize(originalFile, {
  sensitiveWords: ['Олена Мельник'],
})
```

The built-in rules match emails, phone numbers, numeric dates and IDs of 6–20 digits in Ukrainian, English, French and German. The optional `sensitiveWords` list matches literal whole words or phrases, ignoring case. If the list changes, call `anonymize` again with the original PDF and the full updated list.

Offer `result.file` (a PDF `Blob`) for download. `result.pages` counts pages and `result.redactions` counts replacements after merging overlaps. `result.warnings` includes `VISUAL_CODES_NOT_CHECKED` and adds `NO_MATCHES` when there are no text replacements.

On failure, the promise rejects with an `AnonymizeError`. Check `error.code` for `INVALID_PDF`, `UNSUPPORTED_PDF` or `VERIFICATION_FAILED`.

[Contributing and tests](CONTRIBUTING.md) · [MIT license](LICENSE)
