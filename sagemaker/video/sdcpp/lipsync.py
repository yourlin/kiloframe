"""Lip-sync on the video endpoint: LatentSync 1.6 (ByteDance) with MediaPipe face landmarks.

  request = {"task": "lipsync",
             "input": {"uri": "s3://…/video.mp4"},            # the clip whose mouth gets re-animated
             "audio": {"uri": "s3://…/voice.wav|mp3|mp4"},    # speech / vocals (any ffmpeg-readable file)
             "audio_offset": 0.0,                              # seconds into the audio to start from
             "fit": "video" | "audio",                         # video (default): keep the clip length, trim / pad
                                                               #   the audio; audio: follow the audio length
                                                               #   (the clip ping-pong loops, upstream behaviour)
             "steps": 20, "guidance": 1.5, "seed": 1247}

Licences: LatentSync code Apache-2.0; LatentSync-1.6 weights CreativeML OpenRAIL++-M (commercial use allowed
with use restrictions, e.g. no impersonation / disinformation); Whisper tiny MIT; sd-vae-ft-mse MIT;
MediaPipe + face_landmarker.task Apache-2.0. insightface (non-commercial weights) is NOT used: the face detector
is replaced by lipsync_face_detector.py at image build time.

Weights: /opt/ml/model/latentsync/{latentsync_unet.pt, whisper/tiny.pt} if staged, otherwise downloaded from
Hugging Face at pinned revisions (prefetched in the background at container start). The pipeline is loaded on
the first lip-sync job and moved back to CPU RAM afterwards, so the GPU is free for sd-cli between jobs.
Output video is 25 fps (LatentSync's native rate) at the input resolution, with the given audio muxed in.
"""

from __future__ import annotations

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

logger = logging.getLogger("lipsync")
LATENTSYNC_DIR = Path(os.environ.get("LATENTSYNC_DIR", "/opt/latentsync"))
STAGED_DIR = Path(os.environ.get("LIPSYNC_WEIGHTS_DIR", "/opt/ml/model/latentsync"))
WEIGHTS_REPO, WEIGHTS_REV = "ByteDance/LatentSync-1.6", "c42c7e6c8e9c213626389fa7d9a3c444b8536353"
VAE_REPO, VAE_REV = "stabilityai/sd-vae-ft-mse", "31f26fdeee1355a5c34592e401dd41e45d25a493"
UNET_CONFIG = "configs/unet/stage2_512.yaml"
MAX_SECONDS = float(os.environ.get("LIPSYNC_MAX_SECONDS", "60"))
FPS, SAMPLE_RATE = 25, 16000
STAGE_RANGES = {
    "loading": (0.0, 0.1),
    "aligning": (0.1, 0.25),
    "lipsync": (0.25, 0.88),
    "restoring": (0.88, 0.95),
    "encoding": (0.95, 0.97),
    "uploading": (0.97, 1.0),
}

_LOCK = threading.Lock()  # one pipeline run at a time
_WLOCK = threading.Lock()  # weights download
_STATE: dict = {"weights": None, "error": None, "pipeline": None, "dtype": None, "config": None}


# --------------------------------------------------------------------------------------------
# request validation (pure; unit-tested)
# --------------------------------------------------------------------------------------------
def validate(req: dict) -> dict:
    video = str((req.get("input") or {}).get("uri") or "").strip()
    audio = str((req.get("audio") or {}).get("uri") or "").strip()
    if not video:
        raise ValueError("input.uri (video) is required")
    if not audio:
        raise ValueError("audio.uri is required")
    fit = req.get("fit") or "video"
    if fit not in ("video", "audio"):
        raise ValueError("fit must be video or audio")
    offset = float(req.get("audio_offset") or 0)
    if offset < 0:
        raise ValueError("audio_offset must be >= 0")
    steps = int(req.get("steps") or 20)
    if not 5 <= steps <= 50:
        raise ValueError("steps must be within 5..50")
    guidance = float(req.get("guidance") or 1.5)
    if not 1.0 <= guidance <= 3.0:
        raise ValueError("guidance must be within 1.0..3.0")
    seed = int(req.get("seed") if req.get("seed") is not None else 1247)
    return {
        "video": video,
        "audio": audio,
        "fit": fit,
        "audio_offset": offset,
        "steps": steps,
        "guidance": guidance,
        "seed": seed,
    }


