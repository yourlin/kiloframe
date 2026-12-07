#!/usr/bin/env bash
# SageMaker runs `docker run <image> serve`; start the adapter (weights are already at /opt/ml/model, nothing is installed
# or downloaded here). Any other command runs as given (e.g. `docker run <image> python -c ...` for debugging).
set -euo pipefail
if [ "$#" -eq 0 ] || [ "$1" = "serve" ]; then
  exec /opt/venv/bin/python /opt/program/serve.py
fi
exec "$@"
