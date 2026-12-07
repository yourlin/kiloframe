"""Generic stable-diffusion.cpp (`sd-cli`) helpers shared by the video runners in this image.

Model-independent pieces only: locating sd-cli, probing its optional flags, parsing its progress output, turning a
crash tail into a readable error, and converting / probing the output video. Each runner (wan_runner.py, and any
runner contributed by an extension) keeps its own weights, sizes, frame counts and argument list.

Env:
  SDCPP_BIN   sd-cli path (default: sd-cli on PATH)
"""

from __future__ import annotations

import logging
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

try:
    import studio_runtime as rt
except ImportError:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "common"))
    import studio_runtime as rt

logger = logging.getLogger("sd_common")

ASPECTS = {
    "16:9": (16, 9),
    "9:16": (9, 16),
    "1:1": (1, 1),
    "4:3": (4, 3),
    "3:4": (3, 4),
    "21:9": (21, 9),
    "3:2": (3, 2),
    "2:3": (2, 3),
}


def env_int(name, default):
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return int(default)


_env_int = env_int  # pre-split name


def sd_bin() -> str:
    return os.environ.get("SDCPP_BIN") or shutil.which("sd-cli") or "sd-cli"


def detect_capabilities(binary: str | None = None) -> dict:
    """Parse `sd-cli --help` for optional flags (first/last frame, offload, flash attention)."""
    binary = binary or sd_bin()
    try:
        # semgrep: argument list (no shell) to a fixed program; inputs are runtime-created temp paths / option values
        proc = subprocess.run([binary, "--help"], capture_output=True, text=True, timeout=30)  # nosemgrep
        text = (proc.stdout or "") + (proc.stderr or "")
    except Exception as exc:
        logger.warning("sd-cli --help failed: %s", exc)
        text = ""
    has = lambda flag: re.search(rf"(^|\s){re.escape(flag)}(\s|,|=|$)", text, re.M) is not None  # noqa: E731
    return {
        "available": bool(text),
        "vid_gen": "vid_gen" in text,
        "init_img": has("--init-img") or has("-i"),
        "end_img": has("--end-img"),
        "offload": has("--offload-to-cpu"),
        "diffusion_fa": has("--diffusion-fa"),
        "seed": has("--seed") or has("-s"),
    }


_KEY_PATTERNS = (
    "GGML_ASSERT",
    "GGML_ABORT",
    "CUDA error",
    "out of memory",
    "cudaMalloc",
    "failed to allocate",
    "error:",
    "Error:",
    "[ERROR]",
    "terminate called",
    "what():",
    "Aborted",
    "Segmentation fault",
)
_BACKTRACE = re.compile(r"^(/\S+\(\+?0x[0-9a-f]+\)|.*\[0x[0-9a-f]+\]$)")


def explain_failure(returncode, tail) -> str:
    """Pick the real error lines from sd-cli output (not backtrace addresses) and give an actionable hint for VRAM / RAM exhaustion."""
    useful = [ln.strip() for ln in tail if ln.strip() and not _BACKTRACE.match(ln.strip())]
    keys = [ln for ln in useful if any(p in ln for p in _KEY_PATTERNS)]
    picked = list(dict.fromkeys(keys or useful))[-4:]  # dedupe: the same error is often printed hundreds of times
    text = " | ".join(picked)
    text = (
        re.sub(r"(.{12,200}?)\1+", r"\1", text)[:800] or "no output"
    )  # keep a single copy of errors repeated within one line
    low = text.lower()
    hint = ""
    if "out of memory" in low or "cudamalloc" in low or "failed to allocate" in low:
        hint = " — GPU/CPU memory exhausted: try a shorter duration or lower resolution, a smaller GGUF quant, or a larger instance"
    elif "cp.async" in low or "no kernel image" in low or "unsupported gpu architecture" in low:
        hint = " — the CUDA build lacks kernels for this GPU architecture; rebuild the image (CMAKE_CUDA_ARCHITECTURES)"
    elif returncode in (-9, 137):
        hint = " — killed (likely host RAM exhausted): use an instance with more memory or a smaller GGUF quant"
    return f"sd-cli exited with {returncode}: {text}{hint}"


_STEP_RE = re.compile(r"(?:\|[=\-> ]*\|\s*|step\s*)(\d+)\s*/\s*(\d+)", re.I)


def parse_progress(line: str):
    """Map one sd-cli output line to (stage, completed, total) or (stage, None, None); None if irrelevant."""
    m = _STEP_RE.search(line)
    if m:
        done, total = int(m.group(1)), int(m.group(2))
        if total > 0:
            return "denoising", done, total
    low = line.lower()
    if "decod" in low or "vae" in low and "decode" in low:
        return "decoding", None, None
    if "condition" in low or "text encoder" in low or "llm" in low and "encod" in low or "get_learned" in low:
        return "encoding", None, None
    if "loading" in low or "load " in low:
        return "loading", None, None
    return None


def to_mp4(src: str, dst: str) -> bool:
    """sd-cli writes webm; transcode to H.264 + AAC mp4 when ffmpeg is available."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return False
    # semgrep: argument list (no shell) to a fixed program; inputs are runtime-created temp paths / option values
    proc = subprocess.run(
        [
            ffmpeg,
            "-y",
            "-loglevel",
            "error",
            "-i",
            src,
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",  # nosemgrep
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            dst,
        ],
        capture_output=True,
        timeout=600,
    )
    if proc.returncode != 0:
        logger.warning("ffmpeg webm->mp4 failed: %s", proc.stderr[-500:])
        return False
    return True


ffprobe_meta = rt.ffprobe_meta
