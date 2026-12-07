"""Low-VRAM MiniMax-H3 runner: stable-diffusion.cpp (`sd-cli --mode vid_gen`) + unsloth/MiniMax-H3-GGUF.

EXPERIMENTAL. Extension runner: build_image.py copies it into the public video image as /opt/program/ext_h3_runner.py
and video/sdcpp/serve.py loads it for MUSE_VIDEO_MODEL=h3. Generic sd-cli helpers come from sd_common.py.
Same payload / result / progress contract as extensions/h3/h3_runner.py (SGLang, BF16), so the Studio
and SageMaker async plumbing do not change. Differences:
  * t2va always works; fl2va (first / last frame) only if the bundled sd-cli exposes an init/end image flag
    (detected from `sd-cli --help`); ref2va / reference media are rejected with a clear error.
  * Resolution is capped (H3_SDCPP_MAX_SHORT_EDGE, default 544) and the denoiser is quantized (GGUF),
    so quality is lower than the official BF16 deployment.

Usage from the model card (flags --mode vid_gen, --cfg-scale 1.0 and --backend te=cpu are mandatory):
  sd-cli --mode vid_gen --diffusion-model minimax_h3_fl2va_pruned-UD-Q2_K_XL.gguf \
    --llm qwen3vl_32b_minimax_h3-Q2_K_M.gguf --vae minimax_h3_video_vae_fp16.safetensors \
    --audio-vae minimax_h3_audio_vae_fp32.safetensors --prompt "..." --width 640 --height 384 \
    --video-frames 25 --steps 4 --cfg-scale 1.0 --backend te=cpu --diffusion-fa --output out.webm

Env:
  H3_GGUF_QUANT            Q2_K | UD-Q2_K_XL | Q3_K | UD-Q3_K_XL | Q4_K (default) | Q5_0 | Q6_K | Q8_0
  H3_SDCPP_STEPS           denoising steps (default 8)
  H3_SDCPP_MAX_SHORT_EDGE  cap for the short edge in pixels (default 544)
  H3_SDCPP_OFFLOAD         1 = add --offload-to-cpu (default 1; fits 24-48GB GPUs)
  H3_SDCPP_BIN / SDCPP_BIN sd-cli path (default: sd-cli on PATH)
  H3_GGUF_REPO / H3_VAE_REPO   weight repos (default unsloth/MiniMax-H3-GGUF / Comfy-Org/MiniMax-H3)
  H3_SDCPP_WEIGHTS_DIR     pre-staged weights dir (default /opt/ml/model if it holds the files)
  H3_TIMEOUT_SECONDS       generation timeout (default 3500)
  HF_TOKEN / HF_HOME       Hugging Face auth / cache
License: these GGUF files are Model Derivatives under the MiniMax H3 Community License (see the repo NOTICE).
"""

from __future__ import annotations

import json
import logging
import os
import queue
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

try:
    import studio_runtime as rt
except ImportError:
    sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "common"))
    import studio_runtime as rt
try:
    import sd_common as sdc
except ImportError:  # running from the source tree (tests)
    sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "video" / "sdcpp"))
    import sd_common as sdc

logger = logging.getLogger("ext_h3_runner")
CAPABILITY = "generate"  # /ping capability name (Wan: "wan")

STAGE_RANGES = {
    "loading": (0.0, 0.03),
    "encoding": (0.03, 0.12),
    "denoising": (0.12, 0.90),
    "decoding": (0.90, 0.97),
    "uploading": (0.97, 1.0),
    "done": (1.0, 1.0),
}
FL2VA_QUANTS = ["Q2_K", "UD-Q2_K_XL", "Q3_K", "UD-Q3_K_XL", "Q4_K", "Q5_0", "Q6_K", "Q8_0"]
SMALL_QUANTS = {"Q2_K", "UD-Q2_K_XL"}  # pair with the Q2_K_M text encoder; everything else with Q4_K_M
GGUF_REPO = os.environ.get("H3_GGUF_REPO", "unsloth/MiniMax-H3-GGUF")
VAE_REPO = os.environ.get("H3_VAE_REPO", "Comfy-Org/MiniMax-H3")
VIDEO_VAE = "minimax_h3_video_vae_fp16.safetensors"
AUDIO_VAE = "minimax_h3_audio_vae_fp32.safetensors"
UNSUPPORTED_COND = "该量化版本暂不支持首尾帧/参考输入，请使用原版 SGLang 部署"
ASPECTS = sdc.ASPECTS


