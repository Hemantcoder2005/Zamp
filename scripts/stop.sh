#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ! -f .env ]]; then echo 'No local stack has been configured.'; exit 0; fi
docker compose --project-name invoice-workspace-dev --env-file .env -f compose.yaml -f infra/compose.dev.yaml down --remove-orphans
echo 'Development containers and network stopped. Invoice data is preserved in Docker volumes.'
