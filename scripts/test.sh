#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/test-unit.sh
bash scripts/test-bruno.sh
bash scripts/test-browser.sh
