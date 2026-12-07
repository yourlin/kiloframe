"""Wan2.2 A14B (Apache-2.0) on stable-diffusion.cpp — the default runner of the video image (MUSE_VIDEO_MODEL=wan22).

  request = {"task": "wan-t2v" | "wan-i2v", "prompt": "...", "negative_prompt": "...",
             "target": {"short_edge": 480 | 720, "aspect_ratio": "16:9", "duration_seconds": 5}, "seed": 42,
             "conditions": [{"type": "image", "role": "keyframe", "frame_index": 0, "uri": "s3://…"}]}

Why Wan2.2: best Chinese prompt understanding among permissively licensed open video models (Apache-2.0; see
docs/models.md). A14B = two 14B experts (high-noise / low-noise), only one active per step; GGUF Q8_0 per
expert ≈ 15.4 GB, run with --offload-to-cpu on a 32 GB card. 16 fps, up to 81 frames (~5 s) per clip; longer videos
are built with the Extend node. No native audio — pair with music / TTS + lip-sync.

Env: WAN_GGUF_QUANT (default Q8_0), WAN_STEPS (default 20), VIDEO_WEIGHTS_DIR (default /opt/ml/model),
     VIDEO_TIMEOUT_SECONDS (default 3500), SDCPP_BIN (sd-cli path).
"""

from __future__ import annotations

import json
import logging
import os
import queue
import shutil
import subprocess
import tempfile
import threading
import time
from pathlib import Path

import sd_common as base
import studio_runtime as rt

logger = logging.getLogger("wan-sdcpp")
CAPABILITY = "wan"  # /ping capability name
QUANT = os.environ.get("WAN_GGUF_QUANT", "Q8_0")
FPS = 16
MAX_FRAMES = 81
# Upstream Wan2.2 default negative prompt (kept in Chinese, as published by the model authors)
DEFAULT_NEGATIVE = (
    "色调艳丽，过曝，静态，细节模糊不清，字幕，风格，作品，画作，画面，静止，整体发灰，最差质量，低质量，JPEG压缩残留，"
    "丑陋的，残缺的，多余的手指，画得不好的手部，画得不好的脸部，畸形的，毁容的，形态畸形的肢体，手指融合，"
    "静止不动的画面，杂乱的背景，三条腿，背景人很多，倒着走"
)
STAGE_RANGES = {
    "loading": (0.0, 0.05),
    "encoding": (0.05, 0.1),
    "denoising": (0.1, 0.9),
    "decoding": (0.9, 0.97),
    "uploading": (0.97, 1.0),
}


def weight_names(q: str = QUANT) -> dict:
    return {
        "t2v_high": f"Wan2.2-T2V-A14B-HighNoise-{q}.gguf",
        "t2v_low": f"Wan2.2-T2V-A14B-LowNoise-{q}.gguf",
        "i2v_high": f"Wan2.2-I2V-A14B-HighNoise-{q}.gguf",
        "i2v_low": f"Wan2.2-I2V-A14B-LowNoise-{q}.gguf",
        "t5": "umt5-xxl-encoder-Q8_0.gguf",
        "vae": "wan_2.1_vae.safetensors",
    }


def ensure_weights(q: str | None = None, hf=None) -> dict:
    """Weights are staged to S3 by infra/stage_weights.py (key wan22-a14b-q8) and mounted at /opt/ml/model."""
    names = weight_names(q or QUANT)
    staged = Path(os.environ.get("VIDEO_WEIGHTS_DIR", "/opt/ml/model"))
    found = {}
    for key, fname in names.items():
        hits = sorted(staged.rglob(fname), key=lambda p: len(str(p))) if staged.is_dir() else []
        if hits:
            found[key] = str(hits[0])
    missing = [names[k] for k in names if k not in found]
    if missing:
        raise FileNotFoundError(
            f"Wan2.2 weights missing under {staged}: {', '.join(missing)} (stage key wan22-a14b-q8)"
        )
    return found


# runner interface used by serve.py (sd_bin / detect_capabilities / ensure_weights / quant / run_job)
sd_bin = base.sd_bin
detect_capabilities = base.detect_capabilities


def quant() -> str:
    return QUANT


def frames_for(duration) -> int:
    """16 fps; Wan latent frames need 4k+1 frames; cap at 81 (~5 s)."""
    d = max(1.0, min(float(duration or 5), MAX_FRAMES / FPS))
    return min(MAX_FRAMES, int(round(d * FPS / 4)) * 4 + 1)


def host_ram_gb() -> float | None:
    """Total host memory (GiB) from /proc/meminfo; None when unknown (e.g. tests on macOS)."""
    try:
        with open("/proc/meminfo", encoding="ascii") as f:
            for line in f:
                if line.startswith("MemTotal:"):
                    return int(line.split()[1]) / 1024 / 1024
    except OSError:
        return None
    return None


