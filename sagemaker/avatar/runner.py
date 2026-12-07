"""InfiniteTalk job: portrait image (or a video) + speech / vocals → talking / singing video.

  request = {"task": "avatar", "input": {"uri": "s3://…/portrait.png|clip.mp4"}, "audio": {"uri": "s3://…/voice.wav"},
             "prompt": "describe the person and scene", "resolution": 480 | 720, "steps": 20, "seed": 42}

Long audio is handled by InfiniteTalk's streaming mode (chunks of 81 frames with motion-frame overlap), up to
AVATAR_MAX_SECONDS. Output: 25 fps mp4 with the driving audio muxed in.
"""

from __future__ import annotations

import json
import logging
import os
import queue
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import studio_runtime as rt

logger = logging.getLogger("avatar")
CODE = Path(os.environ.get("INFINITETALK_DIR", "/opt/infinitetalk"))
WEIGHTS = Path(os.environ.get("AVATAR_WEIGHTS_DIR", "/opt/ml/model"))
MAX_SECONDS = float(os.environ.get("AVATAR_MAX_SECONDS", "60"))
STAGE_RANGES = {"loading": (0.0, 0.15), "denoising": (0.15, 0.95), "uploading": (0.95, 1.0)}
_STEP = re.compile(r"(\d+)/(\d+) \[")


def validate(req: dict) -> dict:
    img = str((req.get("input") or {}).get("uri") or "").strip()
    aud = str((req.get("audio") or {}).get("uri") or "").strip()
    if not img or not aud:
        raise ValueError("input.uri (portrait image or video) and audio.uri are required")
    res = 720 if int(req.get("resolution") or 480) >= 720 else 480
    steps = max(8, min(50, int(req.get("steps") or 20)))
    prompt = (
        str(req.get("prompt") or "").strip()
        or "A person is talking naturally to the camera, realistic, natural lighting."
    )
    return {
        "image": img,
        "audio": aud,
        "resolution": res,
        "steps": steps,
        "prompt": prompt[:1500],
        "seed": int(req.get("seed") or 42),
    }


def weights() -> dict:
    """Staged layout (stage_weights key infinitetalk): Wan2.1-I2V-14B-480P/, chinese-wav2vec2-base/, InfiniteTalk/single/…"""

    def find(rel):
        hits = sorted(WEIGHTS.rglob(rel), key=lambda p: len(str(p)))
        if not hits:
            raise FileNotFoundError(f"InfiniteTalk weights missing under {WEIGHTS}: {rel} (stage key infinitetalk)")
        return hits[0]

    return {
        "ckpt": str(find("Wan2.1_VAE.pth").parent),
        "wav2vec": str(find("preprocessor_config.json").parent),
        "infinitetalk": str(find("infinitetalk.safetensors")),
    }


def memory_flags(vram_gb: float | None) -> list[str]:
    """Pick InfiniteTalk's own low-VRAM switches from the GPU size (override with AVATAR_MEMORY=full|offload|stream).

    full    ≥ 80 GB (ml.g7e, 96 GB): everything resident — fastest.
    offload 40–80 GB: every module (T5, CLIP, DiT) is moved off the GPU after its forward pass.
    stream  < 40 GB (ml.g7, 32 GB): additionally keep no DiT blocks resident and stream them in per step — slowest.

    Not --t5_cpu: at the pinned commit that path returns the prompt embedding as a list and the DiT then crashes
    ("'list' object has no attribute 'dtype'" in multitalk_model.forward). --offload_model moves T5 to the GPU only for
    the encode and back to CPU right after, which frees the same memory for the denoising loop.
    """
    mode = os.environ.get("AVATAR_MEMORY", "").strip().lower()
    if mode not in ("full", "offload", "stream"):
        mode = "full" if vram_gb is None or vram_gb >= 80 else "offload" if vram_gb >= 40 else "stream"
    if mode == "full":
        return []
    flags = ["--offload_model", "True"]
    if mode == "stream":
        flags += ["--num_persistent_param_in_dit", "0"]
    return flags


def gpu_memory_gb() -> float | None:
    try:
        import torch  # noqa: PLC0415

        if torch.cuda.is_available():
            return torch.cuda.get_device_properties(0).total_memory / 1024**3
    except Exception:  # noqa: BLE001
        logger.warning("could not read GPU memory; assuming a large GPU", exc_info=True)
    return None


def build_cmd(w: dict, input_json: str, out_stem: str, r: dict, frames: int, vram_gb: float | None = None) -> list[str]:
    launcher = (
        "import sys, runpy; sys.path[:0] = ['/opt/program', '/opt/infinitetalk']; import attn_shim; attn_shim.install(); "
        "sys.argv = ['generate_infinitetalk.py'] + sys.argv[1:]; runpy.run_path('generate_infinitetalk.py', run_name='__main__')"
    )
    return [
        sys.executable,
        "-c",
        launcher,
        "--ckpt_dir",
        w["ckpt"],
        "--wav2vec_dir",
        w["wav2vec"],
        "--infinitetalk_dir",
        w["infinitetalk"],
        "--input_json",
        input_json,
        "--size",
        f"infinitetalk-{r['resolution']}",
        "--sample_steps",
        str(r["steps"]),
        "--mode",
        "streaming",
        "--motion_frame",
        "9",
        "--max_frame_num",
        str(frames),
        "--base_seed",
        str(r["seed"]),
        "--save_file",
        out_stem,
        *memory_flags(vram_gb),
    ]