def output_seconds(video_seconds: float, audio_seconds: float, fit: str) -> float:
    """Clip length after fitting, capped at MAX_SECONDS. audio_seconds is what remains after audio_offset."""
    sec = video_seconds if fit == "video" else audio_seconds
    if sec <= 0:
        raise ValueError("audio is empty after audio_offset" if fit == "audio" else "video has no frames")
    return min(sec, MAX_SECONDS)


def audio_ffmpeg_args(src: str, dst: str, offset: float, seconds: float) -> list[str]:
    """Mono 16 kHz WAV of exactly `seconds` (trimmed, or padded with silence when the audio is shorter)."""
    return [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-nostdin",
        "-ss",
        f"{offset:.3f}",
        "-i",
        src,
        "-vn",
        "-ac",
        "1",
        "-ar",
        str(SAMPLE_RATE),
        "-af",
        f"apad=whole_dur={seconds:.3f}",
        "-t",
        f"{seconds:.3f}",
        "-c:a",
        "pcm_s16le",
        dst,
    ]


def probe_seconds(path: str) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", path],
        capture_output=True,
        text=True,
        timeout=60,
    )
    try:
        return float(out.stdout.strip())
    except ValueError:
        return 0.0


# --------------------------------------------------------------------------------------------
# weights / pipeline
# --------------------------------------------------------------------------------------------
def ensure_weights() -> dict:
    """Paths of the LatentSync UNet + Whisper tiny; the VAE is resolved via the HF cache at load time."""
    if _STATE["weights"]:
        return _STATE["weights"]
    with _WLOCK:
        if _STATE["weights"]:
            return _STATE["weights"]
        try:
            unet, whisper = STAGED_DIR / "latentsync_unet.pt", STAGED_DIR / "whisper" / "tiny.pt"
            cache = os.environ.get("HF_HOME")
            kw = {"cache_dir": f"{cache}/hub" if cache else None}
            import huggingface_hub as hf  # noqa: PLC0415

            if not unet.is_file():
                unet = Path(hf.hf_hub_download(WEIGHTS_REPO, "latentsync_unet.pt", revision=WEIGHTS_REV, **kw))
            if not whisper.is_file():
                whisper = Path(hf.hf_hub_download(WEIGHTS_REPO, "whisper/tiny.pt", revision=WEIGHTS_REV, **kw))
            vae = hf.snapshot_download(
                VAE_REPO, revision=VAE_REV, allow_patterns=["config.json", "*.safetensors"], **kw
            )
            _STATE["weights"] = {"unet": str(unet), "whisper": str(whisper), "vae": vae}
            _STATE["error"] = None
            logger.info("lip-sync weights ready")
        except Exception as exc:  # noqa: BLE001 — surfaced in job errors; retried on the next job
            _STATE["error"] = f"{type(exc).__name__}: {exc}"
            logger.exception(
                "lip-sync weights download failed"
            )  # prefetch() swallows the error in its thread; this log is its only record  # nosemgrep: logging-error-without-handling
            raise
    return _STATE["weights"]


def prefetch():
    """Background download at container start (does not gate /ping: generation works without it)."""
    threading.Thread(target=lambda: _quiet(ensure_weights), daemon=True, name="lipsync-prefetch").start()


def _quiet(fn):
    try:
        fn()
    except Exception:  # noqa: BLE001
        pass


def _import_latentsync():
    if str(LATENTSYNC_DIR) not in sys.path:
        sys.path.insert(0, str(LATENTSYNC_DIR))


