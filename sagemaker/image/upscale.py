"""Super-resolution on the image endpoint (spandrel: Real-ESRGAN family + SwinIR; SeedVR2 via seedvr2.py).

  request = {"task": "upscale", "input": {"uri": "s3://…", "kind": "image" | "video"},
             "model": "<id from MODELS>", "scale": 2 | 4  — or —  "target": <long edge in px, e.g. 3840 / 7680>}

* image: up to MAX_IMAGE_EDGE (8192, i.e. 8K) on the long edge; video: up to MAX_VIDEO_LONG_EDGE (3840, i.e. 4K UHD).
* All models are native ×4. Smaller factors run ×4 then a Lanczos/bicubic downscale (sharper than native ×2);
  factors above ×4 (e.g. 1312 → 7680) first enlarge the input to target/4 with Lanczos, then run ×4 once.
* Images are tiled (per-model tile size) so 8K outputs fit next to the resident diffusion pipeline; video frames
  stream through ffmpeg pipes and the original audio track is copied unchanged.
* SeedVR2 (one-step diffusion restoration, engine "seedvr2") runs as a subprocess on the whole image / clip instead:
  much sharper on soft or compressed sources, an order of magnitude slower, with its own size caps ("max_edge").
Real-ESRGAN / SwinIR weights are baked into the image at /opt/models (byoc/Dockerfile, sha256-checked; UPSCALE_MODEL_DIR
overrides); SeedVR2 weights are downloaded at pinned revisions at runtime (seedvr2.py).
"""

from __future__ import annotations

import json
import logging
import math
import os
import shutil
import subprocess
import tempfile
import threading
import time

import studio_runtime as rt

logger = logging.getLogger("upscale")
MODEL_DIR = os.environ.get("UPSCALE_MODEL_DIR", "/opt/models")

# id → weights file, which inputs it suits, tile size (input px; SwinIR runs fp32 so it gets smaller tiles)
MODELS = {
    "realesrgan-x4plus": {"file": "RealESRGAN_x4plus.pth", "kinds": ("image", "video"), "tile": 512},
    "swinir-l-x4": {"file": "003_realSR_BSRGAN_DFOWMFC_s64w8_SwinIR-L_x4_GAN.pth", "kinds": ("image",), "tile": 256},
    "realesrgan-anime6b": {"file": "RealESRGAN_x4plus_anime_6B.pth", "kinds": ("image",), "tile": 512},
    "realesr-general-x4v3": {"file": "realesr-general-x4v3.pth", "kinds": ("image", "video"), "tile": 768},
    "realesr-general-wdn-x4v3": {"file": "realesr-general-wdn-x4v3.pth", "kinds": ("video",), "tile": 768},
    "realesr-animevideov3": {"file": "realesr-animevideov3.pth", "kinds": ("video",), "tile": 768},
    # SeedVR2: DiT weights file + per-kind long-edge caps (diffusion over the full frame; 4K video would take hours)
    "seedvr2-3b": {
        "engine": "seedvr2",
        "dit": "seedvr2_ema_3b_fp16.safetensors",
        "kinds": ("image", "video"),
        "max_edge": {"image": 4096, "video": 2560},
    },
    "seedvr2-7b": {
        "engine": "seedvr2",
        "dit": "seedvr2_ema_7b_fp8_e4m3fn_mixed_block35_fp16.safetensors",
        "kinds": ("image", "video"),
        "max_edge": {"image": 4096, "video": 1920},
    },
}
DEFAULT_MODEL = {"image": "realesrgan-x4plus", "video": "realesr-general-x4v3"}
MAX_IMAGE_EDGE = int(os.environ.get("UPSCALE_MAX_IMAGE_EDGE", "8192"))
MAX_VIDEO_LONG_EDGE = int(os.environ.get("UPSCALE_MAX_VIDEO_LONG_EDGE", "3840"))
TILE_PAD = 32
STAGE_RANGES = {"loading": (0.0, 0.08), "upscaling": (0.08, 0.92), "encoding": (0.92, 0.97), "uploading": (0.97, 1.0)}

_MODELS: dict = {}
_LOCK = threading.Lock()


