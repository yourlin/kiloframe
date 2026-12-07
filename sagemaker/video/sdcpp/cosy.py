"""Voice cloning with Fun-CosyVoice3-0.5B-2512 (Apache-2.0) — runs inside /opt/venv-cosy via speech_worker.py.

  request = {"task": "tts", "engine": "cosyvoice", "text": "...", "ref": {"uri": "s3://…/sample.wav", "text": "transcript of the reference audio"},
             "instruct": "speak in a cheerful tone" (optional), "speed": 1.0}

Why CosyVoice3 for cloning: highest Chinese speaker similarity among permissive models (CV3-eval zh SS 80.0;
Seed-TTS-eval test-zh SIM 78.0) and the best test-hard CER with the RL checkpoint (5.44) — we load llm.rl.pt.
The reference transcript is required; serve.py fills it in with Qwen3-ASR when the caller doesn't provide one.
"""

from __future__ import annotations

import gc
import logging
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import studio_runtime as rt

logger = logging.getLogger("cosy")
REPO, REV = "FunAudioLLM/Fun-CosyVoice3-0.5B-2512", "29e01c4e8d000f4bcd70751be16fa94bf3d85a18"
CODE_DIR = Path(os.environ.get("COSYVOICE_DIR", "/opt/cosyvoice"))
SYSTEM_PROMPT = "You are a helpful assistant."
MAX_CHARS = int(os.environ.get("TTS_MAX_CHARS", "3000"))
_LOCK = threading.Lock()


def validate(req: dict) -> dict:
    text = str(req.get("text") or "").strip()
    if not text:
        raise ValueError("text is required")
    if len(text) > MAX_CHARS:
        raise ValueError(f"text too long ({len(text)} > {MAX_CHARS} characters)")
    ref = req.get("ref") or {}
    uri = str(ref.get("uri") or "").strip()
    if not uri:
        raise ValueError("ref.uri (reference voice sample) is required for cloning")
    ref_text = str(ref.get("text") or "").strip()
    if not ref_text:
        raise ValueError("ref.text (transcript of the reference sample) is required")
    speed = float(req.get("speed") or 1.0)
    if not 0.5 <= speed <= 2.0:
        raise ValueError("speed must be within 0.5..2.0")
    return {
        "text": text,
        "ref_uri": uri,
        "ref_text": ref_text[:500],
        "instruct": str(req.get("instruct") or "").strip()[:200],
        "speed": speed,
    }


def prompt_text(ref_text: str) -> str:
    """CosyVoice3 zero-shot prompt format: '<system><|endofprompt|><reference transcript>'."""
    return f"{SYSTEM_PROMPT}<|endofprompt|>{ref_text}"


def instruct_text(instruct: str) -> str:
    return f"{SYSTEM_PROMPT} {instruct}<|endofprompt|>"


_DL_LOCK = threading.Lock()


def model_dir() -> str:
    """HF snapshot at a pinned revision, exposed through a directory where llm.pt points at the RL checkpoint."""
    with _DL_LOCK:  # background prefetch and a job may race
        return _model_dir()


def _model_dir() -> str:
    import huggingface_hub as hf  # noqa: PLC0415

    cache = os.environ.get("HF_HOME")
    snap = Path(hf.snapshot_download(REPO, revision=REV, cache_dir=f"{cache}/hub" if cache else None))
    out = Path(os.environ.get("COSY_MODEL_DIR", os.path.join(tempfile.gettempdir(), "cosyvoice3-rl")))
    if not (out / "cosyvoice3.yaml").exists():
        out.mkdir(parents=True, exist_ok=True)
        for p in snap.iterdir():
            dst = out / p.name
            if not dst.exists():
                dst.symlink_to(p.resolve() if p.is_file() else p)
        llm = out / "llm.pt"
        if (snap / "llm.rl.pt").exists():
            llm.unlink(missing_ok=True)
            llm.symlink_to((snap / "llm.rl.pt").resolve())
    return str(out)


def patch_torchaudio(torchaudio=None):
    """torchaudio ≥ 2.9 reads / writes audio only through TorchCodec, which this image doesn't ship (it needs its own
    FFmpeg build). CosyVoice calls torchaudio.load for the prompt wav → route load / save through soundfile instead."""
    import numpy as np  # noqa: PLC0415
    import soundfile as sf  # noqa: PLC0415
    import torch  # noqa: PLC0415

    if torchaudio is None:
        import torchaudio  # noqa: PLC0415

    def load(uri, frame_offset=0, num_frames=-1, normalize=True, channels_first=True, **_):
        data, sr = sf.read(
            str(uri),
            dtype="float32",
            always_2d=True,
            start=int(frame_offset or 0),
            frames=int(num_frames) if num_frames and num_frames > 0 else -1,
        )
        t = torch.from_numpy(np.ascontiguousarray(data.T))
        return (t if channels_first else t.T), sr

    def save(uri, src, sample_rate, channels_first=True, **_):
        a = src.detach().cpu().float().numpy()
        if a.ndim == 1:
            a = a[None, :]
        sf.write(str(uri), a.T if channels_first else a, int(sample_rate), subtype="PCM_16")

    torchaudio.load, torchaudio.save = load, save
    return torchaudio


