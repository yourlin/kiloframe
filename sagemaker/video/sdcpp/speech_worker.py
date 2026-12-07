"""Speech worker (runs under /opt/venv-speech/bin/python): one JSON request per stdin line → one JSON result per
stdout line. Logs go to stderr. Started lazily by serve.py and kept alive between jobs (models are not)."""

import json
import logging
import os
import sys

# When background prefetch and job downloads run tqdm bars in different threads, tqdm deletes its class-level lock when the last bar closes
# and the other thread raises "type object 'tqdm' has no attribute '_lock'": the worker needs no progress bars, so disable them
os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")
os.environ.setdefault("TQDM_DISABLE", "1")

sys.path.insert(0, "/opt/program")
sys.path.insert(0, "/opt/program/common")
import studio_runtime as rt  # noqa: E402

# --engine speech (/opt/venv-speech: Qwen3-TTS / Qwen3-ASR) or cosy (/opt/venv-cosy: CosyVoice3 cloning)
ENGINE = "cosy" if "--engine=cosy" in sys.argv else "speech"
if ENGINE == "cosy":
    import cosy as speech_mod  # noqa: E402
else:
    import speech as speech_mod  # noqa: E402

logging.basicConfig(level="INFO", stream=sys.stderr)
out = sys.stdout
sys.stdout = sys.stderr  # stray prints from libraries must not corrupt the protocol


def handle(payload: dict) -> dict:
    task = (payload.get("request") or {}).get("task")
    try:
        storage = rt.S3Storage(payload, default_prefix="video")
    except Exception as exc:  # noqa: BLE001
        return rt.failed_result(payload.get("task_id"), "video", task, f"{type(exc).__name__}: {exc}", video=None)
    if ENGINE == "cosy":
        return speech_mod.run_clone(payload, storage)
    return (speech_mod.run_tts if task == "tts" else speech_mod.run_asr)(payload, storage)


if __name__ == "__main__":
    if "--prefetch" in sys.argv:
        speech_mod.prefetch()
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            res = handle(json.loads(line))
        except Exception as exc:  # noqa: BLE001
            res = {"status": "failed", "error": f"{type(exc).__name__}: {exc}"}
        out.write(json.dumps(res, ensure_ascii=False, default=str) + "\n")
        out.flush()