def load_pipeline():
    """Build once (CPU-resident between jobs); returns (pipeline, dtype, config)."""
    if _STATE["pipeline"] is not None:
        return _STATE["pipeline"], _STATE["dtype"], _STATE["config"]
    w = ensure_weights()
    _import_latentsync()
    import torch  # noqa: PLC0415
    from diffusers import AutoencoderKL, DDIMScheduler  # noqa: PLC0415
    from latentsync.models.unet import UNet3DConditionModel  # noqa: PLC0415
    from latentsync.pipelines.lipsync_pipeline import LipsyncPipeline  # noqa: PLC0415
    from latentsync.whisper.audio2feature import Audio2Feature  # noqa: PLC0415
    from omegaconf import OmegaConf  # noqa: PLC0415

    config = OmegaConf.load(str(LATENTSYNC_DIR / UNET_CONFIG))
    dtype = torch.float16 if torch.cuda.get_device_capability()[0] > 7 else torch.float32
    scheduler = DDIMScheduler.from_pretrained(str(LATENTSYNC_DIR / "configs"))
    audio_encoder = Audio2Feature(
        model_path=w["whisper"],
        device="cuda",
        num_frames=config.data.num_frames,
        audio_feat_length=config.data.audio_feat_length,
    )
    vae = AutoencoderKL.from_pretrained(w["vae"], torch_dtype=dtype)
    vae.config.scaling_factor = 0.18215
    vae.config.shift_factor = 0
    unet, _ = UNet3DConditionModel.from_pretrained(OmegaConf.to_container(config.model), w["unet"], device="cpu")
    pipe = LipsyncPipeline(vae=vae, audio_encoder=audio_encoder, unet=unet.to(dtype=dtype), scheduler=scheduler)
    _STATE.update(pipeline=pipe, dtype=dtype, config=config)
    return pipe, dtype, config


def _offload(pipe):
    """Move the pipeline back to CPU RAM so sd-cli (video generation) gets the whole GPU."""
    try:
        import torch  # noqa: PLC0415

        pipe.to("cpu")
        pipe.audio_encoder.model.to("cpu")
        pipe.audio_encoder.device = "cpu"
        torch.cuda.empty_cache()
    except Exception:  # noqa: BLE001
        logger.exception("offload failed; freeing the pipeline instead")
        _STATE["pipeline"] = None


def _to_gpu(pipe):
    pipe.to("cuda")
    pipe.audio_encoder.model.to("cuda")
    pipe.audio_encoder.device = "cuda"


class _Progress:
    """Stands in for the `tqdm` module inside lipsync_pipeline to report stages and honour cancellation.
    Call order upstream: affine_transform_video (no desc) → inference loop (desc) → restore_video (no desc)."""

    def __init__(self, reporter):
        self.reporter, self.seen_inference = reporter, False

    def tqdm(self, iterable, desc=None, **_):
        items = list(iterable) if not hasattr(iterable, "__len__") else iterable
        total = len(items)
        if desc and "inference" in desc.lower():
            self.seen_inference = True
            stage, label = "lipsync", f"Lip-sync · {total} × 16 frames"
        elif self.seen_inference:
            stage, label = "restoring", "Restoring faces"
        else:
            stage, label = "aligning", "Detecting faces (MediaPipe)"
        self.reporter.set_stage(stage, label=label, total=total, unit="frames" if stage != "lipsync" else "chunks")
        for i, item in enumerate(items):
            if self.reporter.cancelled():
                raise InterruptedError("cancelled")
            yield item
            self.reporter.set_count(i + 1, total)


