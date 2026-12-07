#!/usr/bin/env bash
# SageMaker runs `docker run <image> serve`. Starts one SGLang server per H3 variant on 127.0.0.1,
# then the /ping + /invocations adapter on :8080.
#   H3_VARIANTS        fl2va (t2va+fl2va, default) | ref2va | fl2va,ref2va (needs 2x H3_NUM_GPUS GPUs)
#   H3_NUM_GPUS        GPUs per SGLang server (default 4; SGLang cookbook uses 4 with --ulysses-degree 4)
#   H3_MODEL_PATH      local weights dir (default /opt/ml/model if it has model_index.json, else MiniMaxAI/MiniMax-H3)
#   H3_SGLANG_EXTRA    extra args appended to `sglang serve`
#   HF_TOKEN / HF_HOME optional, for downloading weights from Hugging Face
set -euo pipefail
[ "${1:-serve}" = "serve" ] || exec "$@"

VARIANTS="${H3_VARIANTS:-fl2va}"
NGPU="${H3_NUM_GPUS:-4}"
if [ -z "${H3_MODEL_PATH:-}" ]; then
  if [ -f /opt/ml/model/model_index.json ]; then H3_MODEL_PATH=/opt/ml/model; else H3_MODEL_PATH=MiniMaxAI/MiniMax-H3; fi
fi
export HF_HOME="${HF_HOME:-/tmp/hf}"
mkdir -p "$HF_HOME"

next_gpu=0
IFS=',' read -ra LIST <<< "$VARIANTS"
for v in "${LIST[@]}"; do
  case "$v" in
    fl2va) port=30010 ;;
    ref2va) port=30011 ;;
    *) echo "unknown H3 variant: $v" >&2; exit 1 ;;
  esac
  gpus=$(seq -s, "$next_gpu" $((next_gpu + NGPU - 1)))
  next_gpu=$((next_gpu + NGPU))
  echo "[entrypoint] starting sglang $v on 127.0.0.1:$port (GPUs $gpus, model $H3_MODEL_PATH)"
  # shellcheck disable=SC2086
  CUDA_VISIBLE_DEVICES="$gpus" sglang serve \
    --model-path "$H3_MODEL_PATH" \
    --num-gpus "$NGPU" --ulysses-degree "$NGPU" \
    --performance-mode speed \
    --host 127.0.0.1 --port "$port" \
    --model-variant "$v" ${H3_SGLANG_EXTRA:-} &
done

export H3_VARIANTS="$VARIANTS"
exec python3 /opt/program/byoc/serve.py
