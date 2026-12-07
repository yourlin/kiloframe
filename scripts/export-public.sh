#!/usr/bin/env bash
# Export the public (aws-samples) copy of this repository: every tracked file at HEAD except the paths in
# scripts/public-exclude.txt. Usage: scripts/export-public.sh <empty destination directory>
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="${1:?usage: $0 <empty destination directory>}"
mkdir -p "$DEST"
[ -z "$(ls -A "$DEST")" ] || { echo "destination $DEST is not empty" >&2; exit 1; }
cd "$ROOT"
args=()
while IFS= read -r line; do
  case "$line" in ''|'#'*) continue ;; esac
  args+=(":(exclude)$line")
done < scripts/public-exclude.txt
git ls-files -z -- . "${args[@]}" | tar --null -T - -cf - | tar -xf - -C "$DEST"
echo "exported $(git ls-files -- . "${args[@]}" | wc -l | tr -d ' ') files from $(git rev-parse --short HEAD) to $DEST"
