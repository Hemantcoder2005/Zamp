# Zamp ASA case study — project context

Updated: 2026-11-29

## Confirmed direction

- Build PS-1: supplier invoice PDF → extract fields → compare with purchase-order and vendor records → produce a clear, reasoned decision.
- User agreed to focus on three major invoice-processing issues. The three below translate the research discussion into a practical project scope; they are not a claim that all three rank highest in an industry survey.
- Understand the business workflow before implementation. When discussing architecture, ask the user questions one at a time and explain the reasoning and tradeoffs so they can defend the design in the interview.

## Current implementation and verified state

- The implementation is underway; the earlier note that implementation had not started is no longer current.
- One upload represents one invoice. Accept one PDF or multiple ordered PNG/JPEG pages, retain the original, confirm page order, then process the document.
- The local app is a Next.js server with a Python Redis Streams worker. PostgreSQL is authoritative for records and events; Redis provides work dispatch and live wake-ups; MinIO stores originals, previews, and evidence.
- Local services run through the root Compose stack on the network named by `NETWORK_NAME`. Do not start another Compose project that shares this network and publishes the same `postgres`, `redis`, and `minio` aliases; that caused uploads and worker reads to hit different MinIO containers. The duplicate older infra containers were stopped with their volumes preserved.
- The live local application is at `http://localhost:3000`; `/api/health/ready` reported `ready` after the integration checks.
- Login API: `POST /api/auth/sign-in`. Bruno signs in using environment variables; do not put the demo password in notes or source files.
- `pnpm run test:bruno` passed all 36 requests and 40 checks against the running stack, including sign-in, upload, worker processing, fields, corrections, SSE replay, and sign-out.
- `pnpm run test:browser` passed all 8 real-stack browser scenarios. These covered SSE updates, identity isolation, folders, mixed/scanned/native PDF evidence, OCR skip and correction, Redis/outbox recovery, and worker delivery reclaim.
- The browser test for competing run starts must stop the worker before issuing simultaneous requests; otherwise a fast worker may finish the first run before the second request is checked.
- Worker log follow-up: a real project-plan PDF contained U+0000 in extracted native text, causing PostgreSQL JSONB `unsupported Unicode escape sequence` during inspection. Native and OCR text now remove U+0000 while preserving the original file; regression tests cover both paths.
- Gemini was configured as Jev (`gemini-3.8-flash`). The Gemini model-list endpoint returned HTTP 200 and listed it as `models/gemini-3.8-flash`; official OpenAI-compatible examples use the bare model ID. Generation on a synthetic invoice timed out at both 30 and 90 seconds; a later attempt returned HTTP 503. Worker logs now record sanitized elapsed time and error type. The tested run completed as `classification=pending`, `readiness=Partially ready`; a successful Gemini inference is not yet verified. Do not claim Jev works until a model call returns a valid classification.
- The interface now uses a Zamp visual system: deep evergreen navigation, leaf-green actions, pale paper surfaces, compact status colors, and source-first document review. Tokens and interaction rules are in `docs/design-system.md`; the app metadata and login use “Zamp — Invoice intelligence.”
- `npx ui-skills` was requested and invoked. For the design pass, use a distinct product visual identity, responsive layouts, keyboard-visible focus, reduced-motion support, and concise task-focused copy.

## Architecture choices recorded during discussion

- Use configuration for OCR provider/model, thresholds, page limits, and processing behavior so these can change without rewriting engine logic.
- OCR is one engine in the pipeline. If an OCR region cannot be processed after configured attempts, record a warning and skip that region; keep processing the rest of the invoice and make unreadable content affect readiness.
- Processing status is streamed to the signed-in user's SSE subscription. Persist events in PostgreSQL so reconnecting clients can replay missed updates; Redis pub/sub is a wake-up path, not the durable event history.
- Keep the API collection in `bruno/`; update it when public API contracts change.
- User discussed a roughly $3/month, 1 CPU / 2 GB VPS. Treat that as a deployment constraint to validate against real OCR/classification providers, not as proof the whole stack fits or provider calls are free.
- Jev/model selection and whether hosted GPU inference will be used are still discussion items; do not mark either as configured based only on local pipeline completion.