def _import_cosyvoice():
    patch_torchaudio()
    for p in (CODE_DIR, CODE_DIR / "third_party" / "Matcha-TTS"):
        if str(p) not in sys.path:
            sys.path.insert(0, str(p))
    from cosyvoice.cli.cosyvoice import AutoModel  # noqa: PLC0415

    return AutoModel


def run_clone(payload: dict, storage, reporter=None) -> dict:
    task_id = str(payload.get("task_id") or "unknown")
    reporter = reporter or rt.ProgressReporter(
        task_id,
        storage,
        stage_ranges={"loading": (0, 0.3), "speaking": (0.3, 0.95), "uploading": (0.95, 1)},
        model="video",
    )
    result = {
        "task_id": task_id,
        "model": "video",
        "mode": "tts",
        "status": "failed",
        "images": [],
        "video": None,
        "audio": None,
        "artifacts_prefix": None,
        "timing": {},
        "error": None,
    }
    start = time.perf_counter()
    workdir = tempfile.mkdtemp(prefix="cosy-")
    model = None
    try:
        r = validate(payload.get("request") or {})
        reporter.set_stage("loading", label="Loading CosyVoice3")
        import torch  # noqa: PLC0415

        torchaudio = patch_torchaudio()
        src = rt.fetch_uri(r["ref_uri"], workdir, storage.s3_client(), "in_ref")
        ref = os.path.join(workdir, "ref.wav")  # 16 kHz mono, ≤ 30 s
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-nostdin",
                "-i",
                src,
                "-vn",
                "-ac",
                "1",
                "-ar",
                "16000",
                "-t",
                "30",
                ref,
            ],
            check=True,
            timeout=300,
        )
        AutoModel = _import_cosyvoice()
        with _LOCK:
            model = AutoModel(model_dir=model_dir())
            result["timing"]["load_seconds"] = round(time.perf_counter() - start, 3)
            reporter.set_stage("speaking", label="Cloning voice")
            if r["instruct"]:
                gen = model.inference_instruct2(
                    r["text"], instruct_text(r["instruct"]), ref, stream=False, speed=r["speed"]
                )
            else:
                gen = model.inference_zero_shot(
                    r["text"], prompt_text(r["ref_text"]), ref, stream=False, speed=r["speed"]
                )
            pieces = []
            for j in gen:
                if reporter.cancelled():
                    raise InterruptedError("cancelled")
                pieces.append(j["tts_speech"])
            sr = model.sample_rate
        if not pieces:
            raise RuntimeError("CosyVoice3 produced no audio")
        out = os.path.join(workdir, "voice.wav")
        torchaudio.save(out, torch.cat(pieces, dim=1), sr)
        seconds = sum(p.shape[1] for p in pieces) / sr
        reporter.set_stage("uploading", label="Uploading")
        uri = storage.write_file("voice.wav", out, "audio/wav")
        result["audio"] = {**storage.ref(uri), "format": "wav", "seconds": round(seconds, 3), "sample_rate": sr}
        result["tts"] = {
            "engine": "cosyvoice3",
            "speed": r["speed"],
            "instruct": r["instruct"],
            "chars": len(r["text"]),
        }
        result["status"] = "succeeded"
    except InterruptedError:
        result["status"], result["error"] = "cancelled", "cancelled"
    except Exception as exc:  # noqa: BLE001
        logger.exception("clone job %s failed", task_id)
        result["error"] = f"{type(exc).__name__}: {exc}"
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
        if model is not None:
            del model
            gc.collect()
            try:
                import torch  # noqa: PLC0415

                torch.cuda.empty_cache()
            except Exception:  # noqa: BLE001
                pass
    result["timing"]["e2e_seconds"] = round(time.perf_counter() - start, 3)
    result["artifacts_prefix"] = storage.artifacts_prefix()
    reporter.finish(result["status"], result["error"] or "done")
    return result


def prefetch():
    threading.Thread(target=lambda: _quiet(model_dir), daemon=True, name="cosy-prefetch").start()


def _quiet(fn):
    try:
        fn()
    except Exception:  # noqa: BLE001
        logger.exception("cosyvoice prefetch failed")
