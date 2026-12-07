#!/usr/bin/env bash
# Upload the built web app (web/dist) to the frontend bucket of the cloud deployment (CloudFront serves it on /*).
#
#   pnpm build
#   scripts/upload-web.sh <FrontendBucketName> [aws cli options, e.g. --profile <name> or --dryrun]
#
# <FrontendBucketName> is an output of the Kiloframe stack. Cache-Control matches what the local server sends:
#   assets/*   (content-hashed file names)  public, max-age=31536000, immutable
#   everything else, index.html included    no-cache
# Hashed assets are uploaded first and never deleted here, so a tab still running the previous index.html can load its
# chunks; index.html goes last. Other files that are no longer in web/dist are removed.
set -euo pipefail

if [ $# -lt 1 ] || [[ "$1" == -* ]]; then
  echo "usage: $0 <FrontendBucketName> [aws cli options]" >&2
  exit 2
fi
BUCKET="$1"
shift
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST="$ROOT/web/dist"
if [ ! -f "$DIST/index.html" ]; then
  echo "no $DIST/index.html: run 'pnpm build' first" >&2
  exit 1
fi

LONG='public, max-age=31536000, immutable'
if [ -d "$DIST/assets" ]; then
  aws s3 sync "$DIST/assets" "s3://$BUCKET/assets" --cache-control "$LONG" --only-show-errors "$@"
fi
# cp (not sync) so files whose content did not change still get the current Cache-Control
aws s3 cp "$DIST" "s3://$BUCKET" --recursive --exclude 'assets/*' --exclude 'index.html' --cache-control 'no-cache' --only-show-errors "$@"
aws s3 cp "$DIST/index.html" "s3://$BUCKET/index.html" --cache-control 'no-cache' --content-type 'text/html; charset=utf-8' --only-show-errors "$@"
# Remove what is no longer built (outside assets/)
aws s3 sync "$DIST" "s3://$BUCKET" --exclude 'assets/*' --delete --only-show-errors "$@"
echo "uploaded $DIST to s3://$BUCKET"