_env_int = sdc.env_int
# generic sd-cli helpers (re-exported so serve.py / tests use one interface for every runner)
detect_capabilities = sdc.detect_capabilities
explain_failure = sdc.explain_failure
parse_progress = sdc.parse_progress
to_mp4 = sdc.to_mp4
ffprobe_meta = sdc.ffprobe_meta


def quant() -> str:
    q = os.environ.get("H3_GGUF_QUANT", "Q4_K")
    if q not in FL2VA_QUANTS:
        raise ValueError(f"H3_GGUF_QUANT must be one of {', '.join(FL2VA_QUANTS)}")
    return q


def encoder_for(q: str) -> str:
    return "Q2_K_M" if q in SMALL_QUANTS else "Q4_K_M"


def weight_names(q: str) -> dict:
    return {
        "diffusion": f"minimax_h3_fl2va_pruned-{q}.gguf",
        "llm": f"qwen3vl_32b_minimax_h3-{encoder_for(q)}.gguf",
        "vae": VIDEO_VAE,
        "audio_vae": AUDIO_VAE,
    }


# --------------------------------------------------------------------------------------------
# Weights
# --------------------------------------------------------------------------------------------
def _find_in_repo(files, filename):
    """Pick the repo path whose basename equals filename (prefer the shortest path); no subfolder guessing."""
    hits = sorted((f for f in files if f.rsplit("/", 1)[-1] == filename), key=len)
    if not hits:
        raise FileNotFoundError(f"{filename} not found in repository")
    return hits[0]


def ensure_weights(q: str | None = None, hf=None) -> dict:
    """Return local paths for the denoiser, text encoder and both VAEs (download once, then cached)."""
    q = q or quant()
    names = weight_names(q)
    staged = Path(os.environ.get("H3_SDCPP_WEIGHTS_DIR", "/opt/ml/model"))
    found = {}
    if staged.is_dir():
        for key, fname in names.items():
            hits = sorted(staged.rglob(fname), key=lambda p: len(str(p)))
            if hits:
                found[key] = str(hits[0])
    missing = {k: v for k, v in names.items() if k not in found}
    if missing:
        if hf is None:
            import huggingface_hub as hf  # noqa: PLC0415 (lazy: tests inject a fake)
        token = os.environ.get("HF_TOKEN") or None
        cache = os.environ.get("HF_HOME")
        listing = {}
        for key, fname in missing.items():
            repo = VAE_REPO if key in ("vae", "audio_vae") else GGUF_REPO
            if repo not in listing:
                listing[repo] = list(hf.list_repo_files(repo, token=token))
            path_in_repo = _find_in_repo(listing[repo], fname)
            logger.info("downloading %s/%s", repo, path_in_repo)
            found[key] = hf.hf_hub_download(
                repo, path_in_repo, token=token, cache_dir=(f"{cache}/hub" if cache else None)
            )
    return found


# --------------------------------------------------------------------------------------------
# sd-cli capabilities / arguments
# --------------------------------------------------------------------------------------------
def sd_bin() -> str:
    return os.environ.get("H3_SDCPP_BIN") or sdc.sd_bin()


def plan_size(target: dict, max_short: int | None = None) -> tuple[int, int]:
    """Aspect + short edge -> (width, height), multiples of 32, short edge capped."""
    max_short = max_short or _env_int("H3_SDCPP_MAX_SHORT_EDGE", 544)
    short = min(int(target.get("short_edge") or 768), max_short)
    a, b = ASPECTS.get(str(target.get("aspect_ratio") or "16:9"), (16, 9))  # "auto" -> 16:9
    r32 = lambda x: max(32, int(round(x / 32.0)) * 32)  # noqa: E731
    if a >= b:
        return r32(short * a / b), r32(short)
    return r32(short), r32(short * b / a)


def frames_for(duration) -> int:
    d = max(4.0, min(float(duration or 8), 15.0))
    return max(4, int(round(d * 24 / 4)) * 4)


