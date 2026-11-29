# Setup and deployment

## Local development

1. Install Docker Engine with Compose v2, start Docker, and ensure `docker info` works as your current user. Install Node.js 22+ and pnpm. Keep at least 4 GB of free RAM for image building and development; this is separate from the unverified 2 GB production target.
2. In the checkout root run `pnpm run dev`. No host PostgreSQL, Redis, MinIO, or Python installation is needed. First startup downloads packages/images. Later invocations reuse Docker's build cache.
3. Visit `http://localhost:3000`. Use `demo@demo.com` / `demo123`.
4. Upload one PDF or several ordered PNG/JPEG images. Maximum combined file size is 20 MB, maximum pages 40. These limits live in `config/pipeline.yaml`.
5. Preview the originals, reorder with the labeled Move up/Move down controls, confirm the order, and click Process. Uploading alone does not dispatch a job: confirmation and Process are deliberate steps.
6. Run `pnpm run stop` to remove this development stack's containers/network, preserving volumes. Ctrl-C while following logs leaves services running; use stop for full shutdown.

The generated `.env` has random infrastructure credentials, loopback web binding, an HTTP local origin, and insecure-cookie mode for local HTTP only. `.env.local.example` and `.env.vps.example` are blank-credential templates. Never copy local HTTP cookie settings to HTTPS deployment. Existing `.env` files are preserved. Development overrides the production Node.js heap limit with a 1536 MB heap inside a 2 GB web-container limit. Set `DEV_WEB_HEAP_MB` and `DEV_WEB_MEMORY_LIMIT` in `.env` to adjust these together; leave room above the heap for native allocations and child processes. The 2 GB VPS target applies to the prebuilt production stack, not development compilation.

All development commands use the same Compose project name, `invoice-workspace-dev`, the same two Compose files, and the same `.env`. Stop never guesses container names or touches unrelated Compose projects.

Useful commands from the checkout root:

```sh
docker compose -p invoice-workspace-dev --env-file .env -f compose.yaml -f infra/compose.dev.yaml ps
docker compose -p invoice-workspace-dev --env-file .env -f compose.yaml -f infra/compose.dev.yaml logs -f worker
docker compose -p invoice-workspace-dev --env-file .env -f compose.yaml -f infra/compose.dev.yaml restart worker
```

Worker code changes need the last command. Pipeline configuration changes are captured when the **next run is created**; past runs retain their effective configuration. Changes to `.env` require container recreation; rerun `pnpm run dev`.

Bootstrap is repeatable: SQL migration names are recorded in `schema_migrations`, a PostgreSQL advisory transaction lock serializes migration application, the bucket is created only if absent, and the demo account is inserted only if absent. Existing passwords are preserved. To seed different initial demo credentials, set `DEMO_EMAIL`/`DEMO_PASSWORD` before the first bootstrap. There is no public registration API.

## Test the application

Start the stack first, then:

```sh
pnpm run test:unit
npm install -g @usebruno/cli
pnpm run test:bruno
pnpm run test:browser
```

The Bruno command uses an installed host CLI or downloads the CLI inside the development web container. The unit command uses the existing checkout Python environment when available; otherwise it runs pytest in the worker image. API integration runs against embedded PostgreSQL with transport doubles. The browser command runs inside the development web container, installs Chromium and OS libraries there, and connects to the real web/worker/infrastructure stack. It creates one temporary second user and removes it afterward. It leaves synthetic test documents in the demo library for inspection.

The host controller stops/starts only this stack's worker and Redis for recovery tests. No Docker socket is exposed to the web app or browser. Use an idle development stack because those tests deliberately interrupt processing. HTML reports are written under `artifacts/browser/report`. Browser testing needs additional RAM and is intended for a development machine, not the 2 GB VPS.

Bruno GUI: open `bruno/`, select local, fill the empty email/password variables, enable cookies, then run the collection. `pnpm run test:bruno` supplies the requested demo credentials to the CLI. For the VPS environment fill your deployment URL and credentials. IDs are chained automatically; the run polling request fails if processing does not complete within three minutes.

## Production on the VPS

The application consists of five containers. HTTPS terminates at a host Caddy reverse proxy. PostgreSQL, Redis and MinIO have no published ports. The web service binds only to loopback. All five containers join the network named by `NETWORK_NAME`.

1. On a build machine of the **same CPU architecture** as the VPS, create a build `.env` and run:

   ```sh
   docker compose --env-file .env build web worker
   docker save invoice-web:local invoice-worker:local | gzip > invoice-images.tar.gz
   ```

   Transfer the image archive and checkout to the VPS. Alternatively push the images to your private registry and set `WEB_IMAGE` and `WORKER_IMAGE` to immutable tags/digests. Do not build on the 1 CPU, 2 GB VPS.

2. On the VPS, copy `.env.vps.example` to `.env`. Set fresh PostgreSQL, Redis and MinIO secrets. Put URL-encoded PostgreSQL/Redis passwords into their connection URLs. Set the exact public HTTPS `APP_ORIGIN`, `SESSION_SECURE=true`, a unique `NETWORK_NAME`, and provider settings. Leave `WORKER_REPLICAS=1`. The requested weak demo login is suitable only for a controlled interview demo; use a private firewall/allowlist or change its initial password before public exposure.
3. Load images, start infrastructure, apply migrations and initialize storage, then start the two application containers:

   ```sh
   gunzip -c invoice-images.tar.gz | docker load
   docker compose --env-file .env up -d --wait postgres redis minio
   docker compose --env-file .env run --rm --no-deps web npm run bootstrap
   docker compose --env-file .env up -d --no-build --wait web worker
   ```

4. Point your domain's DNS at the VPS. Install Caddy on the host, replace `invoices.example.com` in `infra/Caddyfile`, and use that site configuration. Allow ports 80/443 for certificate issuance and HTTPS. The proxy must stream SSE without response buffering; the supplied Caddy config sets immediate flushing.
5. Check `/api/health` and `/api/health/ready`, sign in over HTTPS, and perform the demo with a real scanned invoice. Record the resource measurements below before using the VPS for the interview.

Production shutdown: `docker compose --env-file .env down --remove-orphans`. This is separate from the development project shut down by `pnpm run stop`. Never add `--volumes` unless you intend to delete stored data.

## Required deployment measurement

**The 2 GB memory budget and hosted PaddleOCR contract are unverified assumptions.** The configured production container ceilings total 1.5 GiB; they are ceilings, not measured usage or a guarantee that the host stays healthy. Each worker replica adds a separate 512 MiB ceiling. Keep one replica until you measure.

```sh
bash scripts/measure.sh
```

While the logger runs, upload and process a real scanned invoice through the deployed stack. Stop the logger afterward with Ctrl-C. Save the run ID, page count, upload size, actual OCR model/version, end-to-end duration, stage duration, maximum observed memory samples, and any failures in `docs/measurement-template.md`. The CSV logger samples `docker stats`; sampling can miss short peaks, so also inspect cgroup `memory.peak` per container as shown in that template. The existing synthetic unit timings are not a VPS benchmark.

Back up PostgreSQL and MinIO volumes together. Redis is a recoverable delivery transport, but retained events, observations and originals are not disposable. Migration files are append-only once deployed; add a new numbered migration for future schema changes.
