# Hanımeli · Offline invoice ledger

**Joint project by [Beril Akoğuz](https://github.com/berilakoguz) and [Emre Yel](https://github.com/EmreYel141202).**

A local-first inventory and expense tracker for Turkish invoices, with OCR, QR matching, PDF import and an Android companion.

## From receipt to stock movement

1. Scan a receipt or import a PDF. The [parser](src/parser.ts) separates quantities, pack sizes, tax and line totals.
2. Match the invoice reference, date, total and electronic document ID against a local archive. See [document matching](src/documentMatch.ts).
3. Review the extracted lines before saving. The [ledger](src/model.ts) checks stock and calculates totals. Opening a document alone does not create an expense.

The web client stores its ledger in IndexedDB and bundles Turkish OCR resources for offline use after setup. Android can link a local PDF folder. Downloading a PDF from a QR link requires connectivity and confirmation.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm test
npm run build
npm run preview
```

**15 tests** cover QR handling, invoice matching, receipt parsing and inventory accounting. One regression checks that three 1-litre milk cartons are counted as three items. Another prevents counting the same stock movement twice as an expense.

[Turkish usage and Android build guide](docs/guide-tr.md) · [Test cases](tests) · [Android bridge](android)

This repository contains source and synthetic examples. Keep real documents, ledger exports and signing files outside the checkout.
