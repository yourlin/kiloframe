"""Music job: lyrics + style tags → song (public music image; engines in music/engines.py).

  payload = {"task_id", "model": "music", "mode": "generate",
             "engine": "ace-step" (optional, default MUSIC_ENGINE; extensions may register more),
             "request": {"style": "city pop, female vocal, …"  (→ ACE-Step caption / tags), "lyrics": "[Verse]\\n…",
                         "duration_seconds": 120 | null (null = estimated from the lyrics), "seed": 42,
                         "variations": 1-4, "steps"?, "guidance_scale"?, "bpm"?, "key"?, "language"?},
             "variations"?: 1-4, "output_format": "flac" | "wav" | "mp3",
             "output": {...}, "progress": {...}, "cancel": {...}}         (studio_runtime conventions, prefix music/)

Fields only score-planning runtimes understand (cot, abc, cfg_scale, abc_sampling, semantic_sampling) are ignored with
a warning in the result; mode "plan" fails with a clear error (this runtime has no "score" capability).

  result = {"task_id", "model": "music", "mode": "generate", "engine", "status": "succeeded|failed|cancelled",
            "audio": {"s3_uri", "format", "sample_rate", "seconds"}, "audios": [one per variation], "abc": null,
            "warnings": [...], "params": {effective parameters}, "timing": {...}, "truncated": {...},
            "artifacts_prefix", "error"}

Progress: loading → planning (ACE-Step 5Hz LM, when enabled) → denoising (diffusion steps × variations) → decoding →
uploading. Cancellation is polled on every diffusion step and aborts the generation.
"""

from __future__ import annotations

import logging
import os
import random
import shutil
import subprocess
import tempfile
import time

import studio_runtime as rt

logger = logging.getLogger("music")
MODEL = "music"
FORMATS = {"flac": "audio/flac", "wav": "audio/wav", "mp3": "audio/mpeg"}
MAX_SECONDS = float(os.environ.get("MUSIC_MAX_SECONDS", "600"))
MIN_SECONDS = 10.0
MAX_VARIATIONS = 4
STAGE_RANGES = {
    "loading": (0.0, 0.05),
    "planning": (0.05, 0.2),
    "denoising": (0.2, 0.9),
    "decoding": (0.9, 0.96),
    "uploading": (0.96, 1.0),
    "done": (1.0, 1.0),
}
# Request fields of score-planning runtimes. Ignored here; a warning is returned when they carry a non-default value
# (the studio always sends cot="full" and nulls, which are not worth a warning).
SCORE_FIELDS = {"cot": "full", "abc": None, "cfg_scale": None}
SCORE_SAMPLING = ("abc_sampling", "semantic_sampling")


class Cancelled(Exception):
    pass


def _num(v, cast=float):
    if v is None or v == "":
        return None
    try:
        return cast(v)
    except (TypeError, ValueError):
        raise ValueError(f"not a number: {v!r}") from None


