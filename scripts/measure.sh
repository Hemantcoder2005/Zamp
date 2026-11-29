#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p artifacts
# Production project by default; set COMPOSE_PROJECT_NAME=invoice-workspace-dev for local measurement.
project="${COMPOSE_PROJECT_NAME:-invoice-workspace}"
mapfile -t containers < <(docker ps -q --filter "label=com.docker.compose.project=$project")
if [[ ${#containers[@]} -eq 0 ]]; then echo 'No containers found for measurement project.' >&2; exit 1; fi
output="artifacts/resources-$(date -u +%Y%m%dT%H%M%SZ).csv"
echo 'utc,name,memory,percent,cpu' > "$output"
echo "Recording to $output; process a scanned invoice, then Ctrl-C to finish."
while true; do
 stamp="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
 docker stats --no-stream --format '{{.Name}},{{.MemUsage}},{{.MemPerc}},{{.CPUPerc}}' "${containers[@]}" | while IFS= read -r line; do echo "$stamp,$line"; done >> "$output"
 sleep 1
done
