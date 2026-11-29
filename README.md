# Invoice workspace

A private invoice workspace with a dashboard, organized My Drive, source-linked document review and saved document conversations. Built with Next.js, a Python worker, PostgreSQL, Redis Streams, and MinIO. Originals, page order, processing attempts, field evidence, corrections, and text search stay connected through one document ID.

From this directory:

```sh
pnpm run dev
```

Open **http://localhost:3000** and sign in with **demo@demo.com / demo123**. The command creates a local `.env` with random infrastructure secrets, builds both application images, starts the infrastructure, applies migrations, initializes the private bucket, seeds the single demo account, and starts the app and worker. It follows logs; Ctrl-C exits log following. Services stay running until:

```sh
pnpm run stop
```

Stop removes this project's development containers and network. Persistent volumes keep invoices and accounts for the next start. Source changes in `web/app`, `web/lib`, `worker`, and `config` are mounted into the development stack. Next.js reloads web changes; restart the worker after Python changes with the Compose command in the guide.

Requirements: Node.js 22+ with pnpm, Docker Engine, Docker Compose 2.24+ with `include` support, and initial network access to pull images and install packages. Development needs more memory than the proposed production VPS because Next.js compiles on demand. Application dependencies live inside the images; `pnpm install` is not required before `pnpm run dev`.

```sh
pnpm run test:unit      # engines, readiness, PostgreSQL-backed in-process APIs
pnpm run test:bruno     # all public APIs; uses host Bruno or downloads CLI in web container
pnpm run test:browser   # real stack; installs Chromium inside development web container
pnpm test              # all three suites, fail immediately if any suite fails
```

OCR and Jev start unconfigured. Native text and evidence search work immediately; classification is honestly marked pending. Configure provider endpoints and model in `.env` to enable external processing. Test fixtures are synthetic; upload a real invoice to validate your chosen providers.

- [Clean-checkout setup and VPS deployment](docs/setup.md)
- [Architecture and recovery](docs/architecture.md)
- [Provider contracts and API choices](docs/providers.md)
- [Repeatable demo](docs/demo.md)
- [Document chat and the in-application MCP tools](docs/chat-and-mcp.md)
- [Interface pages and component system](docs/design-system.md)
- [Public API inventory](docs/api.md)
- [Verification results and remaining checks](docs/verification.md)

The interface uses separate routes: `/dashboard`, `/drive`, `/documents/:id`, `/chat`, `/chat/:id`, `/profile`, and `/login`. Processing activity lives in the top bar; each document keeps its own history. Chat searches the whole library by default, with an optional invoice scope and original-page citations. If the answer model is unavailable, replies are labeled Evidence search and preserve content-gap warnings.
