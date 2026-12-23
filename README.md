# @bioreport/pdf-anonymizer

Create a searchable copy of a lab report in the browser. The library removes matched text, replaces it with labels, strips metadata, annotations, bookmarks and attachments, then reopens and checks the rewritten PDF. Processing stays local and works offline once the app has loaded.

**Review every page before sharing.** Names and addresses need dictionary entries. Unrecognized identifiers, text in images, QR codes and barcodes can remain. Repeated labels reveal which values were identical.

## Install

For a local build, run `npm ci` and `npm pack` in this repository. In your browser app, run `npm install /path/to/bioreport-pdf-anonymizer-0.1.0.tgz`.

Once the first GitHub tag is published, install it with Git and npm. Keep install scripts enabled so `prepare` can build the package.

```sh
npm install github:sergunik/pdf-anonymizer#v0.1.0
```

## Use

Bundle the ESM import for a browser with Web Workers and WebAssembly. Pass one original `File` or `Blob` with selectable text on every page. The rules support Ukrainian, English, French and German.

```ts
import { anonymize } from '@bioreport/pdf-anonymizer'

const initial = await anonymize(originalFile)
```

Automatic rules look for emails, phone numbers, numeric dates and IDs of 6–20 digits. To cover names or other phrases, run the same original through the rules again with the full current dictionary.

```ts
const updated = await anonymize(originalFile, {
  sensitiveWords: ['Олена Мельник'],
})
```

`AnonymizeOptions.sensitiveWords` is an optional readonly string array. Terms are literal and match whole words regardless of case. Accents matter. Spaces can span line breaks within a page. Empty terms and duplicates are ignored.

## Result

The promise resolves to an `AnonymizeResult`. Your app can offer `updated.file` for download as `anonymized.pdf`. The original stays unchanged.

| Field | Meaning |
| --- | --- |
| `file` | New `application/pdf` Blob, even if no text matched |
| `pages` | Number of pages in the copy |
| `redactions` | Replaced occurrences after merging overlaps. Three appearances of `person_1` count as three. Metadata cleanup is excluded. |
| `warnings` | Always includes `VISUAL_CODES_NOT_CHECKED` for QR codes and barcodes. Also includes `NO_MATCHES` when `redactions` is zero. |

Each call numbers `email_N`, `phone_N`, `date_N`, `number_N` (ID) and `person_N` (dictionary) separately from 1 in reading order. Dictionary overlaps form one replacement with the first automatic match's type, if present. Identical values after NFC normalization and lowercasing reuse their label across pages. Different spacing can produce different labels.

## Errors

The promise rejects with an `AnonymizeError` and no partial PDF. Check `error.code` (`AnonymizeErrorCode`).

| Code | Meaning |
| --- | --- |
| `INVALID_PDF` | Unreadable, malformed or damaged input |
| `UNSUPPORTED_PDF` | Encryption, a page without usable text, ambiguous layout, insufficient room for a label or unsafe cleanup |
| `VERIFICATION_FAILED` | The rewritten file could not be reopened or failed verification |

[Contributing and tests](CONTRIBUTING.md) · [MIT license](LICENSE)
