# Document chat and the in-application MCP layer

## Product flow

`/dashboard` presents the real private library, current readiness counts, Jev classifications, recent uploads and processing activity. `/drive` contains folders, filters, a grid/list switch and invoice actions. Each document lives at `/documents/:id`, with the original, fields, page findings, immutable attempt history and honest stage checks. `/profile` is separate. `/chat` starts a whole-library conversation; choosing documents narrows it before the conversation starts. `/chat/:id` persists its questions, answers and source references. Browser Back works between these pages. The shared workspace layout retains one authenticated EventSource connection.

There is no Runs navigation item. Active/queued work appears in the top-bar activity popover; each invoice retains its own processing history. The activity icon spins only while there is active work and respects reduced-motion preferences.

## Honest evidence answers

Chat retrieves current corrected field values and readable page evidence from owned documents. It saves citations containing the original document ID, run, page ID, display/original page numbers and document revision. A correction never overwrites the machine reading. Old answers keep the evidence snapshot they cited; a new question retrieves the latest revision. Citations open the relevant document page.

Direct find/search requests return evidence immediately without waiting on a generative model. Ambiguous readings and missing required fields are disclosed alongside unread pages. Without a working answer model, chat returns a clearly labeled **Evidence search** response. It does not simulate AI output. With `CHAT_ENDPOINT`, `CHAT_API_KEY` and `CHAT_MODEL` configured, the server requests a grounded structured answer. These settings fall back to the configured Jev endpoint/key/model. The request times out after 15 seconds and falls back to the saved evidence results. Invalid or invented citation IDs are rejected. Provider answers are labeled **AI · with sources** and still require source review for important details.

Retrieval is intentionally bounded: at most 30 candidate documents are inspected, and at most eight matching documents contribute detailed evidence. Limited coverage and unread/unfinished pages are disclosed. It is not an exhaustive accounting engine: it does not infer payment status or add totals across invoices/currencies. A library may contain duplicate invoices; this phase does not establish paid amounts or business approval.

## Shared tool functions, not another service

The web process exposes authenticated JSON-RPC at `POST /api/mcp`. The same document-tool implementation supports chat retrieval. Authentication uses the existing HttpOnly session; no caller-selected user ID is accepted. The endpoint validates browser origins and enforces ownership again for every document. These are read-only tools:

- `workspace_overview`: library counts, recent documents and active work.
- `find_documents`: search document names, suppliers, invoice numbers and readiness.
- `document_evidence`: read corrected fields, readable text and content-gap disclosures for an owned document.

The endpoint implements initialization, ping, tool discovery and tool calls using MCP Streamable HTTP JSON responses. `GET /api/mcp` returns 405 because no additional server-initiated stream is needed. The existing `/api/events` remains the one browser workspace stream. The v1 connector requires the authenticated cookie; external-client OAuth/token onboarding is not implemented. Never describe it as an anonymous or publicly authorized connector.

References: [MCP transport](https://modelcontextprotocol.io/specification/2025-03-26/basic/transports), [MCP tools](https://modelcontextprotocol.io/specification/2025-03-26/server/tools). There are still five Docker services.

## Application APIs

- `GET /api/workspace`
- `GET /api/chats`, `POST /api/chats` with optional `document_ids` (empty means the whole library).
- `GET /api/chats/:id`
- `POST /api/chats/:id/messages` with `content`.
- `POST /api/mcp`; `GET /api/mcp` advertises 405.

Migration `002_document_chat.sql` adds private conversations and ordered user/assistant messages. Run the existing bootstrap to apply it. Every public route has a request in the existing Bruno collection. Tests cover private counts, cross-user denial through tools and conversations, current-correction citations and persisted message pairs.
