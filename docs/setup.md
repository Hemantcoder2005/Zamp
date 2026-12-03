# Setup and deployment

## Local development

1. Install Docker Engine with Compose v2, start Docker, and ensure `docker info` works as your current user. Install Node.js 22+ and pnpm. Keep at least 4 GB of free RAM for local image building; this is separate from the unverified 2 GB production target.
2. In the checkout root run `pnpm run dev`. No host PostgreSQL, Redis, MinIO, or Python installation is needed. First startup downloads packages/images. Later invocations reuse Docker's build cache.
3. Visit `http://localhost:3000`. Use `demo@demo.com` / `demo123`.
4. Upload one PDF or several ordered PNG/JPEG images. Maximum combined file size is 20 MB, maximum pages 40. These limits live in `config/pipeline.yaml`.
5. Preview the originals, reorder with the labeled Move up/Move down controls, confirm the order, and click Process. Uploading alone does not dispatch a job: confirmation and Process are deliberate steps.
6. Run `pnpm run stop` to remove this development stack's containers/network, preserving volumes. Ctrl-C while following logs leaves services running; use stop for full shutdown.

The generated `.env` has random infrastructure credentials, `WEB_BIND=0.0.0.0`, an HTTP local origin, and insecure-cookie mode for local HTTP only. `.env.local.example` and `.env.vps.example` are blank-credential templates. Never copy local HTTP cookie settings to HTTPS deployment. Existing `.env` files are preserved. The app runs from built images, so rerun `pnpm run dev` after source changes. The 2 GB VPS target remains unverified.

All development commands use the same Compose project name, `invoice-workspace-dev`, the single `compose.yaml`, and the same `.env`. Stop never guesses container names or touches unrelated Compose projects.

Useful commands from the checkout root:

```sh
docker compose -p invoice-workspace-dev --env-file .env -f compose.yaml ps
docker compose -p invoice-workspace-dev --env-file .env -f compose.yaml logs -f worker
docker compose -p invoice-workspace-dev --env-file .env -f compose.yaml restart worker
```

Worker code changes need an image rebuild; rerun `pnpm run dev`. Pipeline configuration changes are captured when the **next run is created**; past runs retain their effective configuration. Changes to `.env` also require container recreation.

Bootstrap is repeatable: SQL migration names are recorded in `schema_migrations`, a PostgreSQL advisory transaction lock serializes migration application, the bucket is created only if absent, and the demo account is inserted only if absent. Existing passwords are preserved. To seed different initial demo credentials, set `DEMO_EMAIL`/`DEMO_PASSWORD` before the first bootstrap. There is no public registration API.

## Test the application

Start the stack first, then:

```sh
pnpm run test:unit
npm install -g @usebruno/cli
pnpm run test:bruno
pnpm run test:browser
```

The Bruno command uses an installed host CLI or downloads the CLI in a temporary web-image container. The unit command uses the existing checkout Python environment when available; otherwise it runs pytest in the worker image. API integration runs against embedded PostgreSQL with transport doubles. The browser command runs in a temporary web-image container on the same Docker network, installs Chromium and OS libraries there, and connects to the real stack. It creates one temporary second user and removes it afterward. It leaves synthetic test documents in the demo library for inspection.

The host controller stops/starts only this stack's worker and Redis for recovery tests. No Docker socket is exposed to the web app or browser. Use an idle development stack because those tests deliberately interrupt processing. HTML reports are written under `artifacts/browser/report`. Browser testing needs additional RAM and is intended for a development machine, not the 2 GB VPS.

Bruno GUI: open `bruno/`, select local, fill the empty email/password variables, enable cookies, then run the collection. `pnpm run test:bruno` supplies the requested demo credentials to the CLI. For the VPS environment fill your deployment URL and credentials. IDs are chained automatically; the run polling request fails if processing does not complete within three minutes.

## Production with Coolify

The application consists of five containers from one `compose.yaml`. All five join the network named by `NETWORK_NAME`. PostgreSQL, Redis and MinIO have no published ports. Only `web` publishes `${WEB_BIND}:${WEB_PORT}`; `WEB_BIND=0.0.0.0` binds every host interface. The `web` service carries explicit Traefik labels for `PUBLIC_DOMAIN` (default `zamp.hemantnarula.in`) and its `www` hostname, targeting internal port 3000. Coolify's proxy must join the network named by `NETWORK_NAME` to use that route.

1. Point the domain's DNS record to the Coolify server. In Coolify, create a Git-based Docker Compose application with `compose.yaml` at the repository root. Select `web` for the domain and set its internal target port to `3000`. Choose an `https://` domain so Coolify manages TLS.
2. Set the Compose variables in Coolify's Environment Variables view. Use `.env.vps.example` as the list: fresh PostgreSQL, Redis and MinIO credentials; URL-encoded passwords in `DATABASE_URL` and `REDIS_URL`; `APP_ORIGIN=https://your-domain` exactly as the browser sees it; `SESSION_SECURE=true`; a unique `NETWORK_NAME`; `WEB_BIND=0.0.0.0`; and the desired `WEB_PORT`. Set provider credentials as needed. Use `WORKER_REPLICAS=1` until resources are measured. Set a strong `DEMO_PASSWORD` before public access.
3. Deploy. The web container waits for PostgreSQL and Redis health, applies migrations, initializes the private MinIO bucket and demo account, then starts Next.js. The worker starts after the web health check passes. Check the Coolify deployment and runtime logs, then open `https://your-domain/api/health/ready`.

The published host port also allows direct `http://server-ip:WEB_PORT` access outside Coolify's HTTPS route. Restrict that port with the server firewall if direct access is not intended. DNS alone does not provide HTTPS or restrict the published port.

If the VPS is too small to build the images, build on a machine of the **same CPU architecture**, push the images to a private registry, and set `WEB_IMAGE` and `WORKER_IMAGE` in Coolify to immutable tags or digests. Keep the Compose file as the deployment definition. Test a real scanned invoice and record resource measurements before using the VPS for the interview.

## Required deployment measurement

**The 2 GB memory budget and hosted PaddleOCR contract are unverified assumptions.** The configured production container ceilings total 1.5 GiB; they are ceilings, not measured usage or a guarantee that the host stays healthy. Each worker replica adds a separate 512 MiB ceiling. Keep one replica until you measure.

```sh
bash scripts/measure.sh
```

While the logger runs, upload and process a real scanned invoice through the deployed stack. Stop the logger afterward with Ctrl-C. Save the run ID, page count, upload size, actual OCR model/version, end-to-end duration, stage duration, maximum observed memory samples, and any failures in `docs/measurement-template.md`. The CSV logger samples `docker stats`; sampling can miss short peaks, so also inspect cgroup `memory.peak` per container as shown in that template. The existing synthetic unit timings are not a VPS benchmark.

Back up PostgreSQL and MinIO volumes together. Redis is a recoverable delivery transport, but retained events, observations and originals are not disposable. Migration files are append-only once deployed; add a new numbered migration for future schema changes.
