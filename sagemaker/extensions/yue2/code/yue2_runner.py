"""Shared YuE2 job runner used by the SageMaker handler, the BYOC server and the local worker.

The runner is storage-agnostic: S3Storage (SageMaker) and LocalStorage (local worker) implement the
same small interface. Heavy dependencies (torch, soundfile, yue2) are imported lazily so the module
can be unit-tested without a GPU stack.

Payload / result / progress JSON formats are the contract with the Muse Studio Node app; see
sagemaker/README.md ("接口契约"). Storage / progress / cancel primitives live in common/studio_runtime.py.
"""

from __future__ import annotations

import contextlib
import json
import logging
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

try:  # packaged next to this file in model.tar.gz / BYOC image
    import studio_runtime as _rt
except ImportError:  # running from the source tree
    sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "common"))
    import studio_runtime as _rt

from studio_runtime import MUSIC_STAGE_RANGES as STAGE_RANGES
from studio_runtime import LocalStorage, Storage  # noqa: F401,E402

logger = logging.getLogger("yue2_runner")
STAGE_ORDER = list(STAGE_RANGES)
_now_iso = _rt.now_iso

LABEL_TO_STAGE = {
    "Resolving model files": "loading",
    "Verifying model files": "loading",
    "Loading model": "loading",
    "Loading audio decoder": "loading",
    "Planning score": "planning",
    "Using provided score": "planning",
    "Generating song": "semantic",
    "Synthesizing audio": "synthesizing",
    "Decoding audio": "decoding",
}

DEFAULT_MAX_TOKENS = {"planning": 4096, "semantic": 9000}
VALID_FORMATS = {"flac", "wav", "mp3"}


class S3Storage(_rt.S3Storage):
    def __init__(self, payload, client=None):
        super().__init__(payload, client=client, default_prefix="music")


class ProgressReporter(_rt.ProgressReporter):
    """YuE2 progress reporter: adds a hook compatible with ``YuE2Pipeline._status``."""

    def __init__(self, task_id, storage, interval=None, cancel_interval=None):
        super().__init__(
            task_id,
            storage,
            interval=interval,
            cancel_interval=cancel_interval,
            stage_ranges=STAGE_RANGES,
            model="yue2",
        )
        self.default_totals = dict(DEFAULT_MAX_TOKENS)

    def status_hook(self):
        """Return a contextmanager compatible with ``YuE2Pipeline._status``."""
        reporter = self

        class _Tracker:
            def __init__(self, label, total, unit):
                self.label, self.total, self.unit, self.completed = label, total, unit, 0
                self.stage = LABEL_TO_STAGE.get(label)

            def _active(self):
                return self.stage is not None and reporter.stage == self.stage

            def advance(self, count=1):
                self.completed += count
                if self._active():
                    reporter.set_count(self.completed)

            def update(self, completed, total=None):
                self.completed = completed
                if total is not None:
                    self.total = total
                if self._active():
                    reporter.set_count(completed, total)

            def set_total(self, total):
                self.total = total
                if self._active():
                    reporter.set_count(self.completed, total)

            def token(self, phase, token):
                self.advance()

            def finish(self, status="completed"):
                if status and status != "completed":
                    logger.info("stage %s finished: %s", self.label, status)

        @contextlib.contextmanager
        def _status(label, *, total=None, unit=None):
            stage = LABEL_TO_STAGE.get(label)
            if total is None and unit == "tokens" and stage in reporter.default_totals:
                total = reporter.default_totals[stage]
            if stage is not None:
                reporter.set_stage(stage, label=label, total=total, unit=unit)
            logger.info("[YuE2] %s", label)
            yield _Tracker(label, total, unit)

        return _status


# --------------------------------------------------------------------------------------------
# Model loading
# --------------------------------------------------------------------------------------------
YUE2_QUANT_MODES = ("none", "fp8")


