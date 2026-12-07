"""Music source separation on the video endpoint.

  request = {"task": "separate", "input": {"uri": "s3://…/song.flac|mp3|wav|mp4"}, "mode": "vocals" | "4stems"}
  vocals → vocals.wav + instrumental.wav   (Kim Mel-Band RoFormer, MIT — Multisong vocals SDR 10.98)
  4stems → vocals / drums / bass / other   (Demucs v4 htdemucs_ft, MIT — MUSDB18-HQ SDR 9.20)

Model choice: see docs/models.md (community RoFormer weights without a licence are not used).
Mel-Band RoFormer code comes from ZFTurbo/Music-Source-Separation-Training (MIT) at a pinned commit; weights from
KimberleyJSN/melbandroformer at a pinned revision. Demucs weights are baked into the image (sha256-checked).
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
import types
from pathlib import Path

import studio_runtime as rt

logger = logging.getLogger("separate")
MSST_DIR = Path(os.environ.get("MSST_DIR", "/opt/msst"))
MELBAND_REPO, MELBAND_REV = "KimberleyJSN/melbandroformer", "ac9b0614ab3cd7f77219e18ba494dfd93956c348"
MELBAND_CONFIG = "configs/KimberleyJensen/config_vocals_mel_band_roformer_kj.yaml"
SR = 44100
MAX_SECONDS = float(os.environ.get("SEPARATE_MAX_SECONDS", "900"))
STAGE_RANGES = {"loading": (0, 0.15), "separating": (0.15, 0.92), "uploading": (0.92, 1)}
_LOCK = threading.Lock()


def config_loader(yaml):
    """SafeLoader that also accepts !!python/tuple (used by the upstream MSST configs); no other Python tags."""

    class TupleSafeLoader(yaml.SafeLoader):
        pass

    TupleSafeLoader.add_constructor(
        "tag:yaml.org,2002:python/tuple", lambda loader, node: tuple(loader.construct_sequence(node))
    )
    return TupleSafeLoader


def validate(req: dict) -> dict:
    uri = str((req.get("input") or {}).get("uri") or "").strip()
    if not uri:
        raise ValueError("input.uri is required")
    mode = req.get("mode") or "vocals"
    if mode not in ("vocals", "4stems"):
        raise ValueError("mode must be vocals or 4stems")
    return {"uri": uri, "mode": mode}


def chunk_starts(n: int, chunk: int, hop: int) -> list[int]:
    """Start offsets covering [0, n) with a fixed hop; the last chunk is aligned to the end."""
    if n <= chunk:
        return [0]
    starts = list(range(0, n - chunk + 1, hop))
    if starts[-1] + chunk < n:
        starts.append(n - chunk)
    return starts


def _load_melband():
    import huggingface_hub as hf  # noqa: PLC0415
    import torch  # noqa: PLC0415
    import yaml  # noqa: PLC0415

    # import models/bs_roformer/mel_band_roformer.py without running the package __init__ (it pulls in other archs)
    for name in ("models", "models.bs_roformer"):
        if name not in sys.modules:
            m = types.ModuleType(name)
            m.__path__ = [str(MSST_DIR / name.replace(".", "/"))]
            sys.modules[name] = m
    if str(MSST_DIR) not in sys.path:
        sys.path.insert(0, str(MSST_DIR))
    from models.bs_roformer.mel_band_roformer import MelBandRoformer  # noqa: PLC0415

    cfg = yaml.load((MSST_DIR / MELBAND_CONFIG).read_text(), Loader=config_loader(yaml))  # noqa: S506 # nosec B506 - SafeLoader subclass that only adds !!python/tuple (config_loader)
    model = MelBandRoformer(**cfg["model"])
    cache = os.environ.get("HF_HOME")
    ckpt = hf.hf_hub_download(
        MELBAND_REPO, "MelBandRoformer.ckpt", revision=MELBAND_REV, cache_dir=f"{cache}/hub" if cache else None
    )
    state = torch.load(ckpt, map_location="cpu", weights_only=True)
    state = state.get("state_dict", state) if isinstance(state, dict) else state
    missing, _ = model.load_state_dict(state, strict=False)
    if len(missing) > 5:
        raise RuntimeError(f"Mel-Band RoFormer weights do not match the model code ({len(missing)} missing keys)")
    return model.eval(), cfg["audio"]["chunk_size"]


def separate_vocals(wav, reporter):
    """wav: float32 tensor [2, n] at 44.1 kHz → (vocals, instrumental) using overlap-add over 8 s chunks."""
    import torch  # noqa: PLC0415

    model, chunk = _load_melband()
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = model.to(device)
    n = wav.shape[1]
    hop = chunk // 2
    window = torch.hann_window(chunk, periodic=False).clamp_min(1e-3)
    out = torch.zeros_like(wav)
    weight = torch.zeros(n)
    starts = chunk_starts(n, chunk, hop)
    reporter.set_stage("separating", label="Separating vocals (Mel-Band RoFormer)", total=len(starts), unit="chunks")
    with torch.inference_mode(), torch.autocast(device_type=device, dtype=torch.float16, enabled=device == "cuda"):
        for i, s in enumerate(starts):
            if reporter.cancelled():
                raise InterruptedError("cancelled")
            seg = wav[:, s : s + chunk]
            pad = chunk - seg.shape[1]
            if pad:
                seg = torch.nn.functional.pad(seg, (0, pad))
            y = model(seg.unsqueeze(0).to(device)).float().cpu()
            y = y.reshape(-1, 2, chunk)[0][:, : chunk - pad]
            w = window[: chunk - pad]
            out[:, s : s + chunk - pad] += y * w
            weight[s : s + chunk - pad] += w
            reporter.set_count(i + 1, len(starts))
    vocals = out / weight.clamp_min(1e-6)
    del model
    return vocals, wav - vocals


def separate_4stems(path, workdir, reporter):
    """Demucs htdemucs_ft via its CLI (weights baked under TORCH_HOME) → dict stem → wav path."""
    reporter.set_stage("separating", label="Separating 4 stems (Demucs htdemucs_ft)")
    out = os.path.join(workdir, "demucs")
    # semgrep: argument list (no shell) to a fixed program; inputs are runtime-created temp paths / option values
    subprocess.run(
        [
            sys.executable,
            "-m",
            "demucs",
            "-n",
            "htdemucs_ft",
            "--repo",
            os.environ.get("DEMUCS_REPO", "/opt/models/demucs"),  # nosemgrep
            "-o",
            out,
            "--float32",
            path,
        ],
        check=True,
        timeout=3000,
    )
    base = Path(out) / "htdemucs_ft" / Path(path).stem
    return {s: str(base / f"{s}.wav") for s in ("vocals", "drums", "bass", "other")}


def run_separate(payload: dict, storage, reporter=None) -> dict:
    task_id = str(payload.get("task_id") or "unknown")
    reporter = reporter or rt.ProgressReporter(task_id, storage, stage_ranges=STAGE_RANGES, model="video")
    result = {
        "task_id": task_id,
        "model": "video",
        "mode": "separate",
        "status": "failed",
        "images": [],
        "video": None,
        "audio": None,
        "stems": [],
        "artifacts_prefix": None,
        "timing": {},
        "error": None,
    }
    start = time.perf_counter()
    workdir = tempfile.mkdtemp(prefix="sep-")
    try:
        r = validate(payload.get("request") or {})
        reporter.set_stage("loading", label="Loading audio")
        src = rt.fetch_uri(r["uri"], workdir, storage.s3_client(), "source")
        mix = os.path.join(workdir, "mix.wav")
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
                "2",
                "-ar",
                str(SR),
                "-t",
                str(MAX_SECONDS),
                mix,
            ],
            check=True,
            timeout=600,
        )
        import soundfile as sf  # noqa: PLC0415

        stems: dict[str, str] = {}
        with _LOCK:
            if r["mode"] == "vocals":
                import torch  # noqa: PLC0415

                data, _ = sf.read(mix, dtype="float32", always_2d=True)
                vocals, inst = separate_vocals(torch.from_numpy(data.T.copy()), reporter)
                for name, t in (("vocals", vocals), ("instrumental", inst)):
                    p = os.path.join(workdir, f"{name}.wav")
                    sf.write(p, t.numpy().T, SR, subtype="PCM_16")
                    stems[name] = p
            else:
                stems = separate_4stems(mix, workdir, reporter)
        reporter.set_stage("uploading", label="Uploading stems")
        for name, p in stems.items():
            uri = storage.write_file(f"{name}.wav", p, "audio/wav")
            info = sf.info(p)
            result["stems"].append(
                {
                    "name": name,
                    **storage.ref(uri),
                    "format": "wav",
                    "seconds": round(info.duration, 3),
                    "sample_rate": info.samplerate,
                }
            )
        result["separate"] = {"mode": r["mode"]}
        result["status"] = "succeeded"
    except InterruptedError:
        result["status"], result["error"] = "cancelled", "cancelled"
    except Exception as exc:  # noqa: BLE001
        logger.exception("separate job %s failed", task_id)
        result["error"] = f"{type(exc).__name__}: {exc}"
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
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
