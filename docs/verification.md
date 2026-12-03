# Verification status

This file records executed checks and prepared acceptance tests by date.

## 2026-12-03: single Compose network

- `docker compose --env-file .env config` validated one `compose.yaml`, five services on one named network, and exactly one published mapping: `web` on `0.0.0.0:3000`.
- Started the local stack with cached images using `up -d --no-build --wait`. All five services started; the defined web, PostgreSQL and Redis health checks passed. Docker inspection confirmed that each joined only `invoice-workspace-dev`; PostgreSQL, Redis, MinIO and the worker had no host port mapping.
- Web startup logged successful migrations, private bucket initialization and demo-account setup. An unsandboxed request to `/api/health/ready` returned `{"status":"ready"}`.
- The browser-test proxy reached the live frontend from a temporary container on the Compose network. `bash scripts/test-unit.sh` passed: 19 Python tests, 4 readiness tests and 16 Node-reported API tests including their parent suite.
- A new web image build stalled during `npm install` and was interrupted. Full Bruno and browser suites were not rerun after this Compose change; production image rebuild and Coolify deployment remain unverified.

## 2026-11-29: routed product redesign and document chat

- Production Next.js build and final Docker web image build passed with the routed dashboard, Drive, document review, chat, login and profile screens.
- Applied `002_document_chat.sql` through bootstrap; existing originals, run history and credentials were preserved.
- `pnpm run test:unit`: 19 Python tests, 4 readiness tests and 14 PostgreSQL-backed API scenarios passed. New coverage includes private dashboard counts, MCP initialization/discovery/batches, owner-bound tools, saved message pairs, transactional conversation events, human-corrected citations and evidence-gap disclosures.
- All 12 distinct browser scenarios passed across completed focused runs: the eight original real-stack recovery/isolation cases and four product cases. Product checks cover separate routes and Back, one shared live connection, saved evidence citations, mobile overflow/reduced motion/conversation history, and late-response navigation safety. The navigation-race case uses a delayed transport double; the original eight use the real worker, PostgreSQL, Redis and MinIO.
- The stopped-worker test verifies zero main-document reload requests and a preserved JavaScript tab marker while inspection appears through live events. Next.js same-document history changes are not mistaken for page reloads.
- An earlier overlapping browser run collided on shared Playwright trace artifacts. The remaining recovery cases were rerun serially with a separate artifact directory and passed; the collision is not counted as a product success.
- `pnpm run test:bruno`: all 45 unique collection requests passed; execution reported 46 requests due to processing polling and 55/55 checks. New requests cover workspace data, chat persistence and MCP.
- Desktop Dashboard, Drive, Chat and Login were visually inspected in actual Chrome screenshots under ignored `artifacts/product-ui/`. The development web container remained healthy with zero container restarts. No hosted deployment is claimed.
- The configured Jev service returned HTTP 503 and 90-second timeouts. Classification stays pending and the interface shows actual stage state. Direct find/search questions use current evidence immediately; other model failures use labeled evidence search. Successful hosted classification/OCR and the production VPS resource budget remain unverified.

## Historical: development heap restart fix

The earlier two-file development stack reproduced a configuration mismatch: it inherited the production `--max-old-space-size=320` despite a larger development container budget. That stack later used a 1536 MB heap inside a 2 GB container. The development override and its `DEV_WEB_HEAP_MB`/`DEV_WEB_MEMORY_LIMIT` settings were removed by the 2026-12-03 single-file change; these measurements describe the old stack.

Recreated only the web service using the existing image, checked its effective Node options and container memory limit, and applied the existing bootstrap because the reachable database had no application tables. Demo sign-in and sign-out succeeded. Four rounds of the home page, session, profile, folders, documents, runs and dependency-readiness requests all returned HTTP 200. The web container stayed healthy with one server start, zero container restarts, zero heap failures and no memory-threshold restarts during this check. Observed memory was approximately 985 MiB out of 2 GiB after development compilation; this is a sample, not a peak-memory benchmark.

These focused runtime checks supersede the earlier Docker-access limitation for this follow-up only. The full browser/Bruno acceptance suites, hosted providers and production VPS resource budget remain unverified.

## Executed successfully

- `pnpm run test:unit`: 17 Python tests, 4 JavaScript readiness tests, and 12 API integration scenarios (the Node reporter also counts their parent suite).
- Python tests use actual native, scanned, mixed, missing-number, ambiguous, and purchase-order PDF fixtures. Provider HTTP responses are test doubles. They verify no transport retry after OCR failure, exactly one quality retry after a poor successful reading, retention of the better reading, preservation of native text, source grounding, uncertain classification, and readiness.
- API integration applies the actual SQL migration to PGlite's PostgreSQL engine. It exercises actual route handlers, real PDF/image validation subprocesses, password sessions, CSRF, folder cycles, ordered-image page swaps, upload limits, private object access, cross-user isolation, queued-run/outbox/event persistence, rollback, unique stage writes, corrections, current-revision search, finite SSE replay, Last-Event-ID and PostgreSQL polling after a lost Redis notification. Redis and MinIO are transport doubles in this suite; it does not prove network delivery or worker execution.
- Next.js production compilation/static generation passed. Local validation reused available dependency caches; a fresh dependency download/image build remains unverified.
- The single Docker Compose model contains PostgreSQL, Redis, MinIO, web and worker on the configured network. Infrastructure has no published ports; web publishes to the host address and port set by `WEB_BIND` and `WEB_PORT`.
- Shell scripts pass `bash -n`; Python sources compile; Playwright discovers all 8 browser scenarios.

## Earlier sandbox limitations on 2026-11-29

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

Run these with `pnpm run dev`, then `pnpm test`. Chromium and, when needed, Bruno CLI download inside temporary test containers. Real external providers are intentionally not simulated by the production application. An unconfigured OCR service yields skipped regions; an unconfigured Jev service yields pending classification. Provider quality scenarios use doubles in unit tests and need real-service validation before the interview.

## Interview gates still requiring real execution

- The stopped-worker browser acceptance test and full real-stack collection must pass.
- Configure and verify the hosted PaddleOCR response contract, actual model identifier and evidence coordinates on a real scanned invoice.
- Configure a structured-output Jev provider/model; verify invoice versus PO classification and field grounding on real documents. Fully Ready is unavailable while required classification remains pending.
- Measure container/host memory peaks and processing times on the actual 1 CPU / 2 GB VPS using the measurement guide. No VPS deployment or peak-memory result is claimed.
