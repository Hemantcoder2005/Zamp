#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if command -v bru >/dev/null; then
  cd bruno
  bru run --env local --env-var email=demo@demo.com --env-var password=demo123 --bail
else
  docker compose --project-name invoice-workspace-dev --env-file .env -f compose.yaml run --rm --no-deps \
    -v "$PWD/bruno:/app/bruno:ro" web sh -c 'cd /app/bruno && npx --yes @usebruno/cli run --env local --env-var base_url=http://web:3000 --env-var email=demo@demo.com --env-var password=demo123 --bail'
fi
