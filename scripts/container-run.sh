#!/usr/bin/env bash
# Build and run the Kiloframe container without docker compose (published on 127.0.0.1 only).
#
#   scripts/container-run.sh                  # build + run in the foreground → http://localhost:8787
#   KILOFRAME_PORT=9000 scripts/container-run.sh   # other host port
#
# Mounts: a named volume for data, ~/.aws read-only for credentials, and config/models.local.yaml if present.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENGINE="${CONTAINER_ENGINE:-$(command -v docker || command -v podman || true)}"
[ -n "$ENGINE" ] || { echo "docker or podman is required" >&2; exit 1; }
PORT="${KILOFRAME_PORT:-8787}"
"$ENGINE" build -t kiloframe:local "$ROOT"
ARGS=(--rm -it --name kiloframe -p "127.0.0.1:${PORT}:8787" -v kiloframe-data:/app/data
  -e "KILOFRAME_ALLOWED_HOSTS=localhost:${PORT},127.0.0.1:${PORT}")
[ -d "$HOME/.aws" ] && ARGS+=(-v "$HOME/.aws:/home/node/.aws:ro")
[ -f "$ROOT/config/models.local.yaml" ] && ARGS+=(-v "$ROOT/config/models.local.yaml:/app/config/models.local.yaml:ro")
for v in AWS_PROFILE AWS_REGION AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN HF_TOKEN; do
  [ -n "${!v:-}" ] && ARGS+=(-e "$v")
done
echo "Kiloframe → http://localhost:${PORT}  (first login: admin / password)"
exec "$ENGINE" run "${ARGS[@]}" kiloframe:local
