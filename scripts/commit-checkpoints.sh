#!/usr/bin/env bash
# Run from the host terminal when the agent sandbox mounts .git read-only.
set -euo pipefail
cd "$(dirname "$0")/.."
dry_run=false
case "${1:-}" in
  '') ;;
  --dry-run) dry_run=true ;;
  *) echo 'Usage: bash scripts/commit-checkpoints.sh [--dry-run]' >&2; exit 2 ;;
esac
if ! git diff --cached --quiet; then
  echo 'The index already contains staged changes. Finish or unstage them before running this checkpoint script.' >&2
  exit 1
fi
if [[ "$dry_run" == false ]]; then
  git var GIT_AUTHOR_IDENT >/dev/null
  git var GIT_COMMITTER_IDENT >/dev/null
fi
checkpoint() {
  local title="$1" description="$2" validation="$3"
  shift 3
  printf '\n%s\n' "$title"
  if [[ "$dry_run" == true ]]; then
    printf '  %s\n' "$@"
    return
  fi
  git add -- "$@"
  if git diff --cached --quiet; then
    echo 'No changes for this checkpoint; skipping.'
    return
  fi
  git diff --cached --check
  if git diff --cached --name-only | rg -q '(^|/)(node_modules|\.next|\.venv[^/]*|artifacts|__pycache__)(/|$)|(^|/)\.env$'; then
    echo 'Refusing to commit credentials, dependencies, or generated runtime files. Review the index.' >&2
    exit 1
  fi
  git diff --cached --stat
  git commit -m "$title" -m "$description" -m "$validation"
}
checkpoint \
  'feat(db): establish invoice schema and pipeline configuration' \
  'Add versioned ownership, document/page, run/outbox, evidence, correction and per-user event contracts. Version effective pipeline settings and provide empty-credential deployment templates.' \
  'Validation: SQL migration applies to PostgreSQL via PGlite and creates 14 application tables. This foundation checkpoint does not yet launch the application stack.' \
  .gitignore .dockerignore .env.example .env.local.example .env.vps.example config db
checkpoint \
  'feat(worker): add resumable evidence-based invoice processing' \
  'Implement Redis Streams consumption/reclaim, per-run PostgreSQL advisory locks, repeatable stages and transactional events. Inspect native/scanned/mixed pages; skip failed OCR regions, allow one quality retry, preserve evidence, adapt Jev classification and compute readiness. Include synthetic fixtures and pipeline tests.' \
  'Validation: 17 Python pipeline tests pass on actual PDF fixtures with provider doubles. Docker worker execution, real hosted providers and VPS resources remain unverified.' \
  worker bruno/fixtures scripts/make-fixtures.py
checkpoint \
  'feat(web): add private invoice workspace and recoverable live updates' \
  'Implement email/password sessions, private folders/uploads, original previews, confirmed page ordering, queued processing, shared SSE replay, document review, evidence-backed fields, revisioned corrections and search. Add the Next.js application image, bootstrap and API/browser test definitions.' \
  'Validation: Next.js production build, 4 readiness tests and 12 PostgreSQL-backed API scenarios pass. API transport doubles do not establish real Redis/MinIO delivery. The 8 real-stack browser scenarios are prepared but have not run in the sandbox.' \
  web
checkpoint \
  'chore(dev): add stack commands, API collection and verification guides' \
  'Provide pnpm dev/stop for the five-service Docker stack, consistent Compose project ownership, migration/bucket initialization, resource measurement and unit/Bruno/browser test commands. Document setup, provider contracts, recovery, demo steps and explicit deployment verification gaps.' \
  'Validation: shell syntax, production/development Compose configuration, Playwright test discovery and the local test suite pass. Docker startup/shutdown, Bruno and browser execution are blocked by sandbox permissions; fresh image builds and deployment assumptions remain unverified.' \
  compose.yaml infra package.json scripts bruno docs README.md
if [[ "$dry_run" == false ]]; then
  printf '\nLatest checkpoint commits:\n'
  git log -4 --oneline
  printf '\nRemaining working-tree changes:\n'
  git status --short
fi