def build_args(
    binary,
    weights,
    *,
    prompt,
    width,
    height,
    frames,
    steps,
    seed,
    output,
    caps,
    offload=True,
    init_img=None,
    end_img=None,
) -> list[str]:
    args = [
        binary,
        "--mode",
        "vid_gen",
        "--diffusion-model",
        weights["diffusion"],
        "--llm",
        weights["llm"],
        "--vae",
        weights["vae"],
        "--audio-vae",
        weights["audio_vae"],
        "--prompt",
        prompt,
        "--width",
        str(width),
        "--height",
        str(height),
        "--video-frames",
        str(frames),
        "--steps",
        str(steps),
        "--cfg-scale",
        "1.0",  # distilled + cfg-free: sd-cli aborts above 1.0
        "--backend",
        "te=cpu",  # keep the 12-17 GB text encoder off the GPU
        "--output",
        output,
    ]
    if caps.get("diffusion_fa", True):
        args.append("--diffusion-fa")
    if offload and caps.get("offload", True):
        args.append("--offload-to-cpu")
    if seed is not None and caps.get("seed", True):
        args += ["--seed", str(int(seed))]
    if init_img:
        args += ["--init-img", init_img]
    if end_img:
        args += ["--end-img", end_img]
    return args


# --------------------------------------------------------------------------------------------
# Job execution
# --------------------------------------------------------------------------------------------
def validate(payload, caps):
    if not isinstance(payload, dict) or not payload.get("task_id"):
        raise ValueError("task_id is required")
    req = payload.get("request") or {}
    if not isinstance(req.get("prompt"), str) or not req["prompt"].strip():
        raise ValueError("request.prompt is required")
    conditions = req.get("conditions") or []
    target = dict(req.get("target") or {})
    if target.get("duration_seconds") is not None and not 4 <= float(target["duration_seconds"]) <= 15:
        raise ValueError("target.duration_seconds must be within 4..15")
    task = (req.get("task") or "auto").lower()
    if task == "ref2va" or any(c.get("role") == "reference" or c.get("type") != "image" for c in conditions):
        raise ValueError(UNSUPPORTED_COND)
    first = last = None
    if conditions:
        if not caps.get("init_img"):
            raise ValueError(UNSUPPORTED_COND)
        for c in conditions:
            idx = int(c.get("frame_index") or 0)
            if idx <= 0 and first is None:
                first = c
            elif last is None:
                last = c
            else:
                raise ValueError("最多支持首帧 + 尾帧两张图片")
        if last is not None and not caps.get("end_img"):
            raise ValueError(UNSUPPORTED_COND)
        task = "fl2va"
    elif task not in ("auto", "t2va"):
        raise ValueError(f"task {task} needs keyframe conditions")
    else:
        task = "t2va"
    return task, req, target, first, last


