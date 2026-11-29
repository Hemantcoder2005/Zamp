# Public application API

All routes except sign-in and health require the HttpOnly session cookie. Mutations reject cross-origin browser requests. Known IDs never replace ownership checks. Errors use `{ "error": "message" }` with 400/401/403/404/409/413/429 or a generic 500. Every route below has a request in the single Bruno collection.

| Method | Route | Behavior |
| --- | --- | --- |
| POST | `/api/auth/sign-in` | Email/password; sets session cookie |
| POST | `/api/auth/sign-out` | Revokes session, clears cookie |
| GET | `/api/auth/session` | Current identity |
| GET / PATCH | `/api/profile` | Read/update name and company |
| GET / POST | `/api/folders` | List private folders / create name and optional parent_id |
| PATCH | `/api/folders/:id` | Rename or set parent_id; rejects self/descendant/cross-owner moves |
| GET | `/api/documents?folder_id=...` | Folder listing; absent folder_id means root; all=true lists all owned documents |
| POST | `/api/documents/upload` | Multipart files, optional name/folder_id; one PDF or ordered images |
| GET / PATCH | `/api/documents/:id` | Inspect / rename or move with name/folder_id |
| PUT | `/api/documents/:id/order` | All page_ids exactly once; confirm page order before first run |
| GET | `/api/documents/:id/files/:file` | Authenticated original binary |
| GET | `/api/documents/:id/pages/:page/preview` | Authenticated page preview; PDF preview returns 409 before inspection, original is available |
| GET / POST | `/api/documents/:id/runs` | Attempt history / queue new attempt |
| GET | `/api/runs` | Most recent 200 private attempts |
| GET | `/api/runs/:id` | Status, configuration, models, timings and result |
| POST | `/api/runs/:id/rerun` | New attempt for the same document |
| GET | `/api/runs/:id/stages` | Persisted stage results with evidence and attempts |
| GET | `/api/runs/:id/pages` | Native/scanned/mixed findings, readable text, regions, warnings, skipped flag |
| GET | `/api/runs/:id/readiness` | Ready / Partially ready / Blocked, or null while unfinished |
| GET | `/api/documents/:id/fields` | Current attempt's observations and latest corrections |
| GET | `/api/documents/:id/fields/:field/evidence` | Original-region crop for that observation |
| POST | `/api/documents/:id/fields/:field/corrections` | Append revision with value/reason; current completed attempt only |
| GET | `/api/documents/:id/search?q=...&field=...` | Current structured values and readable-text evidence, with page references and gaps |
| GET | `/api/events` | Authenticated SSE; Last-Event-ID or after cursor; once=true catches up and closes |
| GET | `/api/health` | Application availability |
| GET | `/api/health/ready` | Database schema, Redis and private bucket readiness; 503 if unavailable |
| GET | `/api/workspace` | Private dashboard counts, documents, folders, activity and stage checks |
| GET / POST | `/api/chats` | List private conversations / create with optional document_ids scope |
| GET | `/api/chats/:id` | Saved messages and evidence snapshots |
| POST | `/api/chats/:id/messages` | Ask a question; save the answer, source citations and gap disclosures |
| POST | `/api/mcp` | Authenticated initialization, ping, discovery and read-only tool calls |
| GET | `/api/mcp` | Returns 405; the MCP endpoint does not add another live stream |

Page findings expose source rectangles in original-page coordinates. Search with field restricts matches to corrected structured observations. General text search additionally returns original readable page text, which is retained as source evidence even after a field is corrected. Document chat retrieves this same evidence and preserves source citations. Payment decisions remain outside this phase.