def yue2_quantization():
    """YUE2_QUANTIZATION=none|fp8 (fp8 = FP8 autoregressive stage, lower VRAM; needs compute capability >= 8.9)."""
    q = (os.environ.get("YUE2_QUANTIZATION") or "none").lower()
    if q not in YUE2_QUANT_MODES:
        raise ValueError(f"YUE2_QUANTIZATION must be one of {', '.join(YUE2_QUANT_MODES)}")
    return q


def check_fp8_capability(torch):
    if not torch.cuda.is_available():
        raise RuntimeError("YUE2_QUANTIZATION=fp8 requires a CUDA GPU with compute capability >= 8.9 (L4/L40S/H100)")
    major, minor = torch.cuda.get_device_capability()
    if (major, minor) < (8, 9):
        raise RuntimeError(
            f"YUE2_QUANTIZATION=fp8 requires compute capability >= 8.9 (L4/L40S/H100); this GPU is "
            f"{major}.{minor} (e.g. A10G). Use quantization=none or a g7/g7e instance."
        )


def pipeline_kwargs():
    """from_pretrained kwargs derived from the environment (no imports of torch/yue2)."""
    kwargs = dict(
        vae=os.environ.get("YUE2_VAE_ID", "m-a-p/YuE2-Vae"),
        cache_dir=os.environ.get("HF_HOME", "/tmp/hf"),  # nosec B108 - fallback equals the Dockerfile ENV HF_HOME=/tmp/hf (the container's cache dir)
        token=os.environ.get("HF_TOKEN") or None,
        progress=True,
        device=os.environ.get("YUE2_DEVICE", "cuda"),
        memory_budget_gib=float(os.environ.get("YUE2_MEMORY_BUDGET_GIB", "24")),
        backend=os.environ.get("YUE2_BACKEND", "torch"),
    )
    if os.environ.get("YUE2_OFFLOAD_AR", "").lower() in {"1", "true", "yes"}:
        kwargs["offload_ar"] = True
    kwargs["quantization"] = yue2_quantization()
    return kwargs


def load_pipeline():
    from yue2 import YuE2Pipeline  # lazy import; installed from the bundled wheel

    kwargs = pipeline_kwargs()
    if kwargs["quantization"] == "fp8":
        import torch

        check_fp8_capability(torch)
    model_id = os.environ.get("YUE2_MODEL_ID", "m-a-p/YuE2-3B")
    logger.info(
        "loading YuE2 pipeline %s (vae=%s, quantization=%s, budget=%sGiB)",
        model_id,
        kwargs["vae"],
        kwargs["quantization"],
        kwargs["memory_budget_gib"],
    )
    return YuE2Pipeline.from_pretrained(model_id, **kwargs)


# --------------------------------------------------------------------------------------------
# Job execution
# --------------------------------------------------------------------------------------------
def _validate(payload):
    if not isinstance(payload, dict):
        raise ValueError("payload must be a JSON object")
    if not payload.get("task_id"):
        raise ValueError("task_id is required")
    mode = payload.get("mode", "generate")
    if mode not in {"generate", "plan"}:
        raise ValueError("mode must be generate or plan")
    req = payload.get("request") or {}
    if not isinstance(req.get("style"), str) or not isinstance(req.get("lyrics"), str):
        raise ValueError("request.style and request.lyrics are required strings")
    fmt = (payload.get("output_format") or "flac").lower()
    if fmt not in VALID_FORMATS:
        raise ValueError("output_format must be flac, wav or mp3")
    return mode, req, fmt


def _song_request(req, task_id):
    from yue2.protocol import SongRequest

    kwargs = {"style": req["style"], "lyrics": req["lyrics"], "cot": req.get("cot") or "full"}
    if req.get("seed") is not None:
        kwargs["seed"] = int(req["seed"])
    if req.get("abc"):
        kwargs["abc"] = req["abc"]
    if req.get("cfg_scale") is not None:
        kwargs["cfg_scale"] = float(req["cfg_scale"])
    safe_id = "".join(c if c.isalnum() or c in "_.-" else "-" for c in str(task_id))[:180]
    kwargs["id"] = safe_id if safe_id and safe_id[0].isalnum() else "song"
    return SongRequest(**kwargs)


