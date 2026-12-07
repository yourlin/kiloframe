"""SageMaker BYOC adapter for the video runtime (stable-diffusion.cpp + GGUF, optional PyTorch extras).

GET /ping returns 200 only after the weights are found and sd-cli is present; POST /invocations runs one job
(MaxConcurrentInvocationsPerInstance=1). Binds 0.0.0.0:8080 because SageMaker requires it inside the container's
isolated network; no port is published.

The generation runner is chosen at deploy time with env MUSE_VIDEO_MODEL (KILOFRAME_VIDEO_MODEL is accepted too):
  wan22 (default)  wan_runner.py
  <name>           ext_<name>_runner.py, present only when the image was built with that extension
                   (sagemaker/extensions/<ext>/sdcpp/ is copied into /opt/program at build time)
"""

import importlib
import json
import logging
import os
import shutil
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# Concurrent downloads (background prefetch + jobs) make tqdm delete its class-level lock and crash: no HF progress bars in the server process
os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")
sys.path.insert(0, "/opt/program")
sys.path.insert(0, "/opt/program/common")
import studio_runtime as rt  # noqa: E402

logging.basicConfig(level=os.environ.get("VIDEO_LOG_LEVEL", "INFO"))
log = logging.getLogger("video-sdcpp-serve")
MODEL = "video"  # model / module id in result and progress documents
DEFAULT_VIDEO_MODEL = "wan22"


def video_model():
    return (
        (os.environ.get("MUSE_VIDEO_MODEL") or os.environ.get("KILOFRAME_VIDEO_MODEL") or DEFAULT_VIDEO_MODEL)
        .strip()
        .lower()
    )


def load_runner(name):
    """wan22 -> wan_runner; anything else -> ext_<name>_runner (extension) or a clear error."""
    if name == "wan22":
        return importlib.import_module("wan_runner")
    if not name.replace("_", "").isalnum():
        raise ValueError(f"invalid video model {name!r}")
    module = f"ext_{name}_runner"
    try:
        return importlib.import_module(
            module
        )  # name checked alnum above; only ext_<name>_runner modules baked into the image  # nosemgrep: non-literal-import
    except ModuleNotFoundError as exc:
        if exc.name != module:
            raise
        raise RuntimeError(
            f"video model {name!r} is not included in this image ({module}.py missing): rebuild the video "
            f"image with its extension under sagemaker/extensions/, or deploy with --video-model wan22"
        ) from exc


LOCK = threading.Lock()
STATE = {"weights": None, "caps": None, "error": None}
try:
    sdcpp_runner = load_runner(video_model())
except Exception as _exc:  # noqa: BLE001 - reported on /ping, main() exits so the endpoint fails fast
    sdcpp_runner = None
    STATE["error"] = f"{type(_exc).__name__}: {_exc}"
# Capabilities of this image: generation always; upscale / lip-sync only when built with MUSE_EXTRAS=upscale / lipsync (sharing the PyTorch in /opt/venv)
_EXTRAS = os.environ.get("MUSE_EXTRAS", "").split(",")
CAPABILITIES = (
    [getattr(sdcpp_runner, "CAPABILITY", "generate")]
    + [c for c in ("upscale", "lipsync") if c in _EXTRAS]
    + (["tts", "asr"] if "speech" in _EXTRAS else [])
    + (["separate"] if "separate" in _EXTRAS else [])
)


def warm_up():
    """Download weights once and probe sd-cli capabilities (runs in the background at startup)."""
    if sdcpp_runner is None:
        return
    try:
        binary = sdcpp_runner.sd_bin()
        if not shutil.which(binary) and not os.path.isfile(binary):
            raise FileNotFoundError(f"sd-cli not found ({binary})")
        STATE["caps"] = sdcpp_runner.detect_capabilities(binary)
        STATE["weights"] = sdcpp_runner.ensure_weights()
        log.info("ready: quant=%s caps=%s", sdcpp_runner.quant(), STATE["caps"])
    except Exception as exc:  # surfaced on /ping and in job errors
        STATE["error"] = f"{type(exc).__name__}: {exc}"
        log.exception("warm-up failed")


def ready():
    return STATE["weights"] is not None and STATE["caps"] is not None