# 720p with CPU offload keeps ~35 GB of weights plus the 720p activations in host memory: on a 64 GB instance the
# container is OOM-killed (SageMaker then reports "could not get a response"). Below this much RAM we render 480p.
MIN_RAM_GB_720P = float(os.environ.get("WAN_720P_MIN_RAM_GB", "100"))


def short_edge_for(target: dict, ram_gb: float | None) -> tuple[int, str | None]:
    want = 720 if int(target.get("short_edge") or 480) >= 720 else 480
    if want == 720 and ram_gb is not None and ram_gb < MIN_RAM_GB_720P:
        return 480, (
            f"720p needs about {MIN_RAM_GB_720P:.0f} GB of host memory; this instance has {ram_gb:.0f} GB, "
            "so the video was rendered at 480p (use an instance with more memory for 720p)"
        )
    return want, None


def plan_size(target: dict, short: int | None = None) -> tuple[int, int]:
    short = short or (720 if int(target.get("short_edge") or 480) >= 720 else 480)
    a, b = base.ASPECTS.get(str(target.get("aspect_ratio") or "16:9"), (16, 9))
    r16 = lambda x: max(16, int(round(x / 16)) * 16)  # noqa: E731
    return (r16(short * a / b), short) if a >= b else (short, r16(short * b / a))