def _clean_sampling(value):
    if not value:
        return None
    if not isinstance(value, dict):
        raise ValueError("sampling overrides must be objects")
    ints = {"top_k", "penalty_window", "min_tokens", "max_tokens"}
    floats = {"temperature", "top_p", "repetition_penalty"}
    out = {}
    for k, v in value.items():
        if v is None:
            continue
        if k in ints:
            out[k] = int(v)
        elif k in floats:
            out[k] = float(v)
        else:
            raise ValueError(f"unknown sampling field: {k}")
    return out or None


def _max_tokens(pipe, key, override):
    if override and override.get("max_tokens"):
        return int(override["max_tokens"])
    try:
        return int(getattr(pipe.generation_config, key).max_tokens)
    except Exception:
        return DEFAULT_MAX_TOKENS["planning" if key == "abc" else "semantic"]


def _write_audio(audio, sample_rate, fmt, workdir):
    """Write audio to workdir; returns (path, actual_format)."""
    import soundfile as sf

    workdir = Path(workdir)
    if fmt in {"flac", "wav"}:
        path = workdir / f"audio.{fmt}"
        sf.write(str(path), audio, sample_rate, subtype="PCM_24" if fmt == "flac" else "FLOAT")
        return path, fmt
    # mp3: encode via ffmpeg when available, else fall back to flac.
    flac = workdir / "audio.flac"
    sf.write(str(flac), audio, sample_rate, subtype="PCM_24")
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        mp3 = workdir / "audio.mp3"
        # semgrep: argument list (no shell) to ffmpeg found on PATH; inputs are paths this runner created
        proc = subprocess.run(
            [
                ffmpeg,
                "-y",
                "-loglevel",
                "error",
                "-i",
                str(flac),
                "-codec:a",
                "libmp3lame",  # nosemgrep
                "-b:a",
                "320k",
                str(mp3),
            ],
            capture_output=True,
        )
        if proc.returncode == 0 and mp3.exists():
            return mp3, "mp3"
        logger.warning("ffmpeg mp3 encode failed, falling back to flac: %s", proc.stderr.decode(errors="ignore"))
    else:
        logger.warning("ffmpeg not found; mp3 requested, returning flac")
    return flac, "flac"


CONTENT_TYPES = {"flac": "audio/flac", "wav": "audio/wav", "mp3": "audio/mpeg"}


