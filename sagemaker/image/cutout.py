"""Background removal on the image endpoint (BiRefNet, MIT) → transparent PNG.

  request = {"task": "cutout", "input": {"uri": "s3://…/image.png"}, "mode": "general" | "portrait"}

Model choice (benchmarks — see docs/models.md): BiRefNet is the best permissively licensed model on DIS-VD /
DIS-TE / HRSOD; RMBG-2.0 (same architecture) is CC BY-NC and excluded.
  * general  → ZhengPeng7/BiRefNet_dynamic   (trained on mixed resolutions: most stable for arbitrary input sizes)
  * portrait → ZhengPeng7/BiRefNet_HR-matting (soft alpha for hair; 2048² input)
The repos ship their model code (birefnet.py). We download it at a pinned commit and build the module directly instead
of AutoModel(trust_remote_code=True), so transformers' remote-code loader is not involved and weights load via safetensors.
"""

from __future__ import annotations

import importlib.util
import io
import logging
import os
import sys
import threading
import time

import studio_runtime as rt

logger = logging.getLogger("cutout")
MODELS = {
    "general": {
        "repo": "ZhengPeng7/BiRefNet_dynamic",
        "rev": "280306042f57b7a33854319da62fd86aaa89ec4c",
        "size": None,
        "max": 2048,
    },
    "portrait": {
        "repo": "ZhengPeng7/BiRefNet_HR-matting",
        "rev": "5d6b6f8adcb5b417c871b1d84ceaae9871355b7f",
        "size": 2048,
        "max": 2048,
    },
}
STAGE_RANGES = {"loading": (0.0, 0.4), "matting": (0.4, 0.9), "uploading": (0.9, 1.0)}
_LOCK = threading.Lock()
_LOADED: dict = {}


def validate(req: dict) -> dict:
    uri = str((req.get("input") or {}).get("uri") or "").strip()
    if not uri:
        raise ValueError("input.uri is required")
    mode = req.get("mode") or "general"
    if mode not in MODELS:
        raise ValueError("mode must be general or portrait")
    return {"uri": uri, "mode": mode}


def infer_size(w: int, h: int, mode: str) -> tuple[int, int]:
    """Network input size: fixed 2048² for HR-matting; for the dynamic model keep the aspect, long edge ≤ 2048,
    sides multiples of 32 (≥ 256)."""
    spec = MODELS[mode]
    if spec["size"]:
        return spec["size"], spec["size"]
    f = min(1.0, spec["max"] / max(w, h))
    r32 = lambda x: max(256, int(round(x * f / 32)) * 32)  # noqa: E731
    return r32(w), r32(h)


def _exec(name: str, path: str):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def _load(mode: str):
    if mode in _LOADED:
        return _LOADED[mode]
    import huggingface_hub as hf  # noqa: PLC0415
    import torch  # noqa: PLC0415
    from safetensors.torch import load_file  # noqa: PLC0415

    spec = MODELS[mode]
    cache = os.environ.get("HF_HOME")
    d = hf.snapshot_download(
        spec["repo"],
        revision=spec["rev"],
        cache_dir=f"{cache}/hub" if cache else None,
        allow_patterns=["*.py", "config.json", "model.safetensors"],
    )
    # birefnet.py does `from .BiRefNet_config import BiRefNetConfig`: load both files as a small package
    pkg = f"birefnet_{mode}"
    pkg_spec = importlib.util.spec_from_loader(pkg, loader=None, is_package=True)
    pkg_mod = importlib.util.module_from_spec(pkg_spec)
    pkg_mod.__path__ = [d]
    sys.modules[pkg] = pkg_mod
    cfg_mod = _exec(f"{pkg}.BiRefNet_config", os.path.join(d, "BiRefNet_config.py"))
    mod = _exec(f"{pkg}.birefnet", os.path.join(d, "birefnet.py"))
    net = mod.BiRefNet(bb_pretrained=False, config=cfg_mod.BiRefNetConfig(bb_pretrained=False))
    missing, unexpected = net.load_state_dict(load_file(os.path.join(d, "model.safetensors")), strict=False)
    if len(missing) > 10:
        raise RuntimeError(f"BiRefNet weights do not match the model code ({len(missing)} missing keys)")
    device = "cuda" if torch.cuda.is_available() else "cpu"
    net = net.to(device).eval()
    if device == "cuda":
        net = net.half()
    _LOADED[mode] = (net, device)
    return _LOADED[mode]