def run_job(payload: dict, storage, reporter=None) -> dict:
    task_id = str(payload.get("task_id") or "unknown")
    reporter = reporter or rt.ProgressReporter(task_id, storage, stage_ranges=STAGE_RANGES, model="video")
    result = {
        "task_id": task_id,
        "model": "video",
        "mode": "avatar",
        "status": "failed",
        "images": [],
        "video": None,
        "artifacts_prefix": None,
        "timing": {},
        "error": None,
    }
    start = time.perf_counter()
    workdir = tempfile.mkdtemp(prefix="avatar-")
    proc = None
    try:
        r = validate(payload.get("request") or {})
        reporter.set_stage("loading", label="Loading InfiniteTalk (Wan2.1 14B)")
        w = weights()
        img = rt.fetch_uri(r["image"], workdir, storage.s3_client(), "portrait")
        aud_src = rt.fetch_uri(r["audio"], workdir, storage.s3_client(), "in_voice")
        aud = os.path.join(workdir, "voice.wav")
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-nostdin",
                "-i",
                aud_src,
                "-vn",
                "-ac",
                "1",
                "-ar",
                "16000",
                "-t",
                str(MAX_SECONDS),
                aud,
            ],
            check=True,
            timeout=300,
        )
        seconds = float(
            subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", aud],
                capture_output=True,
                text=True,
            ).stdout.strip()
            or 0
        )
        frames = min(int(MAX_SECONDS * 25), max(81, int(seconds * 25) + 9))
        spec = os.path.join(workdir, "input.json")
        Path(spec).write_text(
            json.dumps({"prompt": r["prompt"], "cond_video": img, "cond_audio": {"person1": aud}}, ensure_ascii=False)
        )
        out_stem = os.path.join(workdir, "result")
        vram = gpu_memory_gb()
        cmd = build_cmd(w, spec, out_stem, r, frames, vram)
        logger.info("GPU %.0f GB → memory flags %s", vram or 0, memory_flags(vram) or "none (full)")
        logger.info("infinitetalk %sp %d steps, %.1fs audio", r["resolution"], r["steps"], seconds)
        # semgrep: argument list (no shell) to a fixed program; inputs are runtime-created temp paths / option values
        proc = subprocess.Popen(
            cmd, cwd=str(CODE), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1
        )  # nosemgrep
        lines: queue.Queue = queue.Queue()
        threading.Thread(target=lambda: [lines.put(ln) for ln in proc.stdout] and None, daemon=True).start()
        chunks = max(1, round((frames - 9) / 72))
        chunk, last_done, tail = 0, -1, []
        while True:
            if reporter.cancelled():
                proc.kill()
                raise InterruptedError("cancelled")
            try:
                line = lines.get(timeout=0.5)
            except queue.Empty:
                if proc.poll() is not None and lines.empty():
                    break
                continue
            tail = (tail + [line.rstrip()])[-80:]
            m = _STEP.search(line)
            if m:
                done, total = int(m.group(1)), int(m.group(2))
                if total == r["steps"]:
                    if done < last_done:
                        chunk += 1
                    last_done = done
                    if reporter.stage != "denoising":
                        reporter.set_stage(
                            "denoising",
                            label=f"Generating talking video · {r['resolution']}p",
                            total=chunks * total,
                            unit="steps",
                        )
                    reporter.set_count(min(chunk, chunks - 1) * total + done, chunks * total)
            elif line.strip():
                logger.info("infinitetalk: %s", line.rstrip()[:400])
        if proc.returncode != 0:
            raise RuntimeError("InfiniteTalk failed: " + " | ".join(t for t in tail[-8:] if t)[:1500])
        out = out_stem + ".mp4"
        if not os.path.isfile(out):
            raise RuntimeError("InfiniteTalk finished without writing a video")
        reporter.set_stage("uploading", label="Uploading")
        probe = json.loads(
            subprocess.run(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-show_entries",
                    "stream=width,height,r_frame_rate:format=duration",
                    "-of",
                    "json",
                    out,
                ],
                capture_output=True,
                text=True,
            ).stdout
            or "{}"
        )
        v = next((s for s in probe.get("streams", []) if s.get("width")), {})
        uri = storage.write_file("video.mp4", out, "video/mp4")
        num, den = (v.get("r_frame_rate") or "25/1").split("/")
        result["video"] = {
            **storage.ref(uri),
            "format": "mp4",
            "width": v.get("width"),
            "height": v.get("height"),
            "seconds": float(probe.get("format", {}).get("duration") or seconds),
            "fps": int(num) / max(1, int(den)),
        }
        result["avatar"] = {"resolution": r["resolution"], "steps": r["steps"], "audio_seconds": round(seconds, 2)}
        result["status"] = "succeeded"
    except InterruptedError:
        result["status"], result["error"] = "cancelled", "cancelled"
    except Exception as exc:  # noqa: BLE001
        logger.exception("avatar job %s failed", task_id)
        result["error"] = f"{type(exc).__name__}: {exc}"
    finally:
        if proc and proc.poll() is None:
            proc.kill()
        shutil.rmtree(workdir, ignore_errors=True)
    result["timing"]["e2e_seconds"] = round(time.perf_counter() - start, 3)
    result["artifacts_prefix"] = storage.artifacts_prefix()
    reporter.finish(result["status"], result["error"] or "done")
    return result
