"""SeedVR2 one-step diffusion restoration / super-resolution (ByteDance-Seed, Apache-2.0) for upscale.py.

Shared by the image endpoint and the video endpoint ("generation + upscale" profile). The model code is the standalone
inference CLI of numz/ComfyUI-SeedVR2_VideoUpscaler (Apache-2.0, pinned commit, SDPA attention: no flash-attn / apex),
installed at SEEDVR2_DIR in its own venv (SEEDVR2_PYTHON) that reuses the image's torch. It runs as a subprocess, so
its VRAM is released as soon as the job ends.

Weights (Apache-2.0, repackaged as safetensors from ByteDance-Seed/SeedVR2-3B / -7B) are downloaded at runtime from
pinned Hugging Face revisions into SEEDVR2_MODEL_DIR and sha256-checked once (a marker file records the check), so
the CLI never falls back to its own unpinned download.
"""

from __future__ import annotations

import hashlib
import logging
import os
import subprocess
import threading
import time
from pathlib import Path

logger = logging.getLogger("seedvr2")

SEEDVR2_DIR = os.environ.get("SEEDVR2_DIR", "/opt/seedvr2")
SEEDVR2_PYTHON = os.environ.get("SEEDVR2_PYTHON", "/opt/venv-seedvr2/bin/python")
MODEL_DIR = os.environ.get("SEEDVR2_MODEL_DIR") or os.path.join(os.environ.get("HF_HOME") or "/tmp/hf", "seedvr2")  # nosec B108 - fallback equals the Dockerfile ENV HF_HOME=/tmp/hf (the container's cache dir)
TIMEOUT = int(os.environ.get("SEEDVR2_TIMEOUT", str(3 * 3600)))
# Temporal batch for video (4n+1): larger = steadier across frames, more VRAM. 21 fits 1080p on 32 GB with tiled VAE.
VIDEO_BATCH = int(os.environ.get("SEEDVR2_BATCH_SIZE", "21"))
BLOCKS_TO_SWAP = int(os.environ.get("SEEDVR2_BLOCKS_TO_SWAP", "0"))  # >0 moves DiT blocks to RAM (smaller GPUs)
# Videos stream through in chunks (blended over a few overlapping frames) so a 60 s clip does not sit in RAM at once
VIDEO_CHUNK = int(os.environ.get("SEEDVR2_CHUNK_FRAMES", str(VIDEO_BATCH * 5)))
VIDEO_OVERLAP = int(os.environ.get("SEEDVR2_TEMPORAL_OVERLAP", "4"))

# file -> (Hugging Face repo, pinned revision, sha256); the sha256s match the CLI's own model registry
WEIGHTS = {
    "seedvr2_ema_3b_fp16.safetensors": (
        "numz/SeedVR2_comfyUI",
        "09ced71023636e9bc8cdf9cdecfb2625d1e691e8",
        "2fd0e03a3dad24e07086750360727ca437de4ecd456f769856e960ae93e2b304",
    ),
    "seedvr2_ema_7b_fp8_e4m3fn_mixed_block35_fp16.safetensors": (
        "AInVFX/SeedVR2_comfyUI",
        "d815ba1097e3bb6afb121f961545782ae0bbdaa8",
        "3d68b5ec0b295ae28092e355c8cad870edd00b817b26587d0cb8f9dd2df19bb2",
    ),
    "ema_vae_fp16.safetensors": (
        "numz/SeedVR2_comfyUI",
        "09ced71023636e9bc8cdf9cdecfb2625d1e691e8",
        "20678548f420d98d26f11442d3528f8b8c94e57ee046ef93dbb7633da8612ca1",
    ),
}
VAE = "ema_vae_fp16.safetensors"

_LOCKS = {name: threading.Lock() for name in WEIGHTS}


def available() -> bool:
    return os.path.isfile(os.path.join(SEEDVR2_DIR, "inference_cli.py")) and os.path.isfile(SEEDVR2_PYTHON)


