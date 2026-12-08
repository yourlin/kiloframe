#!/usr/bin/env bash
# Synthesize every stack with made-up parameters (no AWS credentials, nothing deployed).
# Set CDK_SYNTH_OUT to keep the templates. The account, Region names and image URIs below are placeholders that match no real deployment.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$tmp/key.pem" 2>/dev/null
KILOFRAME_CDK_MEDIA_PUBLIC_KEY_PEM=$(openssl pkey -in "$tmp/key.pem" -pubout)
export KILOFRAME_CDK_MEDIA_PUBLIC_KEY_PEM
fake_account=111111111111
fake_region=xx-test-1
exec node_modules/.bin/cdk synth --quiet --no-notices --no-version-reporting --output "${CDK_SYNTH_OUT:-$tmp/cdk.out}" \
  -c account=$fake_account -c region=$fake_region -c wafRegion=xx-test-2 \
  -c availabilityZones=${fake_region}a,${fake_region}b \
  -c apiImageUri=$fake_account.dkr.ecr.$fake_region.amazonaws.com/kiloframe-api:ci \
  -c tasksImageUri=$fake_account.dkr.ecr.$fake_region.amazonaws.com/kiloframe-tasks:ci \
  -c mediaImageUri=$fake_account.dkr.ecr.$fake_region.amazonaws.com/kiloframe-media:ci \
  -c renderImageUri=$fake_account.dkr.ecr.$fake_region.amazonaws.com/kiloframe-render:ci \
  -c agentImageUri=$fake_account.dkr.ecr.$fake_region.amazonaws.com/kiloframe-agent:ci \
  -c s3PrefixListId=pl-0123456789abcdef0 -c cloudFrontPrefixListId=pl-0fedcba9876543210 -c cognitoDomainPrefix=kiloframe-ci "$@"
