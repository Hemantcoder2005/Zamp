Open this folder in Bruno. There is one application collection, ordered by the checkpoint flow.

Local and VPS environment files deliberately contain empty credentials. Use the requested demo identity (`demo@demo.com`, `demo123`) locally. Cookie management must be enabled; authentication uses HttpOnly session cookies, not bearer tokens.

From the repository root, after `pnpm run dev`:

```sh
npm install -g @usebruno/cli
pnpm run test:bruno
```

The happy path uploads `fixtures/native-invoice.pdf`, saves its document/page/file IDs, confirms order, starts a run, saves the run ID, and polls that same real run. It retrieves results, previews and crops, corrects a field, verifies search, replays events, reruns, and signs out. A stopped worker makes polling fail; it does not fabricate a result.

`GET /api/events?once=true` is a finite catch-up stream for API clients. The application uses the persistent endpoint. The reconnect request uses the saved cursor as `after`; browsers also support `Last-Event-ID`. Browser tests cover persistent delivery, the exact Last-Event-ID header, two simultaneous identities, and access isolation. A temporary second identity is removed at the end of testing.

Fixtures are visibly synthetic. Regenerate them with `pnpm run fixtures` after installing PyMuPDF. Do not put real invoices or secrets in this folder.