def validate(payload: dict, default_engine: str = "ace-step") -> dict:
    """Normalised job parameters + warnings. Raises ValueError for unusable requests."""
    if not isinstance(payload, dict):
        raise ValueError("payload must be a JSON object")
    req = payload.get("request") or {}
    if not isinstance(req, dict):
        raise ValueError("request must be an object")
    warnings = []
    mode = payload.get("mode") or "generate"
    if mode == "plan" or req.get("plan_only"):
        raise ValueError(
            "score planning (mode=plan) is not supported by this music runtime: it has no 'score' capability"
        )
    if mode != "generate":
        raise ValueError("mode must be generate")
    style = req.get("style") if req.get("style") is not None else req.get("caption", req.get("tags", ""))
    if isinstance(style, list):
        style = ", ".join(str(s).strip() for s in style if str(s).strip())
    style = str(style or "").strip()
    lyrics = str(req.get("lyrics") or "").strip()
    if not style and not lyrics:
        raise ValueError("request.style (tags / caption) or request.lyrics is required")
    for k, default in SCORE_FIELDS.items():
        v = req.get(k)
        if v not in (None, "", default):
            warnings.append(f"{k} ignored: score planning is not supported by this music runtime")
    for k in SCORE_SAMPLING:
        v = payload.get(k) if payload.get(k) is not None else req.get(k)
        if v:
            warnings.append(f"{k} ignored: token sampling settings do not apply to this music runtime")
    fmt = str(payload.get("output_format") or req.get("output_format") or "flac").lower()
    if fmt not in FORMATS:
        raise ValueError("output_format must be flac, wav or mp3")
    duration = _num(req.get("duration_seconds", req.get("duration")))
    if duration is not None and duration <= 0:
        duration = None
    if duration is not None:
        clamped = max(MIN_SECONDS, min(MAX_SECONDS, duration))
        if clamped != duration:
            warnings.append(
                f"duration_seconds {duration:g} clamped to {clamped:g} (supported {MIN_SECONDS:g}–{MAX_SECONDS:g})"
            )
        duration = clamped
    variations = int(_num(payload.get("variations") or req.get("variations") or req.get("batch_size") or 1, int))
    if not 1 <= variations <= MAX_VARIATIONS:
        warnings.append(f"variations {variations} clamped to 1–{MAX_VARIATIONS}")
        variations = max(1, min(MAX_VARIATIONS, variations))
    seed = _num(req.get("seed"), int)
    engine = str(payload.get("engine") or req.get("engine") or default_engine).strip().lower()
    return {
        "engine": engine,
        "style": style[:2000],
        "lyrics": lyrics[:12000],
        "duration": duration,
        "seed": abs(seed) % 2**31 if seed is not None else random.randint(0, 2**31 - 1),
        "variations": variations,
        "steps": _num(req.get("steps") or req.get("inference_steps"), int),
        "guidance_scale": _num(req.get("guidance_scale")),
        "bpm": _num(req.get("bpm"), int),
        "key": str(req.get("key") or req.get("keyscale") or "").strip() or None,
        "language": str(req.get("language") or req.get("vocal_language") or "").strip() or None,
        "format": fmt,
        "warnings": warnings,
    }


def encode(src_wav: str, fmt: str, dest_dir: str, name: str) -> tuple[str, str]:
    """Encode the engine's float wav into the requested format → (path, actual format).

    libsndfile (bundled with the soundfile wheel, LGPL) writes WAV / FLAC / MP3 (LAME), so the image needs no ffmpeg.
    ffmpeg is used only when soundfile is missing (local runs). Without either, wav is passed through and anything else
    raises (the caller reports the error)."""
    out = os.path.join(dest_dir, f"{name}.{fmt}")
    if os.path.abspath(out) == os.path.abspath(src_wav):
        out = os.path.join(dest_dir, f"{name}.out.{fmt}")
    try:
        import soundfile as sf  # noqa: PLC0415
    except ImportError:
        sf = None
    if sf is not None:
        data, sr = sf.read(src_wav, always_2d=True, dtype="float32")
        subtype = {"wav": "PCM_16", "flac": "PCM_24", "mp3": "MPEG_LAYER_III"}[fmt]
        sf.write(out, data, sr, format={"wav": "WAV", "flac": "FLAC", "mp3": "MP3"}[fmt], subtype=subtype)
        return out, fmt
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        codec = {"wav": ["-c:a", "pcm_s16le"], "flac": ["-c:a", "flac"], "mp3": ["-c:a", "libmp3lame", "-b:a", "320k"]}[
            fmt
        ]
        # semgrep: argument list (no shell) to a fixed program; inputs are runtime-created temp paths / option values
        subprocess.run(
            [ffmpeg, "-y", "-loglevel", "error", "-nostdin", "-i", src_wav, *codec, out], check=True, timeout=600
        )  # nosemgrep
        return out, fmt
    if fmt == "wav":
        return src_wav, "wav"
    raise RuntimeError(f"cannot encode {fmt}: neither soundfile nor ffmpeg is available")