def run_job(
    payload: dict,
    storage: rt.Storage,
    reporter: rt.ProgressReporter | None = None,
    weights: dict | None = None,
    caps: dict | None = None,
    binary: str | None = None,
) -> dict:
    """Run one H3 job with sd-cli. Never raises; returns the RESULT document."""
    task_id = str(payload.get("task_id") or "unknown")
    reporter = reporter or rt.ProgressReporter(task_id, storage, stage_ranges=STAGE_RANGES, model="h3")
    q = os.environ.get("H3_GGUF_QUANT", "Q4_K")
    result = {
        "task_id": task_id,
        "model": "h3",
        "mode": None,
        "status": "failed",
        "video": None,
        "artifacts_prefix": None,
        "sglang_id": None,
        "timing": {},
        "error": None,
        "variant": {"runtime": "sdcpp", "quant": q},
    }
    start = time.perf_counter()
    workdir = tempfile.mkdtemp(prefix="h3sd-")
    proc = None
    try:
        q = quant()
        binary = binary or sd_bin()
        caps = caps if caps is not None else detect_capabilities(binary)
        task, req, target, first, last = validate(payload, caps)
        result["mode"] = task
        reporter.set_stage("loading", label="Loading GGUF weights")
        weights = weights or ensure_weights(q)
        init_img = (
            rt.fetch_uri(first["uri"], workdir, storage.s3_client() if hasattr(storage, "s3") else None, "first")
            if first
            else None
        )
        end_img = (
            rt.fetch_uri(last["uri"], workdir, storage.s3_client() if hasattr(storage, "s3") else None, "last")
            if last
            else None
        )
        width, height = plan_size(target)
        frames = frames_for(target.get("duration_seconds"))
        steps = _env_int("H3_SDCPP_STEPS", 8)
        out_webm = os.path.join(workdir, "out.webm")
        args = build_args(
            binary,
            weights,
            prompt=req["prompt"],
            width=width,
            height=height,
            frames=frames,
            steps=steps,
            seed=req.get("seed"),
            output=out_webm,
            caps=caps,
            offload=os.environ.get("H3_SDCPP_OFFLOAD", "1") != "0",
            init_img=init_img,
            end_img=end_img,
        )
        logger.info("sd-cli %dx%d %d frames %d steps quant=%s", width, height, frames, steps, q)
        reporter.set_stage("encoding", label="Encoding prompt")
        # semgrep: argument list (no shell) to the fixed sd-cli binary; the prompt is one argv item, never parsed by a shell
        proc = subprocess.Popen(
            args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1
        )  # nosemgrep
        lines: queue.Queue = queue.Queue()
        threading.Thread(target=lambda: [lines.put(ln) for ln in proc.stdout] and None, daemon=True).start()
        timeout = _env_int("H3_TIMEOUT_SECONDS", 3500)
        tail: list[str] = []
        while True:
            if reporter.cancelled():
                proc.kill()
                proc.wait(timeout=10)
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
            if not parse_progress(line) and line.strip():
                logger.info("sd-cli: %s", line.rstrip()[:500])  # 完整输出进 CloudWatch，便于排查崩溃原因
            parsed = parse_progress(line)
            if not parsed:
                continue
            stage, done, total = parsed
            if stage != reporter.stage:
                reporter.set_stage(
                    stage,
                    label={
                        "denoising": "Generating video + audio",
                        "decoding": "Decoding video + audio",
                        "encoding": "Encoding prompt",
                        "loading": "Loading GGUF weights",
                    }[stage],
                    total=total,
                    unit="steps" if total else None,
                )
            if done is not None:
                reporter.set_count(done, total)
        if proc.returncode != 0:
            raise RuntimeError(explain_failure(proc.returncode, tail))
        if not os.path.isfile(out_webm):
            raise RuntimeError("sd-cli finished without writing the output video")

        reporter.set_stage("uploading", label="Uploading video")
        out_mp4 = os.path.join(workdir, "video.mp4")
        if to_mp4(out_webm, out_mp4):
            path, fmt, ctype = out_mp4, "mp4", "video/mp4"
        else:
            path, fmt, ctype = out_webm, "webm", "video/webm"
        meta = ffprobe_meta(path)
        uri = storage.write_file(f"video.{fmt}", path, ctype)
        storage.write_bytes(
            "request.json",
            json.dumps(
                {
                    "payload_request": req,
                    "sdcpp": {
                        "width": width,
                        "height": height,
                        "frames": frames,
                        "steps": steps,
                        "quant": q,
                        "first_frame": bool(init_img),
                        "last_frame": bool(end_img),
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
            "seconds": meta.get("seconds") or round(frames / 24, 3),
            "width": meta.get("width") or width,
            "height": meta.get("height") or height,
            "fps": meta.get("fps", 24),
        }
        result["status"] = "succeeded"
    except InterruptedError as exc:
        result["status"] = "cancelled"
        result["error"] = str(exc) or "cancelled"
    except Exception as exc:
        logger.exception("H3 sd-cli job %s failed", task_id)
        result["status"] = "failed"
        result["error"] = str(exc) if str(exc) == UNSUPPORTED_COND else f"{type(exc).__name__}: {exc}"
    finally:
        if proc and proc.poll() is None:
            proc.kill()
        shutil.rmtree(workdir, ignore_errors=True)
    result["variant"]["quant"] = q
    result["timing"]["e2e_seconds"] = round(time.perf_counter() - start, 3)
    result["artifacts_prefix"] = storage.artifacts_prefix()
    if result["status"] == "succeeded":
        try:
            storage.write_bytes(
                "result.json", json.dumps(result, ensure_ascii=False, indent=2).encode(), "application/json"
            )
        except Exception as exc:
            logger.warning("could not write result.json: %s", exc)
    reporter.finish(result["status"], result["error"] or "done")
    return result