def run_job(pipe, payload: dict, storage: Storage, reporter: ProgressReporter | None = None) -> dict:
    """Run one generate/plan job. Never raises; returns the RESULT document."""
    task_id = str(payload.get("task_id") or "unknown")
    mode = payload.get("mode", "generate")
    result = {
        "task_id": task_id,
        "model": "yue2",
        "mode": mode,
        "status": "failed",
        "audio": None,
        "abc": None,
        "artifacts_prefix": None,
        "timing": {},
        "truncated": {},
        "error": None,
    }
    reporter = reporter or ProgressReporter(task_id, storage)
    start = time.perf_counter()
    previous_status = getattr(pipe, "_status", None)
    had_instance_attr = "_status" in getattr(pipe, "__dict__", {})
    try:
        mode, req, fmt = _validate(payload)
        result["mode"] = mode
        abc_sampling = _clean_sampling(payload.get("abc_sampling"))
        semantic_sampling = _clean_sampling(payload.get("semantic_sampling"))
        reporter.default_totals = {
            "planning": _max_tokens(pipe, "abc", abc_sampling),
            "semantic": _max_tokens(pipe, "semantic", semantic_sampling),
        }
        reporter.set_stage("loading", label="Preparing request")
        pipe.progress = True  # makes the pipeline feed our tracker
        pipe._status = reporter.status_hook()
        request = _song_request(req, task_id)

        def cancelled():
            return reporter.cancelled()

        plan = pipe.plan(request=request, abc_sampling=abc_sampling, cancelled=cancelled)
        result["abc"] = plan.abc
        result["truncated"] = {"abc": bool(getattr(plan, "truncated", False))}
        result["timing"]["abc"] = getattr(plan, "timing", {})
        if cancelled():
            raise InterruptedError("Cancelled after planning")

        request_doc = request.to_dict() if hasattr(request, "to_dict") else dict(req)
        if mode == "plan":
            reporter.set_stage("uploading", label="Uploading score")
            if plan.abc:
                storage.write_bytes("score.abc", plan.abc.encode("utf-8"), "text/plain; charset=utf-8")
            storage.write_bytes(
                "request.json", json.dumps(request_doc, ensure_ascii=False, indent=2).encode(), "application/json"
            )
        else:
            semantic = pipe.generate_semantic(plan, sampling=semantic_sampling, cancelled=cancelled)
            result["truncated"]["semantic"] = bool(getattr(semantic, "truncated", False))
            result["timing"]["semantic"] = getattr(semantic, "timing", {})
            t = time.perf_counter()
            latents = pipe.synthesize(semantic, cancelled=cancelled)
            result["timing"]["nar_seconds"] = round(time.perf_counter() - t, 3)
            if cancelled():
                raise InterruptedError("Cancelled before VAE")
            t = time.perf_counter()
            audio = pipe.decode(latents)
            result["timing"]["vae_seconds"] = round(time.perf_counter() - t, 3)
            sample_rate = 48000
            seconds = float(len(audio)) / sample_rate

            reporter.set_stage("uploading", label="Uploading audio")
            with tempfile.TemporaryDirectory(prefix="yue2-") as workdir:
                path, actual = _write_audio(audio, sample_rate, fmt, workdir)
                uri = storage.write_file(f"audio.{actual}", str(path), CONTENT_TYPES[actual])
                if os.environ.get("YUE2_SAVE_NPY", "").lower() in {"1", "true", "yes"}:
                    import numpy as np

                    for name, arr, dt in (
                        ("semantic.npy", semantic.tokens, "int32"),
                        ("latent.npy", latents, "float32"),
                    ):
                        p = Path(workdir) / name
                        np.save(p, np.asarray(arr, dtype=dt))
                        storage.write_file(name, str(p))
            reporter.set_count(1, 2)
            if plan.abc:
                storage.write_bytes("score.abc", plan.abc.encode("utf-8"), "text/plain; charset=utf-8")
            storage.write_bytes(
                "request.json", json.dumps(request_doc, ensure_ascii=False, indent=2).encode(), "application/json"
            )
            try:
                config = pipe.effective_config(request, abc_sampling, semantic_sampling)
                storage.write_bytes(
                    "config.json",
                    json.dumps(config, ensure_ascii=False, indent=2, default=str).encode(),
                    "application/json",
                )
            except Exception as exc:
                logger.warning("could not write config.json: %s", exc)
            result["audio"] = {
                **storage.audio_ref(uri),
                "format": actual,
                "sample_rate": sample_rate,
                "seconds": round(seconds, 3),
            }
        result["status"] = "succeeded"
    except InterruptedError as exc:
        result["status"] = "cancelled"
        result["error"] = str(exc) or "cancelled"
    except Exception as exc:  # report every failure through the result contract
        logger.exception("YuE2 job %s failed", task_id)
        result["status"] = "failed"
        result["error"] = f"{type(exc).__name__}: {exc}"
    finally:
        if had_instance_attr:
            pipe._status = previous_status
        else:
            with contextlib.suppress(AttributeError):
                del pipe._status

    result["timing"]["e2e_seconds"] = round(time.perf_counter() - start, 3)
    result["artifacts_prefix"] = storage.artifacts_prefix()
    if result["status"] == "succeeded":
        try:
            storage.write_bytes(
                "result.json",
                json.dumps(result, ensure_ascii=False, indent=2, default=str).encode(),
                "application/json",
            )
        except Exception as exc:
            logger.warning("could not write result.json: %s", exc)
        reporter.set_stage("done", label="Done")
    reporter.send(status=result["status"], message=result["error"] or "done", force=True)
    return result
