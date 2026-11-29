# Repeatable demo

Start with `pnpm run dev`. Sign in as demo@demo.com / demo123. Start the worker stopped for the first acceptance test. Use the exact Compose project and files below.

## Queue and live worker inspection

```sh
docker compose -p invoice-workspace-dev --env-file .env -f compose.yaml -f infra/compose.dev.yaml stop worker
```

Upload `bruno/fixtures/native-invoice.pdf` (or a real native invoice). Open the original, confirm its page order and click Process. It must remain Queued. This is a durable PostgreSQL run, even when no worker is running.

Keep the document tab open and run:

```sh
docker compose -p invoice-workspace-dev --env-file .env -f compose.yaml -f infra/compose.dev.yaml up -d worker
```

The same tab must show processing followed by a native page finding, extracted fields and evidence crops without refresh. Open readable text. Close/reopen the document from My Drive and inspect processing history. With Jev unset the result is Partially ready with classification pending; do not claim Ready or payment approval.

## Clean invoice and a correction

With a verified Jev model configured, the labeled native fixture supplies five required fields and should reach Ready if classification identifies it as an invoice above threshold. Click a field's page reference, open its evidence crop, then use Source and correction to confirm a value with a reason. Search for the confirmed value under the structured field. It should appear at a new document revision with its original page and the untouched machine reading.

For an explicitly ambiguous example, process `ambiguous-invoice.pdf`. It contains conflicting Total and Grand Total values, deliberately lowering total confidence. Confirm the intended amount after inspecting the source. Readiness is recomputed; pending classification or other gaps still remain visible.

## Skipped OCR content

In a controlled local demo, leave OCR_ENDPOINT empty. Upload `skipped-page.pdf`. Page 1 has native invoice text; page 2 is scanned. Process the document. Page 2 must remain visible as scanned/skipped with a warning. Page 1 text and fields survive. Search results disclose the content gap. Do not present a deliberately unconfigured endpoint as a measured provider outage.

With a real PaddleOCR endpoint configured, also test `scanned-invoice.pdf` and `mixed-invoice.pdf`. The mixed page contains native invoice identifiers plus a scanned table. Verify OCR source crops against the original. Test `purchase-order.pdf` and `missing-number.pdf`: a working classifier should block the PO, while the readable invoice missing its number stays partially ready.

## Recovery and isolation

`pnpm run test:browser` automates stopped-worker delivery, replay with Last-Event-ID, simultaneous-user isolation, an abandoned Redis consumer, duplicate delivery, a Redis outage, page findings, corrections and search. For a manual reconnect, switch browser devtools to Offline during processing, then back Online; the current document should catch up once without refreshing. Repeat while navigating between My Drive and Runs; the app should retain one EventSource connection.

Use a real scanned document for the final deployment rehearsal, collect resource/latency measurements, and keep the recording to five minutes if following the candidate guide. External model quality and the VPS resource budget remain unverified until that rehearsal succeeds.