## Three issues to solve

### 1. Invoice mismatches and exceptions

Problem: invoice prices, quantities, or totals differ from the purchase order, or required information is missing.

Intended behavior: extract the invoice, identify the relevant PO, compare the values, and show the exact discrepancy and evidence. Apply documented tolerance rules; send ambiguous cases for human review.

Example: 10 chairs billed at ₹4,800 each against an agreed ₹4,500 each → show the ₹3,000 difference and hold if it exceeds the chosen tolerance.

### 2. Slow approvals and unclear next steps

Problem: invoices wait because reviewers cannot quickly understand what is blocking approval or who needs to act.

Intended behavior: show each processing stage, a clear final status, reasons, and the next action. Provide run history and a review queue so blocked invoices are visible.

Boundary: automated approval routing, notifications, and human-review actions still need discussion. A dashboard alone does not resolve an approval bottleneck.

### 3. Duplicate invoices and double-payment risk

Problem: the same invoice is submitted again, possibly with a different filename or slightly altered invoice number.

Intended behavior: compare submissions with invoice history; detect exact duplicates and flag possible near duplicates with supporting evidence. Do not assume matching amount and date alone prove a duplicate.

Boundary: this build produces an approval recommendation; actual payment execution is not currently in scope.

## Submission requirements checked against the candidate guide

- One week; Day 7 submission consists of a live runnable process link and a demo video of at most five minutes. Exact coordinator deadline is not confirmed.
- The process must execute on real inputs, rather than simulate execution. Realistic synthetic invoice PDFs and PO data are allowed.
- Show execution stages and a dashboard with run history, status, and outputs; the UI is part of the grade.
- Design and implement 2–4 meaningful edge-case scenarios. These scenarios are distinct from the three business issues above and remain to be selected.
- Video: show the happy path and at least one edge case; explain decisions for a nontechnical buyer.
- Prepare for a live interview demo without slides.
- Zamp and Pace tools are prohibited.

## Suggestions awaiting decisions

- The initial suggestion of Python/FastAPI, React, and SQLite was superseded by the implemented Next.js, PostgreSQL, Redis, MinIO, and Python worker structure.
- Suggested business design: AI extracts information and may explain results; explicit, auditable rules make the invoice/PO decision. The full PO/vendor matching workflow is not yet finalized in the running pipeline.
- Still decide invoice fields, country/currency/tax scope, tolerances, required reference data, duplicate policy, review workflow, model/provider, hosting, and two-way versus three-way matching.
- Bank-detail fraud checks, OCR fallback, and cumulative billing against a PO were discussed as possible extensions, not committed requirements.
- Current workspace contains the candidate-guide PDF, runnable local stack, invoice fixtures, Bruno collection, architecture guides, and this context file.

## Research informing scope

- Ardent Partners, State of AP 2026: slow invoice/payment approvals and high exception levels were joint top challenges, each cited by 48% of respondents. This is a percentage of respondents, not a percentage of erroneous invoices.
  https://ardentpartners.com/P26/ArdentPartners-TheStateofAP2026-AI-Rising-Multi-FINAL.pdf
- Oracle matching controls describe price, quantity, and amount tolerances and matching holds:
  https://docs.oracle.com/en/cloud/saas/financials/fafpa/configure-matching-controls.html
- Oracle duplicate detection illustrates checks beyond exact invoice-number matching:
  https://docs.oracle.com/cd/A60725_05/html/comnls/us/ap/duplinv.htm
- AFP 2026 survey: 76% of surveyed organizations experienced attempted or actual payments fraud in 2025. This statistic covers payments broadly, not just invoice fraud. Fraud was discussed but is not one of the three selected issues.
  https://www.financialprofessionals.org/training-resources/resources/survey-research-economic-data/Details/payments-fraud

## Context provenance

Read Claude Code's latest workspace session, `6d0c2049-eeda-4fd4-913e-2f96c2325d12`, and its project notes, then checked the candidate-guide PDF directly. This file records the subsequent discussion with Codex as well.