def matte(img, mode: str):
    """PIL image → PIL L-mode alpha mask at the original size."""
    import numpy as np  # noqa: PLC0415
    import torch  # noqa: PLC0415
    from PIL import Image  # noqa: PLC0415

    net, device = _load(mode)
    rgb = img.convert("RGB")
    W, H = infer_size(rgb.width, rgb.height, mode)
    x = np.asarray(rgb.resize((W, H), Image.BICUBIC), dtype=np.float32) / 255.0
    x = (x - np.array([0.485, 0.456, 0.406], dtype=np.float32)) / np.array([0.229, 0.224, 0.225], dtype=np.float32)
    t = torch.from_numpy(x.transpose(2, 0, 1)).unsqueeze(0).to(device)
    t = t.half() if device == "cuda" else t
    with torch.inference_mode():
        pred = net(t)[-1].sigmoid().float().cpu()[0, 0].numpy()
    mask = Image.fromarray((pred * 255).clip(0, 255).astype("uint8"), "L").resize(rgb.size, Image.BICUBIC)
    return mask


def run_cutout(payload: dict, storage, reporter=None) -> dict:
    task_id = str(payload.get("task_id") or "unknown")
    reporter = reporter or rt.ProgressReporter(task_id, storage, stage_ranges=STAGE_RANGES, model="image")
    result = {
        "task_id": task_id,
        "model": "image",
        "mode": "cutout",
        "status": "failed",
        "images": [],
        "video": None,
        "artifacts_prefix": None,
        "timing": {},
        "error": None,
    }
    start = time.perf_counter()
    import tempfile  # noqa: PLC0415

    workdir = tempfile.mkdtemp(prefix="cutout-")
    try:
        r = validate(payload.get("request") or {})
        from PIL import Image  # noqa: PLC0415

        Image.MAX_IMAGE_PIXELS = None
        reporter.set_stage("loading", label=f"Loading {MODELS[r['mode']]['repo'].split('/')[-1]}")
        src = rt.fetch_uri(r["uri"], workdir, storage.s3_client(), "source")
        img = Image.open(src)
        with _LOCK:
            _load(r["mode"])
            result["timing"]["load_seconds"] = round(time.perf_counter() - start, 3)
            reporter.set_stage("matting", label="Removing background")
            mask = matte(img, r["mode"])
        out = img.convert("RGBA")
        out.putalpha(mask)
        reporter.set_stage("uploading", label="Uploading")
        buf = io.BytesIO()
        out.save(buf, format="PNG", compress_level=6)
        uri = storage.write_bytes("image_0.png", buf.getvalue(), "image/png")
        result["images"].append({**storage.ref(uri), "format": "png", "width": out.width, "height": out.height})
        result["cutout"] = {"mode": r["mode"], "model": MODELS[r["mode"]]["repo"]}
        result["status"] = "succeeded"
    except InterruptedError:
        result["status"], result["error"] = "cancelled", "cancelled"
    except Exception as exc:  # noqa: BLE001
        logger.exception("cutout job %s failed", task_id)
        result["error"] = f"{type(exc).__name__}: {exc}"
    finally:
        import shutil  # noqa: PLC0415

        shutil.rmtree(workdir, ignore_errors=True)
    result["timing"]["e2e_seconds"] = round(time.perf_counter() - start, 3)
    result["artifacts_prefix"] = storage.artifacts_prefix()
    reporter.finish(result["status"], result["error"] or "done")
    return result