def is_seedvr2(model_id: str | None) -> bool:
    return (MODELS.get(model_id or "") or {}).get("engine") == "seedvr2"


def max_edge(kind: str, model_id: str | None = None) -> int:
    """Long-edge cap for a kind, tightened by the model's own cap (SeedVR2)."""
    cap = MAX_IMAGE_EDGE if kind == "image" else MAX_VIDEO_LONG_EDGE
    own = ((MODELS.get(model_id or "") or {}).get("max_edge") or {}).get(kind)
    return min(cap, own) if own else cap


def validate(req: dict) -> dict:
    inp = req.get("input") or {}
    kind = inp.get("kind")
    if kind not in ("image", "video"):
        raise ValueError("input.kind must be image or video")
    if not str(inp.get("uri") or "").strip():
        raise ValueError("input.uri is required")
    model = req.get("model") or DEFAULT_MODEL[kind]
    if model not in MODELS:
        raise ValueError(f"unknown upscale model {model}; choose one of {', '.join(MODELS)}")
    if kind not in MODELS[model]["kinds"]:
        raise ValueError(f"model {model} does not support {kind}")
    target = req.get("target")
    if target is not None:
        target = int(target)
        cap = max_edge(kind, model)
        if not 256 <= target <= cap:
            raise ValueError(f"target must be within 256..{cap}" + (f" for {model}" if cap != max_edge(kind) else ""))
        return {"kind": kind, "uri": inp["uri"], "model": model, "scale": None, "target": target}
    scale = int(req.get("scale") or 2)
    if scale not in (2, 4):
        raise ValueError("scale must be 2 or 4")
    return {"kind": kind, "uri": inp["uri"], "model": model, "scale": scale, "target": None}


def target_size(
    w: int, h: int, scale: int | None, kind: str, target: int | None = None, model: str | None = None
) -> tuple[int, int]:
    """Output size: ×scale or a target long edge, capped per kind (8192 image / 3840 video) and per model, aspect kept,
    even numbers for video encoders."""
    cap = max_edge(kind, model)
    long_edge = min(target, cap) if target else min(max(w, h) * (scale or 2), cap)
    f = long_edge / max(w, h)
    tw, th = max(2, round(w * f)), max(2, round(h * f))
    if kind == "video":
        tw, th = tw - tw % 2, th - th % 2
    return tw, th


def plan_passes(w: int, h: int, size: tuple[int, int], native: int = 4) -> tuple[int, int] | None:
    """If the requested factor exceeds the model's native ×4, return the size to pre-enlarge the input to
    (so one ×4 pass lands exactly on the target); otherwise None."""
    factor = max(size[0] / w, size[1] / h)
    if factor <= native + 1e-6:
        return None
    return math.ceil(size[0] / native), math.ceil(size[1] / native)


def load_model(model_id: str):
    with _LOCK:
        if model_id in _MODELS:
            return _MODELS[model_id]
        import spandrel
        import torch

        desc = spandrel.ModelLoader().load_from_file(os.path.join(MODEL_DIR, MODELS[model_id]["file"]))
        dev = "cuda" if torch.cuda.is_available() else "cpu"
        desc = desc.to(dev).eval()
        if dev == "cuda" and desc.supports_half:
            desc = desc.half()
        _MODELS[model_id] = desc
        return desc


def _run_tiled(desc, x, tile=512, pad=TILE_PAD):
    """x: (1,3,H,W) float in [0,1] on the model device. Tiles keep VRAM bounded for large inputs."""
    import torch

    s = desc.scale
    _, c, h, w = x.shape
    if h * w <= tile * tile:
        return desc(x)
    out = torch.zeros((1, c, h * s, w * s), dtype=x.dtype, device=x.device)
    for y0 in range(0, h, tile):
        for x0 in range(0, w, tile):
            y1, x1 = min(y0 + tile, h), min(x0 + tile, w)
            py0, px0, py1, px1 = max(0, y0 - pad), max(0, x0 - pad), min(h, y1 + pad), min(w, x1 + pad)
            o = desc(x[:, :, py0:py1, px0:px1])
            oy, ox = (y0 - py0) * s, (x0 - px0) * s
            out[:, :, y0 * s : y1 * s, x0 * s : x1 * s] = o[:, :, oy : oy + (y1 - y0) * s, ox : ox + (x1 - x0) * s]
    return out