def build_args(
    binary, weights, *, task, prompt, negative, width, height, frames, steps, seed, output, caps, init_img=None
):
    pre = "i2v" if task == "wan-i2v" else "t2v"
    high_steps = max(2, steps * 4 // 9)
    args = [
        binary,
        "-M",
        "vid_gen",
        "--diffusion-model",
        weights[f"{pre}_low"],
        "--high-noise-diffusion-model",
        weights[f"{pre}_high"],
        "--vae",
        weights["vae"],
        "--t5xxl",
        weights["t5"],
        "-p",
        prompt,
        "-n",
        negative,
        "--cfg-scale",
        "3.5",
        "--sampling-method",
        "euler",
        "--steps",
        str(steps - high_steps),
        "--high-noise-cfg-scale",
        "3.5",
        "--high-noise-sampling-method",
        "euler",
        "--high-noise-steps",
        str(high_steps),
        "-W",
        str(width),
        "-H",
        str(height),
        "--video-frames",
        str(frames),
        "--flow-shift",
        "3.0",
        "--offload-to-cpu",
        "--vae-tiling",
        "-o",
        output,
    ]
    if caps.get("diffusion_fa", True):
        args.append("--diffusion-fa")
    if seed is not None:
        args += ["--seed", str(int(seed))]
    if init_img:
        args += ["-i", init_img]
    return args


def validate(payload):
    req = payload.get("request") or {}
    task = req.get("task")
    if task not in ("wan-t2v", "wan-i2v"):
        raise ValueError("Wan endpoint serves task wan-t2v or wan-i2v")
    prompt = str(req.get("prompt") or "").strip()
    if not prompt:
        raise ValueError("prompt is required")
    first = next(
        (
            c
            for c in req.get("conditions") or []
            if c.get("type") == "image" and c.get("role") == "keyframe" and int(c.get("frame_index") or 0) == 0
        ),
        None,
    )
    if task == "wan-i2v" and not first:
        raise ValueError("wan-i2v needs a first-frame image")
    return task, req, req.get("target") or {}, first


def run_job(payload: dict, storage, reporter=None, weights=None, caps=None, binary=None) -> dict:
    task_id = str(payload.get("task_id") or "unknown")
    reporter = reporter or rt.ProgressReporter(task_id, storage, stage_ranges=STAGE_RANGES, model="video")
    result = {
        "task_id": task_id,
        "model": "video",
        "mode": None,
        "status": "failed",
        "video": None,
        "artifacts_prefix": None,
        "timing": {},
        "error": None,
        "variant": {"runtime": "sdcpp", "model": "wan2.2-a14b", "quant": QUANT},
    }
    start = time.perf_counter()
    workdir = tempfile.mkdtemp(prefix="wan-")
    proc = None
    try:
        binary = binary or sd_bin()
        caps = caps if caps is not None else detect_capabilities(binary)
        task, req, target, first = validate(payload)
        result["mode"] = task
        reporter.set_stage("loading", label="Loading Wan2.2 weights")
        weights = weights or ensure_weights()
        init_img = rt.fetch_uri(first["uri"], workdir, storage.s3_client(), "first") if first else None
        short, warning = short_edge_for(target, host_ram_gb())
        if warning:
            logger.warning(warning)
            result["warnings"] = [warning]
        width, height = plan_size(target, short)
        frames = frames_for(target.get("duration_seconds"))
        steps = max(8, min(50, int(req.get("steps") or base.env_int("WAN_STEPS", 20))))
        out_webm = os.path.join(workdir, "out.webm")
        args = build_args(
            binary,
            weights,
            task=task,
            prompt=req["prompt"],
            negative=str(req.get("negative_prompt") or DEFAULT_NEGATIVE),
            width=width,
            height=height,
            frames=frames,
            steps=steps,
            seed=req.get("seed"),
            output=out_webm,
            caps=caps,
            init_img=init_img,
        )
        logger.info("wan sd-cli %s %dx%d %d frames %d steps", task, width, height, frames, steps)
        reporter.set_stage("encoding", label="Encoding prompt (umT5)")
        # semgrep: argument list (no shell) to a fixed program; inputs are runtime-created temp paths / option values
        proc = subprocess.Popen(
            args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1
        )  # nosemgrep
        lines: queue.Queue = queue.Queue()
        threading.Thread(target=lambda: [lines.put(ln) for ln in proc.stdout] and None, daemon=True).start()
        timeout = base.env_int("VIDEO_TIMEOUT_SECONDS", 3500)
        tail: list[str] = []
        phase = 0  # high-noise expert, then low-noise expert: two progress bars
        last_total = None
        while True:
            if reporter.cancelled():
                proc.kill()
                raise InterruptedError("Cancelled during generation")
            if time.perf_counter() - start > timeout:
                proc.kill()
                raise TimeoutError(f"generation exceeded {timeout}s")
            try:
                line = lines.get(timeout=0.5)
            except queue.Empty:
                if proc.poll() is not None and lines.empty():
                    break
                continue
            tail = (tail + [line.rstrip()])[-200:]
            parsed = base.parse_progress(line)
            if not parsed:
                if line.strip():
                    logger.info("sd-cli: %s", line.rstrip()[:500])
                continue
            stage, done, total = parsed
            if stage == "denoising" and done is not None:
                if last_total is not None and total != last_total and done <= 1:
                    phase += 1
                last_total = total
                overall = steps
                high = max(2, steps * 4 // 9)
                completed = done if phase == 0 else high + done
                if reporter.stage != "denoising":
                    reporter.set_stage("denoising", label="Generating video (Wan2.2 A14B)", total=overall, unit="steps")
                reporter.set_count(min(completed, overall), overall)
            elif stage != reporter.stage and stage in ("decoding", "loading", "encoding"):
                reporter.set_stage(
                    stage,
                    label={
                        "decoding": "Decoding video",
                        "loading": "Loading weights",
                        "encoding": "Encoding prompt (umT5)",
                    }[stage],
                )
        if proc.returncode != 0:
            raise RuntimeError(base.explain_failure(proc.returncode, tail))
        if not os.path.isfile(out_webm):
            raise RuntimeError("sd-cli finished without writing the output video")
        reporter.set_stage("uploading", label="Uploading video")
        out_mp4 = os.path.join(workdir, "video.mp4")
        path, fmt, ctype = (
            (out_mp4, "mp4", "video/mp4") if base.to_mp4(out_webm, out_mp4) else (out_webm, "webm", "video/webm")
        )
        meta = base.ffprobe_meta(path)
        uri = storage.write_file(f"video.{fmt}", path, ctype)
        storage.write_bytes(
            "request.json",
            json.dumps(
                {
                    "payload_request": req,
                    "wan": {
                        "width": width,
                        "height": height,
                        "frames": frames,
                        "steps": steps,
                        "quant": QUANT,
                        "first_frame": bool(init_img),
                    },
                },
                ensure_ascii=False,
                indent=2,
            ).encode(),
            "application/json",
        )
        result["video"] = {
            **storage.ref(uri),
            "format": fmt,
            "seconds": meta.get("seconds") or round(frames / FPS, 3),
            "width": meta.get("width") or width,
            "height": meta.get("height") or height,
            "fps": meta.get("fps", FPS),
        }
        result["status"] = "succeeded"
    except InterruptedError as exc:
        result["status"], result["error"] = "cancelled", str(exc) or "cancelled"
    except Exception as exc:  # noqa: BLE001
        logger.exception("Wan job %s failed", task_id)
        result["error"] = f"{type(exc).__name__}: {exc}"
    finally:
        if proc and proc.poll() is None:
            proc.kill()
        shutil.rmtree(workdir, ignore_errors=True)
    result["timing"]["e2e_seconds"] = round(time.perf_counter() - start, 3)
    result["artifacts_prefix"] = storage.artifacts_prefix()
    reporter.finish(result["status"], result["error"] or "done")
    return result
