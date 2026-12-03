#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
stack=(docker compose --project-name invoice-workspace-dev --env-file .env -f compose.yaml)
if ! docker info >/dev/null 2>&1; then
  echo 'Browser tests need Docker access and the stack started with pnpm run dev.' >&2
  exit 1
fi
mkdir -p artifacts/test-control
rm -f artifacts/test-control/stop-worker* artifacts/test-control/start-worker* artifacts/test-control/stop-redis* artifacts/test-control/start-redis*
# Only the host controller touches Docker. The browser container receives no Docker socket.
(
 while true; do
  for command in stop-worker start-worker stop-redis start-redis; do
   marker="artifacts/test-control/$command"
   if [[ -f "$marker" ]]; then
    case "$command" in
      stop-worker) "${stack[@]}" stop worker ;;
      start-worker) "${stack[@]}" up -d worker ;;
      stop-redis) "${stack[@]}" stop redis ;;
      start-redis) "${stack[@]}" up -d redis ;;
    esac
    rm -f "$marker"
    touch "$marker.done"
   fi
  done
  sleep 1
 done
) &
controller_pid=$!
cleanup() { kill "$controller_pid" 2>/dev/null || true; "${stack[@]}" up -d redis worker >/dev/null; }
trap cleanup EXIT
"${stack[@]}" run --rm --no-deps --user root \
  -e PLAYWRIGHT_BASE_URL=http://localhost:3000 \
  -e PLAYWRIGHT_REPORT=/app/browser-artifacts/report \
  -v "$PWD/bruno:/app/bruno:ro" \
  -v "$PWD/web/scripts/test-proxy.mjs:/app/web/scripts/test-proxy.mjs:ro" \
  -v "$PWD/artifacts/test-control:/app/test-control" \
  -v "$PWD/artifacts/browser:/app/browser-artifacts" \
  web sh -c 'node scripts/test-proxy.mjs & proxy_pid=$!; trap "kill $proxy_pid" EXIT; npx playwright install --with-deps chromium && npx playwright test'