def _to_uint8_hwc(y):
    """(1,3,H,W) [0,1] on GPU → HxWx3 uint8 numpy, converting on the device (an 8K float copy on the host is ~800MB)."""
    return (
        y[0]
        .mul(255.0)
        .add_(0.5)
        .clamp_(0, 255)
        .to(dtype=__import__("torch").uint8)
        .permute(1, 2, 0)
        .contiguous()
        .cpu()
        .numpy()
    )


def upscale_pil(img, desc, size, tile=512):
    import numpy as np
    import torch
    from PIL import Image

    img = img.convert("RGB")
    pre = plan_passes(img.width, img.height, size, desc.scale)
    if pre:
        img = img.resize(pre, Image.LANCZOS)
    dtype = next(desc.model.parameters()).dtype
    dev = next(desc.model.parameters()).device
    arr = torch.from_numpy(np.asarray(img, dtype=np.uint8).copy()).permute(2, 0, 1)[None]
    with torch.inference_mode():
        y = _run_tiled(desc, arr.to(dev, dtype) / 255.0, tile=tile).clamp_(0, 1)
        out = Image.fromarray(_to_uint8_hwc(y))
    del y
    if out.size != size:
        out = out.resize(size, Image.LANCZOS)
    return out


def probe_video(path: str) -> dict:
    r = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=codec_type,width,height,r_frame_rate,nb_frames:format=duration",
            "-of",
            "json",
            path,
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    j = json.loads(r.stdout)
    v = next(s for s in j["streams"] if s["codec_type"] == "video")
    num, den = (v.get("r_frame_rate") or "24/1").split("/")
    fps = float(num) / float(den or 1)
    dur = float(j.get("format", {}).get("duration") or 0)
    frames = int(v.get("nb_frames") or 0) or int(round(dur * fps))
    return {
        "width": int(v["width"]),
        "height": int(v["height"]),
        "fps": fps,
        "frames": frames,
        "seconds": dur,
        "has_audio": any(s["codec_type"] == "audio" for s in j["streams"]),
    }