# --------------------------------------------------------------------------------------------
# job
# --------------------------------------------------------------------------------------------
def run_lipsync(payload: dict, storage, reporter=None) -> dict:
    task_id = str(payload.get("task_id") or "unknown")
    reporter = reporter or rt.ProgressReporter(task_id, storage, stage_ranges=STAGE_RANGES, model="video")
    result = {
        "task_id": task_id,
        "model": "video",
        "mode": "lipsync",
        "status": "failed",
        "images": [],
        "video": None,
        "artifacts_prefix": None,
        "timing": {},
        "error": None,
    }
    start = time.perf_counter()
    workdir = tempfile.mkdtemp(prefix="lipsync-")
    pipe = None
    try:
        r = validate(payload.get("request") or {})
        reporter.set_stage("loading", label="Loading LatentSync 1.6")
        video = rt.fetch_uri(r["video"], workdir, storage.s3_client(), "source")
        audio_src = rt.fetch_uri(r["audio"], workdir, storage.s3_client(), "in_voice")
        vsec = probe_seconds(video)
        asec = max(0.0, probe_seconds(audio_src) - r["audio_offset"])
        seconds = output_seconds(vsec, asec, r["fit"])
        audio = os.path.join(workdir, "voice.wav")
        # semgrep: argument list (no shell) to a fixed program; inputs are runtime-created temp paths / option values
        subprocess.run(
            audio_ffmpeg_args(audio_src, audio, r["audio_offset"], seconds), check=True, timeout=300
        )  # nosemgrep
        if r["fit"] == "video" and seconds < vsec:  # capped at MAX_SECONDS: trim the clip too
            short = os.path.join(workdir, "source_trim.mp4")
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-loglevel",
                    "error",
                    "-nostdin",
                    "-i",
                    video,
                    "-t",
                    f"{seconds:.3f}",
                    "-an",
                    "-c:v",
                    "libx264",
                    "-crf",
                    "16",
                    short,
                ],
                check=True,
                timeout=600,
            )
            video = short
        with _LOCK:  # one pipeline, one job at a time (serve.py also serialises jobs)
            pipe, dtype, config = load_pipeline()
            result["timing"]["load_seconds"] = round(time.perf_counter() - start, 3)
            _to_gpu(pipe)
            _import_latentsync()
            import latentsync.pipelines.lipsync_pipeline as lp  # noqa: PLC0415
            from accelerate.utils import set_seed  # noqa: PLC0415

            lp.tqdm = _Progress(reporter)
            set_seed(r["seed"])
            t0 = time.perf_counter()
            out = os.path.join(workdir, "video.mp4")
            cwd = os.getcwd()
            os.chdir(workdir)  # upstream writes ./temp/ relative to the working directory
            try:
                pipe(
                    video_path=video,
                    audio_path=audio,
                    video_out_path=out,
                    num_frames=config.data.num_frames,
                    num_inference_steps=r["steps"],
                    guidance_scale=r["guidance"],
                    weight_dtype=dtype,
                    width=config.data.resolution,
                    height=config.data.resolution,
                    mask_image_path=str(LATENTSYNC_DIR / config.data.mask_image_path),
                    temp_dir=os.path.join(workdir, "temp"),
                )
            finally:
                os.chdir(cwd)
                _offload(pipe)
            result["timing"]["lipsync_seconds"] = round(time.perf_counter() - t0, 3)
        if not os.path.isfile(out) or os.path.getsize(out) == 0:
            raise RuntimeError("LatentSync produced no output (see logs)")
        reporter.set_stage("encoding", label="Probing output")
        import upscale  # noqa: PLC0415 — shared ffprobe helper

        info = upscale.probe_video(out)
        reporter.set_stage("uploading", label="Uploading")
        uri = storage.write_file("video.mp4", out, "video/mp4")
        result["video"] = {
            **storage.ref(uri),
            "format": "mp4",
            "width": info["width"],
            "height": info["height"],
            "fps": info["fps"],
            "seconds": info["seconds"],
            "frames": info["frames"],
        }
        result["lipsync"] = {
            "fit": r["fit"],
            "audio_offset": r["audio_offset"],
            "seconds": round(seconds, 3),
            "steps": r["steps"],
            "guidance": r["guidance"],
            "seed": r["seed"],
        }
        result["status"] = "succeeded"
    except InterruptedError:
        result["status"], result["error"] = "cancelled", "cancelled"
    except Exception as exc:  # noqa: BLE001
        logger.exception("lip-sync job %s failed", task_id)
        msg = f"{type(exc).__name__}: {exc}"
        if "Face not detected" in msg:
            msg = "no face detected in the clip (a clearly visible frontal or profile face is required)"
        result["error"] = msg
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
    result["timing"]["e2e_seconds"] = round(time.perf_counter() - start, 3)
    result["artifacts_prefix"] = storage.artifacts_prefix()
    reporter.finish(result["status"], result["error"] or "done")
    return result