def audio_info(path: str) -> dict:
    try:
        import soundfile as sf  # noqa: PLC0415

        info = sf.info(path)
        return {"sample_rate": int(info.samplerate), "seconds": round(float(info.frames) / info.samplerate, 3)}
    except Exception:  # noqa: BLE001 - mp3 on old libsndfile, or soundfile missing in unit tests
        meta = rt.ffprobe_meta(path)
        return {"sample_rate": None, "seconds": meta.get("seconds")}


def run_job(engine, payload: dict, storage, reporter=None) -> dict:
    """Run one job on a loaded engine (see engines.Engine). Never raises; the result carries the status."""
    task_id = str(payload.get("task_id") or "unknown")
    reporter = reporter or rt.ProgressReporter(task_id, storage, stage_ranges=STAGE_RANGES, model=MODEL)
    result = {
        "task_id": task_id,
        "model": MODEL,
        "mode": "generate",
        "engine": getattr(engine, "name", None),
        "status": "failed",
        "audio": None,
        "audios": [],
        "abc": None,
        "warnings": [],
        "params": None,
        "timing": {},
        "truncated": {"abc": False, "semantic": False},
        "artifacts_prefix": None,
        "error": None,
    }
    start = time.perf_counter()
    workdir = tempfile.mkdtemp(prefix="music-")
    try:
        r = validate(payload, getattr(engine, "name", "ace-step"))
        result["warnings"] = list(r.pop("warnings"))
        result["params"] = {
            k: r[k] for k in ("engine", "duration", "seed", "variations", "steps", "guidance_scale", "format")
        }

        labels = {
            "planning": "Planning song structure (LM)",
            "denoising": f"Generating song · {r['variations']} take(s)",
            "decoding": "Decoding audio",
        }

        def on_progress(stage, done=None, total=None, fraction=None, label=None):
            """Engine callback: every diffusion step (done / total steps) or a stage fraction. Raises Cancelled to abort."""
            if reporter.cancelled():
                raise Cancelled()
            if reporter.stage != stage:
                reporter.set_stage(
                    stage,
                    label=label or labels.get(stage, stage),
                    total=total,
                    unit="steps" if stage == "denoising" else None,
                )
            if fraction is not None:
                reporter.set_fraction(fraction)
            elif done is not None:
                reporter.set_count(done, total)

        reporter.set_stage("loading", label=f"Loading {engine.title}")
        t0 = time.perf_counter()
        out = engine.generate(r, workdir, on_progress)
        result["timing"]["generate_seconds"] = round(time.perf_counter() - t0, 3)
        result["warnings"] += list(out.get("warnings") or [])
        result["params"].update(out.get("params") or {})
        if reporter.cancelled():
            raise Cancelled()
        reporter.set_stage("uploading", label="Uploading")
        for i, wav in enumerate(out["files"]):
            name = "audio" if i == 0 else f"audio_{i}"
            path, fmt = encode(wav, r["format"], workdir, name)
            uri = storage.write_file(f"{name}.{fmt}", path, FORMATS[fmt])
            result["audios"].append({**storage.ref(uri), "format": fmt, **audio_info(path)})
        if not result["audios"]:
            raise RuntimeError(f"{engine.title} finished without writing audio")
        result["audio"] = result["audios"][0]
        result["status"] = "succeeded"
    except Cancelled:
        result["status"], result["error"] = "cancelled", "cancelled"
    except Exception as exc:  # noqa: BLE001
        logger.exception("music job %s failed", task_id)
        result["error"] = f"{type(exc).__name__}: {exc}"
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
    for w in result["warnings"]:
        logger.warning("task %s: %s", task_id, w)
    result["timing"]["e2e_seconds"] = round(time.perf_counter() - start, 3)
    result["artifacts_prefix"] = storage.artifacts_prefix()
    reporter.finish(result["status"], result["error"] or "done")
    return result