def upscale_video(src: str, dst: str, desc, size, info, reporter, cancelled, tile=768):
    """Decode → (optional pre-enlarge) → ×4 per frame → resize to target → encode; copies the source audio."""
    import torch

    w, h = info["width"], info["height"]
    tw, th = size
    pre = plan_passes(w, h, size, desc.scale)
    # let ffmpeg pre-scale while decoding (for > x4) so the model runs a single x4 pass
    dw, dh = pre or (w, h)
    dec_cmd = ["ffmpeg", "-v", "error", "-i", src]
    if pre:
        dec_cmd += ["-vf", f"scale={dw}:{dh}:flags=lanczos"]
    # semgrep: argument list (no shell) to a fixed program; inputs are runtime-created temp paths / option values
    dec = subprocess.Popen(dec_cmd + ["-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)  # nosemgrep
    enc_cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        f"{tw}x{th}",
        "-r",
        f"{info['fps']:.6f}",
        "-i",
        "-",
    ]
    if info["has_audio"]:
        enc_cmd += ["-i", src, "-map", "0:v:0", "-map", "1:a:0", "-c:a", "copy"]
    # 4K uses H.264 High@5.1; crf 17 is visually lossless, faststart lets browsers play while downloading
    enc_cmd += [
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "17",
        "-pix_fmt",
        "yuv420p",
        "-profile:v",
        "high",
        "-movflags",
        "+faststart",
        dst,
    ]
    # semgrep: argument list (no shell) to a fixed program; inputs are runtime-created temp paths / option values
    enc = subprocess.Popen(enc_cmd, stdin=subprocess.PIPE)  # nosemgrep
    dtype = next(desc.model.parameters()).dtype
    dev = next(desc.model.parameters()).device
    frame_bytes = dw * dh * 3
    done, total = 0, max(1, info["frames"])
    try:
        while True:
            buf = dec.stdout.read(frame_bytes)
            if len(buf) < frame_bytes:
                break
            if cancelled():
                raise InterruptedError("cancelled")
            x = torch.frombuffer(bytearray(buf), dtype=torch.uint8).view(dh, dw, 3).permute(2, 0, 1)[None]
            with torch.inference_mode():
                y = _run_tiled(desc, x.to(dev, dtype) / 255.0, tile=tile).clamp_(0, 1)
                if y.shape[-2:] != (th, tw):
                    y = torch.nn.functional.interpolate(
                        y.float(), size=(th, tw), mode="bicubic", antialias=True
                    ).clamp_(0, 1)
                enc.stdin.write(_to_uint8_hwc(y).tobytes())
            done += 1
            reporter.set_count(min(done, total), total)
    finally:
        try:
            enc.stdin.close()
        except Exception:  # noqa: BLE001
            pass
        dec.stdout.close()
        dec.wait(timeout=30)
        rc = enc.wait(timeout=1800)
    if rc != 0:
        raise RuntimeError(f"ffmpeg encode failed ({rc})")
    return done


def run_upscale(payload: dict, storage, reporter=None) -> dict:
    task_id = str(payload.get("task_id") or "unknown")
    reporter = reporter or rt.ProgressReporter(task_id, storage, stage_ranges=STAGE_RANGES, model="image")
    result = {
        "task_id": task_id,
        "model": "image",
        "mode": "upscale",
        "status": "failed",
        "images": [],
        "video": None,
        "artifacts_prefix": None,
        "timing": {},
        "error": None,
    }
    start = time.perf_counter()
    workdir = tempfile.mkdtemp(prefix="upscale-")
    try:
        r = validate(payload.get("request") or {})
        spec = MODELS[r["model"]]
        result["upscale_model"] = r["model"]
        reporter.set_stage("loading", label=f"Loading {r['model']}")
        src = rt.fetch_uri(r["uri"], workdir, storage.s3_client(), "source")
        if spec.get("engine") == "seedvr2":
            _run_seedvr2(r, spec, src, workdir, storage, reporter, result)
        else:
            _run_spandrel(r, spec, src, workdir, storage, reporter, result, start)
        result["status"] = "succeeded"
    except InterruptedError:
        result["status"], result["error"] = "cancelled", "cancelled"
    except Exception as exc:  # noqa: BLE001
        logger.exception("upscale job %s failed", task_id)
        result["error"] = f"{type(exc).__name__}: {exc}"
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
    result["timing"]["e2e_seconds"] = round(time.perf_counter() - start, 3)
    result["artifacts_prefix"] = storage.artifacts_prefix()
    reporter.finish(result["status"], result["error"] or "done")
    return result


def _run_spandrel(r: dict, spec: dict, src: str, workdir: str, storage, reporter, result: dict, start: float) -> None:
    """Real-ESRGAN / SwinIR path: tiled ×4 per image / frame (spandrel)."""
    desc = load_model(r["model"])
    result["timing"]["load_seconds"] = round(time.perf_counter() - start, 3)
    t0 = time.perf_counter()
    if r["kind"] == "image":
        from PIL import Image

        Image.MAX_IMAGE_PIXELS = (
            None  # 8K output exceeds PIL's default 89 MP guard; inputs are the project's own outputs and trusted
        )
        img = Image.open(src)
        size = target_size(img.width, img.height, r["scale"], "image", r["target"])
        reporter.set_stage("upscaling", label=f"{r['model']} → {size[0]}×{size[1]}")
        out = upscale_pil(img, desc, size, tile=spec["tile"])
        if reporter.cancelled():
            raise InterruptedError("cancelled")
        reporter.set_stage("uploading", label="Uploading")
        import io

        buf = io.BytesIO()
        out.save(buf, format="PNG", compress_level=6)
        uri = storage.write_bytes("image_0.png", buf.getvalue(), "image/png")
        result["images"].append({**storage.ref(uri), "format": "png", "width": out.width, "height": out.height})
    else:
        info = probe_video(src)
        size = target_size(info["width"], info["height"], r["scale"], "video", r["target"])
        reporter.set_stage(
            "upscaling", label=f"{r['model']} → {size[0]}×{size[1]}", total=info["frames"], unit="frames"
        )
        dst = os.path.join(workdir, "video.mp4")
        frames = upscale_video(src, dst, desc, size, info, reporter, reporter.cancelled, tile=spec["tile"])
        reporter.set_stage("uploading", label="Uploading")
        with open(dst, "rb") as f:
            uri = storage.write_bytes("video.mp4", f.read(), "video/mp4")
        result["video"] = {
            **storage.ref(uri),
            "format": "mp4",
            "width": size[0],
            "height": size[1],
            "fps": info["fps"],
            "seconds": info["seconds"],
            "frames": frames,
        }
    result["timing"]["upscale_seconds"] = round(time.perf_counter() - t0, 3)


def _run_seedvr2(r: dict, spec: dict, src: str, workdir: str, storage, reporter, result: dict) -> None:
    """SeedVR2 path: the CLI restores at (about) the target size, then an exact resize; videos get the source audio back.
    Called inside run_upscale's try block, so errors / cancellation / cleanup are handled there."""
    import seedvr2

    t0 = time.perf_counter()
    if r["kind"] == "image":
        from PIL import Image

        Image.MAX_IMAGE_PIXELS = None
        with Image.open(src) as im:
            size = target_size(im.width, im.height, r["scale"], "image", r["target"], r["model"])
            inp = os.path.join(workdir, "input.png")
            keep_alpha = "A" in im.getbands() or "transparency" in im.info
            im = im if im.mode in ("RGB", "RGBA") else im.convert("RGBA" if keep_alpha else "RGB")
            im.save(inp, format="PNG")  # any decodable format in, a plain PNG for the CLI (keeps alpha)
        reporter.set_stage("upscaling", label=f"{r['model']} → {size[0]}×{size[1]}")
        raw = os.path.join(workdir, "seedvr2.png")
        seedvr2.run(inp, raw, spec["dit"], size, "image", reporter.cancelled)
        with Image.open(raw) as out:
            out = out if out.size == size else out.resize(size, Image.LANCZOS)
            reporter.set_stage("uploading", label="Uploading")
            import io

            buf = io.BytesIO()
            out.save(buf, format="PNG", compress_level=6)
            uri = storage.write_bytes("image_0.png", buf.getvalue(), "image/png")
            result["images"].append({**storage.ref(uri), "format": "png", "width": out.width, "height": out.height})
    else:
        info = probe_video(src)
        size = target_size(info["width"], info["height"], r["scale"], "video", r["target"], r["model"])
        reporter.set_stage("upscaling", label=f"{r['model']} → {size[0]}×{size[1]} ({info['frames']} frames)")
        raw = os.path.join(workdir, "seedvr2.mp4")
        seedvr2.run(src, raw, spec["dit"], size, "video", reporter.cancelled)
        reporter.set_stage("encoding", label="Encoding")
        dst = os.path.join(workdir, "video.mp4")
        cmd = ["ffmpeg", "-v", "error", "-y", "-i", raw]
        if info["has_audio"]:
            # no -shortest: with a copied audio stream it ends the mux early and drops the frames still in x264's
            # lookahead (40 of 107 frames survived with the image's ffmpeg 4.4); both tracks have the source's length anyway
            cmd += ["-i", src, "-map", "0:v:0", "-map", "1:a:0", "-c:a", "copy"]
        cmd += [
            "-vf",
            f"scale={size[0]}:{size[1]}:flags=lanczos",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "17",
            "-pix_fmt",
            "yuv420p",
            "-profile:v",
            "high",
            "-movflags",
            "+faststart",
            dst,
        ]
        # semgrep: argument list (no shell) to a fixed program; inputs are runtime-created temp paths / option values
        subprocess.run(cmd, check=True, timeout=1800)  # nosemgrep
        out = probe_video(dst)
        reporter.set_stage("uploading", label="Uploading")
        with open(dst, "rb") as f:
            uri = storage.write_bytes("video.mp4", f.read(), "video/mp4")
        result["video"] = {
            **storage.ref(uri),
            "format": "mp4",
            "width": size[0],
            "height": size[1],
            "fps": info["fps"],
            "seconds": out["seconds"] or info["seconds"],
            "frames": out["frames"],
        }
    result["timing"]["upscale_seconds"] = round(time.perf_counter() - t0, 3)
