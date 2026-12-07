#!/usr/bin/env bash
# SageMaker runs `docker run <image> serve`; start the adapter (weights download in the background).
set -euo pipefail
export HF_HOME="${HF_HOME:-/tmp/hf}"
# Images built with extras (MUSE_EXTRAS) run in the venv that ships PyTorch (upscaling etc. are scheduled in the same process)
if [ -x /opt/venv/bin/python ]; then exec /opt/venv/bin/python /opt/program/serve.py; fi
exec python3 /opt/program/serve.py
