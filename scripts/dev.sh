#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/init-env.mjs
if ! docker info >/dev/null 2>&1; then
  echo 'Docker is unavailable. Start Docker and give your user access to its daemon, then run pnpm run dev again.' >&2
  exit 1
fi
stack=(docker compose --project-name invoice-workspace-dev --env-file .env -f compose.yaml)
# Build locally; on a small VPS use prebuilt images and the deployment guide.
"${stack[@]}" build
"${stack[@]}" up -d --wait
printf '\nInvoice workspace: %s\nSign in: demo@demo.com / demo123\nStop everything: pnpm run stop\n\n' "$(sed -n 's/^APP_ORIGIN=//p' .env | head -1)"
"${stack[@]}" logs -f web worker
