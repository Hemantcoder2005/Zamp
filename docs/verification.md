# Verification status

Checked in this workspace on 2026-11-29. This file separates executed checks from prepared acceptance tests.

## Follow-up: development heap restart fix

After Docker access became available, the running development server reproduced a configuration mismatch: it inherited the production `--max-old-space-size=320` despite a larger development container budget. Development now explicitly defaults to a 1536 MB heap inside a 2 GB container; production settings are unchanged. Both development limits are configurable together through `DEV_WEB_HEAP_MB` and `DEV_WEB_MEMORY_LIMIT`.

Recreated only the web service using the existing image, checked its effective Node options and container memory limit, and applied the existing bootstrap because the reachable database had no application tables. Demo sign-in and sign-out succeeded. Four rounds of the home page, session, profile, folders, documents, runs and dependency-readiness requests all returned HTTP 200. The web container stayed healthy with one server start, zero container restarts, zero heap failures and no memory-threshold restarts during this check. Observed memory was approximately 985 MiB out of 2 GiB after development compilation; this is a sample, not a peak-memory benchmark.

These focused runtime checks supersede the earlier Docker-access limitation for this follow-up only. The full browser/Bruno acceptance suites, hosted providers and production VPS resource budget remain unverified.

## Executed successfully

- `pnpm run test:unit`: 17 Python tests, 4 JavaScript readiness tests, and 12 API integration scenarios (the Node reporter also counts their parent suite).
- Python tests use actual native, scanned, mixed, missing-number, ambiguous, and purchase-order PDF fixtures. Provider HTTP responses are test doubles. They verify no transport retry after OCR failure, exactly one quality retry after a poor successful reading, retention of the better reading, preservation of native text, source grounding, uncertain classification, and readiness.
- API integration applies the actual SQL migration to PGlite's PostgreSQL engine. It exercises actual route handlers, real PDF/image validation subprocesses, password sessions, CSRF, folder cycles, ordered-image page swaps, upload limits, private object access, cross-user isolation, queued-run/outbox/event persistence, rollback, unique stage writes, corrections, current-revision search, finite SSE replay, Last-Event-ID and PostgreSQL polling after a lost Redis notification. Redis and MinIO are transport doubles in this suite; it does not prove network delivery or worker execution.
- Next.js production compilation/static generation passed. Local validation reused available dependency caches; a fresh dependency download/image build remains unverified.
- Production and merged development Docker Compose models validate and contain exactly PostgreSQL, Redis, MinIO, web and worker on the configured network. Infrastructure has no published ports; web publishes to loopback.
- Shell scripts pass `bash -n`; Python sources compile; Playwright discovers all 8 browser scenarios.

## Attempted but blocked by the execution environment

- `pnpm run dev` and `pnpm run stop`: the sandbox denies access to `/var/run/docker.sock`. The development command successfully created a private local `.env` before its Docker preflight failed. No containers were started by this session.
- `pnpm run test:bruno` and `pnpm run test:browser`: cannot reach the real stack without Docker access.
- A direct Next.js preview server: binding a local port fails with `listen EPERM`. No browser screenshot or interactive UI pass is claimed.
- `npx ui-skills get baseline-ui`: package registry DNS failed. The baseline skill was read from the cached package and the supplied GitHub source; its Tailwind, Base UI, focus, error, typography, empty-state and animation constraints were applied.
- Fresh package installation: network DNS failed. Direct package versions were checked against cached registry metadata; transitive resolution and application image builds still need a normal network-enabled machine.

## Prepared real-stack browser scenarios (not executed here)

1. Stop the worker, upload/confirm/process a real PDF, prove it stays queued, start the worker, observe inspection in the same tab with no navigation/refresh, and reopen history.
2. Simultaneous users: reject cross-user documents, files, previews, fields, runs and searches; replay missed events once using Last-Event-ID; isolate event streams and revoke sign-out sessions.
3. Reject a folder move into its descendant.
4. Process the native, scanned, mixed, PO and missing-number fixture types and inspect actual page findings.
5. Preserve a skipped OCR page and searchable native content; submit a correction, verify evidence/revision search, and retain the old run after rerunning.
6. Reclaim an abandoned Redis consumer and deliver duplicates while producing one completion and one set of fields; reject competing active runs.
7. Queue while Redis is unavailable, recover the outbox afterward, and update an open library from PostgreSQL polling despite lost notifications.
8. Disconnect a consumer while its run is queued, execute with the real worker, then replay every missed processing event once and verify the next reconnect is empty.

Run these outside the sandbox with `pnpm run dev`, then `pnpm test`. Chromium and, when needed, Bruno CLI download inside the development web container. Real external providers are intentionally not simulated by the production application. An unconfigured OCR service yields skipped regions; an unconfigured Jev service yields pending classification. Provider quality scenarios use doubles in unit tests and need real-service validation before the interview.

## Interview gates still requiring real execution

- The stopped-worker browser acceptance test and full real-stack collection must pass.
- Configure and verify the hosted PaddleOCR response contract, actual model identifier and evidence coordinates on a real scanned invoice.
- Configure a structured-output Jev provider/model; verify invoice versus PO classification and field grounding on real documents. Fully Ready is unavailable while required classification remains pending.
- Measure container/host memory peaks and processing times on the actual 1 CPU / 2 GB VPS using the measurement guide. No VPS deployment or peak-memory result is claimed.