class Handler(BaseHTTPRequestHandler):
    def _send(self, code, body):
        data = json.dumps(body, ensure_ascii=False, default=str).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/ping":
            return self._send(
                200 if ready() else 503,
                {"ready": ready(), "error": STATE["error"], "runtime": "sdcpp", "capabilities": CAPABILITIES},
            )
        self._send(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/invocations":
            return self._send(404, {"error": "not found"})
        length = int(self.headers.get("Content-Length") or 0)
        payload = {}
        try:
            payload = json.loads(self.rfile.read(length) or b"{}")
            storage = rt.S3Storage(payload, default_prefix="video")
        except Exception as exc:
            task_id = payload.get("task_id") if isinstance(payload, dict) else None
            return self._send(200, rt.failed_result(task_id, MODEL, None, f"{type(exc).__name__}: {exc}", video=None))
        if not ready():
            return self._send(
                200,
                rt.failed_result(
                    payload.get("task_id"), MODEL, None, STATE["error"] or "runtime not ready", video=None
                ),
            )
        with LOCK:
            task = (payload.get("request") or {}).get("task")
            if task in ("upscale", "lipsync", "tts", "asr", "separate") and task not in CAPABILITIES:
                result = rt.failed_result(
                    payload.get("task_id"), MODEL, task, f"this endpoint has no {task} capability", video=None
                )
            elif task == "lipsync":
                # lip-sync (LatentSync + MediaPipe): runs sequentially with generation / upscaling; the pipeline moves back to RAM afterwards, leaving the GPU to sd-cli
                import lipsync

                result = lipsync.run_lipsync(payload, storage)
            elif task in ("tts", "asr"):
                # TTS (Qwen3-TTS) / ASR (Qwen3-ASR): run in a long-lived subprocess in a separate venv (its transformers version conflicts with lip-sync)
                result = run_speech(payload)
            elif task == "separate":
                # vocal / accompaniment separation (Mel-Band RoFormer) or 4-stem separation (Demucs), sequential with generation
                import separate

                result = separate.run_separate(payload, storage)
            elif task == "upscale":
                # video upscaling (capability profile "video: generation + upscale"): sequential with generation; VRAM is free while sd-cli is not running
                import upscale

                result = upscale.run_upscale(payload, storage)
            else:
                result = sdcpp_runner.run_job(payload, storage, weights=STATE["weights"], caps=STATE["caps"])
        log.info("task %s -> %s", result.get("task_id"), result.get("status"))
        self._send(200, result)

    def log_message(self, fmt, *args):
        if "/ping" not in (args[0] if args else ""):
            log.info("%s - %s", self.address_string(), fmt % args)


class SpeechWorker:
    """Lazily started /opt/venv-speech worker process speaking JSON lines (see speech_worker.py)."""

    def __init__(self, venv="/opt/venv-speech", engine="speech"):
        self.proc, self.venv, self.engine = None, venv, engine

    def _start(self, prefetch=False):
        import subprocess

        py = f"{self.venv}/bin/python"
        args = [py, "/opt/program/speech_worker.py", f"--engine={self.engine}"] + (["--prefetch"] if prefetch else [])
        # semgrep: argument list (no shell) to a fixed program; inputs are runtime-created temp paths / option values
        self.proc = subprocess.Popen(
            args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=None, text=True, bufsize=1
        )  # nosemgrep

    def call(self, payload):
        for _attempt in (1, 2):
            if self.proc is None or self.proc.poll() is not None:
                self._start()
            try:
                self.proc.stdin.write(json.dumps(payload, ensure_ascii=False) + "\n")
                self.proc.stdin.flush()
                line = self.proc.stdout.readline()
                if line:
                    return json.loads(line)
            except (BrokenPipeError, ValueError) as exc:
                log.warning("speech worker failed (%s), restarting", exc)
            self.proc = None
        task = (payload.get("request") or {}).get("task")
        return rt.failed_result(
            payload.get("task_id"), MODEL, task, "speech worker crashed (see endpoint logs)", video=None
        )


SPEECH = SpeechWorker()
COSY = SpeechWorker("/opt/venv-cosy", "cosy")


def run_speech(payload):
    """tts / asr dispatch. Cloning (engine cosyvoice / qwen-clone) needs the reference transcript: when the caller
    doesn't send it, transcribe the sample with Qwen3-ASR first (same instance, ~10 s)."""
    req = payload.get("request") or {}
    engine = req.get("engine") or "qwen"
    if req.get("task") == "tts" and engine in ("cosyvoice", "qwen-clone"):
        ref = dict(req.get("ref") or {})
        if ref.get("uri") and not str(ref.get("text") or "").strip():
            asr = SPEECH.call(
                {
                    **payload,
                    "task_id": f"{payload.get('task_id')}.ref",
                    "request": {"task": "asr", "input": {"uri": ref["uri"]}, "language": None},
                }
            )
            text = ((asr or {}).get("transcript") or {}).get("text", "").strip()
            if not text:
                return rt.failed_result(
                    payload.get("task_id"),
                    MODEL,
                    "tts",
                    f"could not transcribe the reference sample: {asr.get('error')}",
                    video=None,
                )
            ref["text"] = text
            payload = {**payload, "request": {**req, "ref": ref}}
        fallback = engine == "cosyvoice" and not os.path.exists("/opt/venv-cosy/bin/python")
        if fallback:  # CosyVoice failed to install at build time (see COSYVOICE DISABLED in the build log): fall back to Qwen3-TTS-Base cloning
            payload = {**payload, "request": {**payload["request"], "engine": "qwen-clone"}}
        res = COSY.call(payload) if engine == "cosyvoice" and not fallback else SPEECH.call(payload)
        if fallback:
            res["engine_fallback"] = "CosyVoice3 unavailable in this image; used Qwen3-TTS-Base"
        res["ref_text"] = ref.get("text")  # return the auto-transcribed sample text; Studio stores it on the character
        return res
    return SPEECH.call(payload)


def main():
    if sdcpp_runner is None:
        log.error("cannot start: %s", STATE["error"])
        sys.exit(1)
    threading.Thread(target=warm_up, daemon=True).start()
    if "lipsync" in CAPABILITIES:
        import lipsync

        lipsync.prefetch()  # lip-sync weights (~5.4 GB) download in the background without blocking /ping or video generation
    if "upscale" in CAPABILITIES and os.environ.get("SEEDVR2_PREFETCH", "1") == "1":
        import seedvr2

        if seedvr2.available():
            seedvr2.prefetch()  # SeedVR2 3B + VAE (~7.5 GB) in the background; Real-ESRGAN upscaling works meanwhile
    if "tts" in CAPABILITIES:
        SPEECH._start(
            prefetch=True
        )  # speech weights (~14 GB) download in the background; the worker stays up and loads models per job
        if os.path.exists("/opt/venv-cosy/bin/python"):
            COSY._start(prefetch=True)  # CosyVoice3 cloning (~3 GB)
    port = int(os.environ.get("SAGEMAKER_BIND_TO_PORT", "8080"))
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()  # nosec B104 - SageMaker sends /ping and /invocations to port 8080 inside its own container network; no host port is published


if __name__ == "__main__":
    main()