def _sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(16 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def ensure_weight(name: str) -> str:
    """Download one weight file at its pinned revision and verify its sha256 (once; a .sha256 marker records it)."""
    repo, rev, digest = WEIGHTS[name]
    path = os.path.join(MODEL_DIR, name)
    marker = path + ".sha256"
    with _LOCKS[name]:
        if os.path.isfile(path) and os.path.isfile(marker) and Path(marker).read_text().strip() == digest:
            return path
        os.makedirs(MODEL_DIR, exist_ok=True)
        if not os.path.isfile(path):
            import huggingface_hub as hf  # noqa: PLC0415

            logger.info("downloading %s from %s@%s", name, repo, rev[:12])
            hf.hf_hub_download(repo, name, revision=rev, local_dir=MODEL_DIR, token=os.environ.get("HF_TOKEN") or None)
        actual = _sha256(path)
        if actual != digest:
            os.remove(path)
            raise RuntimeError(f"sha256 mismatch for {name}: {actual} != {digest}")
        Path(marker).write_text(digest)
        return path


def prefetch(dits=("seedvr2_ema_3b_fp16.safetensors",)):
    """Background download at container start (does not gate /ping; other upscale models work meanwhile)."""

    def run():
        for name in (VAE, *dits):
            try:
                ensure_weight(name)
            except Exception:  # noqa: BLE001 — retried by the first job that needs it
                logger.exception("SeedVR2 prefetch of %s failed", name)

    threading.Thread(target=run, daemon=True, name="seedvr2-prefetch").start()


def build_command(src: str, dst: str, dit: str, size: tuple[int, int], kind: str) -> list[str]:
    """CLI arguments: short side = resolution, long side = max_resolution (the caller resizes to the exact size after)."""
    w, h = size
    return [
        SEEDVR2_PYTHON,
        os.path.join(SEEDVR2_DIR, "inference_cli.py"),
        src,
        "--output",
        dst,
        "--model_dir",
        MODEL_DIR,
        "--dit_model",
        dit,
        "--resolution",
        str(min(w, h)),
        "--max_resolution",
        str(max(w, h)),
        "--batch_size",
        str(1 if kind == "image" else VIDEO_BATCH),
        "--seed",
        "42",
        "--color_correction",
        "lab",
        "--attention_mode",
        "sdpa",
        "--video_backend",
        "ffmpeg",
        # DiT and VAE take turns on the GPU; tiled VAE keeps 1080p+ within 32 GB
        "--dit_offload_device",
        "cpu",
        "--vae_offload_device",
        "cpu",
        "--vae_encode_tiled",
        "--vae_decode_tiled",
        *(
            ["--chunk_size", str(VIDEO_CHUNK), "--temporal_overlap", str(VIDEO_OVERLAP)]
            if kind == "video" and VIDEO_CHUNK > 0
            else []
        ),
        *(["--blocks_to_swap", str(BLOCKS_TO_SWAP)] if BLOCKS_TO_SWAP > 0 else []),
    ]


def run(src: str, dst: str, dit: str, size: tuple[int, int], kind: str, cancelled=lambda: False) -> None:
    """Upscale one image (dst .png) or video (dst .mp4, no audio) with SeedVR2; raises on failure / cancellation."""
    if not available():
        raise RuntimeError(
            "SeedVR2 is not installed in this image (rebuild it; the video image needs MUSE_EXTRAS=upscale)"
        )
    ensure_weight(VAE)
    ensure_weight(dit)
    cmd = build_command(src, dst, dit, size, kind)
    env = {**os.environ, "PYTHONUNBUFFERED": "1", "PYTORCH_CUDA_ALLOC_CONF": "expandable_segments:True"}
    logger.info("seedvr2: %s -> %s (%s, %dx%d)", os.path.basename(src), os.path.basename(dst), dit, *size)
    # semgrep: argument list (no shell) to a fixed program; inputs are runtime-created temp paths / option values
    proc = subprocess.Popen(
        cmd, cwd=SEEDVR2_DIR, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True
    )  # nosemgrep
    tail: list[str] = []

    def pump():
        for line in proc.stdout:
            line = line.rstrip()
            if line:
                logger.info("[seedvr2] %s", line)
                tail.append(line)
                del tail[:-30]

    reader = threading.Thread(target=pump, daemon=True)
    reader.start()
    start = time.monotonic()
    try:
        while proc.poll() is None:
            if cancelled():
                raise InterruptedError("cancelled")
            if time.monotonic() - start > TIMEOUT:
                raise TimeoutError(f"SeedVR2 exceeded {TIMEOUT}s")
            # semgrep: bounded poll interval while the subprocess runs
            time.sleep(1)  # nosemgrep
    finally:
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=30)
            except subprocess.TimeoutExpired:
                proc.kill()
        reader.join(timeout=5)
    if proc.returncode != 0 or not os.path.isfile(dst):
        detail = " | ".join(tail[-5:])
        raise RuntimeError(f"SeedVR2 failed (exit {proc.returncode}): {detail}")
