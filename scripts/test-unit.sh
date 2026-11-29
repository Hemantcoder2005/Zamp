#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
py="${PYTHON_BIN:-.venv/bin/python}"
if [[ -x "$py" ]]; then
  "$py" -m pytest worker/tests -q
else
  docker compose --project-name invoice-workspace-dev --env-file .env -f compose.yaml -f infra/compose.dev.yaml run --rm --no-deps -v "$PWD/bruno:/app/bruno:ro" worker python -m pytest worker/tests -q
fi
node web/tests/readiness.test.mjs
if [[ -d web/node_modules/@electric-sql/pglite ]]; then
  (cd web && node tests/api.test.mjs)
else
  docker compose --project-name invoice-workspace-dev --env-file .env -f compose.yaml -f infra/compose.dev.yaml exec -T web node tests/api.test.mjs
fi
