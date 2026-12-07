#!/usr/bin/env bash
# Kiloframe local quick start: check prerequisites, install, build and start on http://127.0.0.1:8787
#
#   scripts/quickstart.sh            # production mode (build the web app once, server serves it)
#   scripts/quickstart.sh --dev      # development mode (Vite on :5173 with hot reload + server on :8787)
#   scripts/quickstart.sh --check    # only check prerequisites
#
# The studio only listens on 127.0.0.1. To use it from another machine, open an SSH tunnel
# (ssh -L 8787:127.0.0.1:8787 <host>) instead of widening the bind address.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
MODE="start"
case "${1:-}" in
  --dev) MODE="dev" ;;
  --check) MODE="check" ;;
  "" ) ;;
  *) echo "usage: $0 [--dev|--check]" >&2; exit 2 ;;
esac

ok()   { printf '  \033[32m✔\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
fail() { printf '  \033[31m✘\033[0m %s\n' "$*"; MISSING=1; }
MISSING=0

echo "Kiloframe · checking prerequisites"
# Node.js 24+ (26 recommended, see .nvmrc)
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
  if [ "$NODE_MAJOR" -ge 24 ]; then ok "Node.js $(node -v)"; else fail "Node.js $(node -v) is too old — install Node.js 24+ (26 recommended: nvm install 26)"; fi
else
  fail "Node.js not found — install Node.js 24+ (https://nodejs.org or: nvm install 26)"
fi
# pnpm 10 via corepack (ships with Node.js)
if ! command -v pnpm >/dev/null 2>&1 && command -v corepack >/dev/null 2>&1; then
  corepack enable >/dev/null 2>&1 || true
fi
if command -v pnpm >/dev/null 2>&1; then ok "pnpm $(pnpm -v)"; else fail "pnpm not found — run: npm install -g pnpm@10.30.3  (Node.js 25+ no longer ships corepack)"; fi
# Python 3.10+ for the deployment scripts (a private venv with boto3 is created on first deploy)
if command -v python3 >/dev/null 2>&1 && python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)'; then
  ok "Python $(python3 -c 'import platform; print(platform.python_version())')"
else
  fail "Python 3.10+ not found — needed for one-click deployment to SageMaker"
fi
# Optional tools
command -v ffmpeg >/dev/null 2>&1 && ok "ffmpeg" || warn "ffmpeg not found (optional: demo-mode placeholder videos, trimming, composing)"
if command -v aws >/dev/null 2>&1 && aws sts get-caller-identity >/dev/null 2>&1; then
  ok "AWS credentials ($(aws sts get-caller-identity --query Arn --output text 2>/dev/null))"
else
  warn "No AWS credentials found — the studio starts in demo mode; configure credentials (aws configure / SSO) to deploy models"
fi
[ -f config/models.local.yaml ] && ok "local model config: config/models.local.yaml" \
  || warn "no config/models.local.yaml — only the built-in (permissively licensed) models are available; see config/models.example.yaml"

if [ "$MISSING" -ne 0 ]; then echo; echo "Install the missing prerequisites above, then re-run $0"; exit 1; fi
[ "$MODE" = "check" ] && exit 0

echo; echo "Installing dependencies (pnpm install --frozen-lockfile)"
pnpm install --frozen-lockfile

export KILOFRAME_HOST=127.0.0.1
export KILOFRAME_PORT="${KILOFRAME_PORT:-8787}"
echo
if [ "$MODE" = "dev" ]; then
  echo "Starting in development mode → http://localhost:5173 (API on http://127.0.0.1:${KILOFRAME_PORT})"
  exec pnpm dev
fi
echo "Building and starting → http://localhost:${KILOFRAME_PORT}"
echo "First login: admin / password (you will be asked to change it)."
exec pnpm start
