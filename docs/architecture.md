# Architecture

## Data and ownership

Next.js owns sessions, ownership enforcement, commands, authenticated downloads and live delivery. PostgreSQL owns users, folders, documents, files, ordered pages, processing attempts, stage results, observations, corrections and events. MinIO contains only private binary objects. Redis carries job deliveries and ephemeral event notifications. Python alone executes invoice engines.

`documents.id` is stable across renaming, moves, queries and corrections. `files.object_key` contains stable IDs, never folder paths or names. `pages.id` identifies the original page permanently; `position` is its confirmed display/execution order, and `original_page` is its index in the original file. Order becomes immutable once the first run exists. Upload a new document to change it afterward. Originals can be previewed before processing; rendered page previews and evidence crops appear during processing.

Every attempt has a new run ID and a frozen effective configuration, content digest, OCR model label, configured Jev model and extractor version. Field observations reference that run, page and source region. Corrections append document revisions while retaining the machine value. Reruns produce independent observations; existing corrections stay attached to the run they corrected and are not silently carried onto new machine evidence.

Every document/file/result route checks the signed-in user's ownership. Folder composite foreign keys also prevent cross-owner parent/destination relationships. Folder moves serialize on the owner's user row before checking the recursive descendant tree. Originals, previews and crops are streamed through authenticated application routes; there are no public bucket URLs or caller-selected subscription users. The demo is the only seeded account; tests create an ephemeral second identity.

## Dispatch and interrupted execution

```mermaid
sequenceDiagram
  participant Browser
  participant Web as Next.js
  participant PG as PostgreSQL
  participant Redis
  participant Worker as Python
  Browser->>Web: Confirm order, Process
  Web->>PG: Transaction: queued run + dispatch outbox + event
  PG-->>Web: Commit
  Web-->>Browser: run ID, queued
  Web->>Redis: XADD run ID (outbox relay)
  Worker->>Redis: XREADGROUP / XAUTOCLAIM
  Worker->>PG: Acquire session advisory lock for run
  Worker->>PG: Save stage + visible event in one transaction
  Worker->>Redis: Publish event notification
  Worker->>PG: Save terminal result + completion event
  Worker->>Redis: XACK then delete delivery
  Web->>PG: Replay committed events after user's cursor
  Web-->>Browser: SSE update
```

The Process transaction locks the document row; a partial unique index permits at most one queued/running attempt for a document. The outbox relay is part of the web runtime and worker loop, not a sixth service. It locks outbox rows with `SKIP LOCKED`, delivers via `XADD`, then records delivery. A crash between XADD and commit can produce a duplicate. Unfinished runs are periodically redispatched every 60 seconds, which also recovers lost Redis data after a restart. A Redis outage cannot roll back an already-created queued run.

Workers use one consumer group, one invoice at a time, one page at a time. `XAUTOCLAIM` recovers deliveries idle for 60 seconds. A PostgreSQL session advisory lock enforces one active execution of a run even if a slow live worker's pending delivery is reclaimed. Death of that worker releases its database connection and lock. Transient database/Redis disconnection leaves delivery unacknowledged. SIGTERM finishes the current bounded operation or exits at the next checkpoint; SIGKILL can safely replay the unfinished stage.

Stages have unique `(run_id,stage,scope)` keys, page findings have unique `(run_id,page_id)`, and fields have unique `(run_id,name)`. Completed stages are read before work is repeated. Field IDs and crop keys are deterministic within a run. Stage results and their visible events commit together; terminal completion precedes XACK. Acknowledged deliveries are deleted from the single-consumer-group stream to bound its memory; PostgreSQL retains the history. Unexpected engine errors create a failed run with its preceding history and permit a new run. An external call interrupted before its result commits may be repeated after recovery; exactly-once external API billing is not promised.

## Live updates

Each visible mutation increments `users.event_seq` and inserts its event in the **same transaction**. The user row serializes allocation, so a later sequence cannot commit ahead of an earlier event for that user. Notification happens only after commit. Redis contains a wakeup, not the event payload or subscription authority.

`GET /api/events` derives the user ID from the session cookie, replays their PostgreSQL events after `Last-Event-ID` (or `after` for an initial browser connection), and sends event IDs and heartbeats. It polls committed PostgreSQL events every two seconds even if Redis notifications disappear. Session validity is rechecked while connected. Finite `once=true` catch-up supports Bruno clients; the UI uses a persistent stream.

The shared route layout owns a single EventSource shared by Dashboard, My Drive, document chat, Profile and document detail. Processing activity lives in the top bar; each document retains its own attempt history. It saves the latest cursor in sessionStorage and ignores previously seen sequence IDs. Navigation within the workspace keeps that connection. Events invalidate data fetched from authenticated APIs; they never substitute fake local engine progress.

## Processing and query preparation

1. Inspect the PDF page or image-converted page with PyMuPDF. Keep native line text and bounding boxes. Detect sufficiently large raster regions and classify pages native/scanned/mixed.
2. Save a rendered preview, then OCR only required scanned regions. A request failure records a skipped region and continues. Native text and any previous successful evidence survive. Successful but poor OCR receives at most one quality retry, preserving the better reading and warnings. The response must include text, confidence and coordinates.
3. Send extracted text regions to the Jev adapter for document classification and optional structured field observations. No unconfigured provider is simulated: unavailable/invalid service responses are recorded as pending. Store local evidence independently so a new attempt can retry classification.
4. Extract labeled invoice fields locally and merge provider candidates. Accept provider fields only when their exact text appears in their cited page region. Conflicting candidate values lower confidence for human confirmation. Missing values are left missing.
5. Calculate evidence readiness independently of payment approval. Empty content and confidently identified non-invoices are blocked. Missing/uncertain fields, pending classification and unread regions make an otherwise readable invoice partially ready under the versioned rules. Required fields and thresholds come from the effective run configuration.
6. Search the current run's readable page text and corrected structured values. Results include page references and gaps; a query never treats skipped content as absent business facts. Human corrections update the current searchable revision immediately.

## Tradeoffs to explain in an interview

The outbox solves the database/queue dual-write problem: saving a row and publishing a message are not one transaction. Event replay solves a separate connection-loss problem: a live connection does not guarantee the browser saw every committed change. Idempotent stages make repeated delivery safe; advisory locks prevent two workers from actively executing the same run. Those are distinct guarantees.

Search is scoped to one document and uses case-insensitive substring matching for v1. It is evidence retrieval, not unrestricted natural-language reasoning. The deterministic local extractor recognizes common labeled fields; arbitrary layouts depend on grounded provider extraction and still require real-document validation. PO matching, duplicate payments, approval routing, and final business decisions are a later phase.


The in-application document-tool layer serves both chat retrieval and authenticated MCP requests. Conversations, paired messages and evidence snapshots live in PostgreSQL; no sixth service is added. See [document chat and MCP](chat-and-mcp.md) for scope, limits and the provider fallback.
