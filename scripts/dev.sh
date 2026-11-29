#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p artifacts/test-control artifacts/browser
node scripts/init-env.mjs
if ! docker info >/dev/null 2>&1; then
  echo 'Docker is unavailable. Start Docker and give your user access to its daemon, then run pnpm run dev again.' >&2
  exit 1
fi
stack=(docker compose --project-name invoice-workspace-dev --env-file .env -f compose.yaml -f infra/compose.dev.yaml)
# Build locally; on the small VPS use prebuilt images and the production guide.
"${stack[@]}" build
"${stack[@]}" up -d --wait postgres redis minio
"${stack[@]}" run --rm --no-deps web npm run bootstrap
"${stack[@]}" up -d --wait web worker
printf '\nInvoice workspace: http://localhost:3000\nSign in: demo@demo.com / demo123\nStop everything: pnpm run stop\n\n'
"${stack[@]}" logs -f web worker
