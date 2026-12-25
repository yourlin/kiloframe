"""Text-to-image / image-editing job runner on Hugging Face diffusers.

Presets (any diffusers model id also works):
  Tongyi-MAI/Z-Image-Turbo            ZImagePipeline, 9 steps, guidance 0.0, 1024px   (Apache-2.0)
  black-forest-labs/FLUX.2-klein-4B   DiffusionPipeline, few-step distilled           (Apache-2.0)

Used by image/code/inference.py (SageMaker, S3Storage) and image/local_worker.py (LocalStorage).
Heavy deps (torch, diffusers, PIL) are imported lazily so the module is unit-testable without a GPU.
"""

from __future__ import annotations

import io
import json
import logging
import os
import re
import shutil
import sys
import tempfile
import threading
import time
from pathlib import Path

for _p in (Path(__file__).resolve().parent, Path(__file__).resolve().parent.parent / "common"):
    if str(_p) not in sys.path:
        sys.path.insert(0, str(_p))
import studio_runtime as rt  # noqa: E402

logger = logging.getLogger("image_runner")

STAGE_RANGES = {
    "loading": (0.0, 0.15),
    "denoising": (0.15, 0.95),
    "uploading": (0.95, 1.0),
    "done": (1.0, 1.0),
}
# Built-in presets for the bundled models. Other models (from the user's model config) send their own
# pipeline hint in the request: {"pipeline": "<diffusers class>", "modular": bool}.
PRESETS = {
    # revision = same Hugging Face commit as infra/stage_weights.py, used when the model is fetched from the Hub
    "Tongyi-MAI/Z-Image-Turbo": {
        "pipeline": "ZImagePipeline",
        "steps": 9,
        "guidance_scale": 0.0,
        "max_side": 2048,
        "revision": "f332072aa78be7aecdf3ee76d5c247082da564a6",
    },
    "black-forest-labs/FLUX.2-klein-4B": {
        "pipeline": "DiffusionPipeline",
        "steps": 4,
        "guidance_scale": None,
        "max_side": 2048,
        "revision": "e7b7dc27f91deacad38e78976d1f2b499d76a294",
    },
}
DEFAULT_MODEL = os.environ.get("IMAGE_DEFAULT_MODEL", "Tongyi-MAI/Z-Image-Turbo")
PIPELINE_RE = re.compile(r"^[A-Z][A-Za-z0-9]*Pipeline$")
REVISION_RE = re.compile(r"^[0-9a-f]{40}$")
# Pipeline class of the preloaded default model when it has no built-in preset (set by deploy_image.py --pipeline).
DEFAULT_PIPELINE = os.environ.get("IMAGE_DEFAULT_PIPELINE") or None


def accepts(pipe, name):
    """Whether the pipeline's __call__ takes `name` (or **kwargs); True when its signature cannot be read."""
    import inspect

    try:
        params = inspect.signature(pipe.__call__).parameters
    except (TypeError, ValueError):
        return True
    return name in params or any(p.kind is inspect.Parameter.VAR_KEYWORD for p in params.values())


def preset_for(model_id, hint=None):
    """Built-in preset, else the request's pipeline hint (a diffusers *Pipeline class name), else DiffusionPipeline."""
    if model_id in PRESETS:
        return PRESETS[model_id]
    preset = {"pipeline": "DiffusionPipeline", "steps": 30, "guidance_scale": None, "max_side": 2048}
    if isinstance(hint, dict):
        name = str(hint.get("pipeline") or "")
        if name and not PIPELINE_RE.match(name):
            raise ValueError("pipeline must be a diffusers pipeline class name (…Pipeline)")
        if name:
            preset["pipeline"] = name
        rev = str(hint.get("revision") or "")
        if rev and not REVISION_RE.match(rev):
            raise ValueError("revision must be a 40-character commit hash")
        if rev:
            preset["revision"] = rev
        preset["modular"] = bool(hint.get("modular")) or name == "ModularPipeline"
        if hint.get("steps"):
            preset["steps"] = int(hint["steps"])
        if hint.get("max_side"):
            preset["max_side"] = max(256, min(4096, int(hint["max_side"])))
    return preset


def default_preset():
    return preset_for(DEFAULT_MODEL, {"pipeline": DEFAULT_PIPELINE} if DEFAULT_PIPELINE else None)


# Endpoint-level weight quantization: bf16 (none) | fp8 | int8 | nf4. Lower modes cut VRAM so the same
# model fits a smaller (cheaper) GPU. Implemented with diffusers' PipelineQuantizationConfig.
QUANT_MODES = ("bf16", "fp8", "int8", "nf4")
DEFAULT_QUANT = (os.environ.get("IMAGE_QUANT") or "bf16").lower()
QUANT_COMPONENTS = ("transformer", "text_encoder")

_PIPES: dict = {}
_PIPE_LOCK = threading.Lock()


class Cancelled(Exception):
    pass


def validate(payload):
    if not isinstance(payload, dict) or not payload.get("task_id"):
        raise ValueError("task_id is required")
    req = dict(payload.get("request") or {})
    if not isinstance(req.get("prompt"), str) or not req["prompt"].strip():
        raise ValueError("request.prompt is required")
    model_id = req.get("model_id") or DEFAULT_MODEL
    hint = req.get("pipeline") or (
        {"pipeline": DEFAULT_PIPELINE} if model_id == DEFAULT_MODEL and DEFAULT_PIPELINE else None
    )
    preset = preset_for(model_id, hint)
    width = int(req.get("width") or 1024)
    height = int(req.get("height") or 1024)
    for v in (width, height):
        if not 256 <= v <= preset["max_side"] or v % 16:
            raise ValueError(f"width/height must be multiples of 16 within 256..{preset['max_side']}")
    steps = int(req.get("steps") or preset["steps"])
    if not 1 <= steps <= 150:
        raise ValueError("steps must be within 1..150")
    n = int(req.get("num_images") or 1)
    if not 1 <= n <= 4:
        raise ValueError("num_images must be within 1..4")
    gs = req.get("guidance_scale", None)
    if gs is None:
        gs = preset["guidance_scale"]
    seed = req.get("seed")
    seed = int(seed) if seed is not None else int.from_bytes(os.urandom(4), "big")
    quant = normalize_quant(req.get("quant") or DEFAULT_QUANT)
    return {
        "model_id": model_id,
        "preset": preset,
        "quant": quant,
        "prompt": req["prompt"],
        "negative_prompt": req.get("negative_prompt"),
        "width": width,
        "height": height,
        "steps": steps,
        "guidance_scale": gs,
        "seed": seed,
        "num_images": n,
        "image": req.get("image"),
    }


def normalize_quant(quant):
    q = (quant or "bf16").lower()
    if q in ("none", "bfloat16"):
        q = "bf16"
    if q not in QUANT_MODES:
        raise ValueError(f"quant must be one of {', '.join(QUANT_MODES)}")
    return q


def check_fp8_capability(torch):
    """FP8 weight-only kernels need compute capability >= 8.9 (Ada L4/L40S, Hopper H100)."""
    if not torch.cuda.is_available():
        raise RuntimeError("fp8 quantization requires a CUDA GPU with compute capability >= 8.9 (L4/L40S/H100)")
    major, minor = torch.cuda.get_device_capability()
    if (major, minor) < (8, 9):
        raise RuntimeError(
            f"fp8 quantization requires compute capability >= 8.9 (L4/L40S/H100); this GPU is "
            f"{major}.{minor} (e.g. A10G/A100). Use quant=int8 or nf4, or a g6/g6e/p5 instance."
        )


# Which library each component comes from: transformer is a diffusers model, text_encoder a transformers model
COMPONENT_LIBRARY = {"transformer": "diffusers", "text_encoder": "transformers"}


def _ao_config(quant, torch, ao):
    """torchao >= 0.15 only accepts AOBaseConfig objects (no longer strings such as 'int8wo')."""
    if quant == "fp8":
        return ao.Float8WeightOnlyConfig(weight_dtype=torch.float8_e4m3fn)
    return ao.Int8WeightOnlyConfig()


def build_quant_config(quant, torch, diffusers, available_components, transformers=None, ao=None):
    """Return a PipelineQuantizationConfig for the mode, or None for bf16.

    The quantization config signatures of diffusers and transformers 5.x have diverged, so quant_mapping must give
    each component a config object from its own library (PipelineQuantizationConfig(quant_backend=..., quant_kwargs=...) raises).
    """
    if quant == "bf16":
        return None
    from diffusers.quantizers import PipelineQuantizationConfig

    components = [c for c in QUANT_COMPONENTS if c in set(available_components)]
    if not components:
        raise ValueError("pipeline has no quantizable components (transformer / text_encoder)")
    if quant == "fp8":
        check_fp8_capability(torch)
    if transformers is None and "text_encoder" in components:
        import transformers  # noqa: PLC0415
    libs = {"diffusers": diffusers, "transformers": transformers}
    mapping = {}
    for comp in components:
        lib = libs[COMPONENT_LIBRARY[comp]]
        if quant in ("fp8", "int8"):
            if ao is None:
                import torchao.quantization as ao  # noqa: PLC0415
            mapping[comp] = lib.TorchAoConfig(_ao_config(quant, torch, ao))
        else:  # nf4
            mapping[comp] = lib.BitsAndBytesConfig(
                load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_compute_dtype=torch.bfloat16
            )
    return PipelineQuantizationConfig(quant_mapping=mapping)


def model_source(model_id):
    """Local staged weights (ModelDataSource → IMAGE_LOCAL_MODEL_DIR) for IMAGE_LOCAL_MODEL_ID, else the HF repo id."""
    local_id = os.environ.get("IMAGE_LOCAL_MODEL_ID")
    local_dir = os.environ.get("IMAGE_LOCAL_MODEL_DIR", "/opt/ml/model")
    if local_id and model_id == local_id and Path(local_dir, "model_index.json").is_file():
        return local_dir
    return model_id


def pipeline_components(diffusers, model_id, hub_kwargs):
    """Component names from model_index.json (keys that are not private config entries)."""
    try:
        cfg = diffusers.DiffusionPipeline.load_config(model_id, **hub_kwargs)
    except Exception as exc:  # fall back to the common names; quantization then targets what exists
        logger.warning("could not read model_index.json for %s: %s", model_id, exc)
        return list(QUANT_COMPONENTS)
    return [k for k in cfg if not k.startswith("_")]


def load_pipeline(model_id, preset, quant=None):
    """Keep at most one pipeline resident (models are 10-40GB). Cache key = (model_id, quant)."""
    quant = normalize_quant(quant or DEFAULT_QUANT)
    key = (model_id, quant)
    with _PIPE_LOCK:
        if key in _PIPES:
            return _PIPES[key]
        import diffusers
        import torch

        for k in list(_PIPES):
            del _PIPES[k]
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        hub = {
            k: v for k, v in {"cache_dir": os.environ.get("HF_HOME"), "token": os.environ.get("HF_TOKEN")}.items() if v
        }
        source = model_source(model_id)
        if source != model_id:
            logger.info("using staged weights for %s from %s", model_id, source)
        elif preset.get("revision"):
            hub["revision"] = preset["revision"]  # Hub download pinned to a commit
        else:
            logger.warning("%s is downloaded from the Hub without a pinned revision", model_id)
        if preset.get("modular"):
            pipe = _load_modular(diffusers, torch, source, hub, quant)
            _PIPES[key] = pipe
            return pipe
        cls = getattr(diffusers, preset["pipeline"], None) or diffusers.DiffusionPipeline
        kwargs = {"torch_dtype": torch.bfloat16, **hub}
        qcfg = (
            build_quant_config(quant, torch, diffusers, pipeline_components(diffusers, source, hub))
            if quant != "bf16"
            else None
        )
        if qcfg is not None:
            kwargs["quantization_config"] = qcfg
        logger.info("loading %s (quant=%s)", model_id, quant)
        pipe = cls.from_pretrained(source, **kwargs)
        if os.environ.get("IMAGE_CPU_OFFLOAD") == "1":
            pipe.enable_model_cpu_offload()
        else:
            pipe.to("cuda" if torch.cuda.is_available() else "cpu")
        _PIPES[key] = pipe
        return pipe


def release_gpu(min_free_gb: float | None = None) -> bool:
    """Drop the resident pipeline when less than min_free_gb (SEEDVR2_MIN_FREE_GB, default 20) of VRAM is free, so a
    GPU-heavy subprocess (SeedVR2) fits; the next generate job reloads it from the local cache. Returns True if dropped."""
    import torch

    if not torch.cuda.is_available() or not _PIPES:
        return False
    need = float(min_free_gb if min_free_gb is not None else os.environ.get("SEEDVR2_MIN_FREE_GB", "20")) * (1 << 30)
    free, _total = torch.cuda.mem_get_info()
    if free >= need:
        return False
    with _PIPE_LOCK:
        logger.info("releasing resident pipeline(s) %s for SeedVR2 (%.1f GB free)", list(_PIPES), free / (1 << 30))
        _PIPES.clear()
        import gc

        gc.collect()
        torch.cuda.empty_cache()
    return True


def _torchao_quantize(module, quant):
    """FP8 / INT8 weight-only quantization for ModularPipeline components (PipelineQuantizationConfig doesn't apply there)."""
    from torchao.quantization import quantize_

    try:  # torchao >= 0.10 config API
        from torchao.quantization import Float8WeightOnlyConfig, Int8WeightOnlyConfig

        cfg = Float8WeightOnlyConfig() if quant == "fp8" else Int8WeightOnlyConfig()
    except ImportError:  # older function API
        from torchao.quantization import float8_weight_only, int8_weight_only

        cfg = float8_weight_only() if quant == "fp8" else int8_weight_only()
    quantize_(module, cfg)


def _load_modular(diffusers, torch, model_id, hub, quant):
    if quant == "nf4":
        raise ValueError(f"{model_id} does not support nf4 here; use bf16, fp8 or int8")
    if quant == "fp8":
        check_fp8_capability(torch)
    logger.info("loading %s via ModularPipeline (quant=%s)", model_id, quant)
    pipe = diffusers.ModularPipeline.from_pretrained(model_id, **hub)
    pipe.load_components(dtype=torch.bfloat16)
    if quant in ("fp8", "int8"):
        comps = getattr(pipe, "components", {}) or {}
        for name in ("transformer", "text_encoder"):
            mod = getattr(pipe, name, None) or (comps.get(name) if isinstance(comps, dict) else None)
            if mod is not None:
                _torchao_quantize(mod, quant)
    pipe.to("cuda" if torch.cuda.is_available() else "cpu")
    return pipe


def _run_modular(pipe, r, call, reporter):
    """ModularPipeline has no per-step callback: generate one image per call and estimate progress by elapsed time."""
    import threading

    images, done = [], threading.Event()
    est = max(4.0, r["steps"] * float(os.environ.get("IMAGE_SECONDS_PER_STEP", "0.8"))) * r["num_images"]
    t0 = time.perf_counter()

    def tick():
        while not done.wait(1.0):
            reporter.set_fraction(min(0.95, (time.perf_counter() - t0) / est))

    threading.Thread(target=tick, daemon=True).start()
    try:
        for i in range(r["num_images"]):
            if reporter.cancelled():
                raise Cancelled()
            kw = {
                "prompt": call["prompt"],
                "generator": _generator(r["seed"] + i),
                "output": "images",
                "num_inference_steps": r["steps"],
            }
            if "image" in call:
                kw["image"] = call["image"]
            else:
                kw["height"], kw["width"] = r["height"], r["width"]
            try:
                out = pipe(**kw)
            except TypeError:  # older diffusers modular inputs may not accept steps/size: fall back to defaults
                out = pipe(**{k: v for k, v in kw.items() if k in ("prompt", "generator", "output", "image")})
            images.append(out[0] if isinstance(out, (list, tuple)) else out)
    finally:
        done.set()
    return images


def _generator(seed):
    import torch

    device = "cuda" if torch.cuda.is_available() else "cpu"
    return torch.Generator(device).manual_seed(seed)


def run_job(payload: dict, storage: rt.Storage, reporter: rt.ProgressReporter | None = None, loader=None) -> dict:
    """Run one image job. Never raises; returns the RESULT document."""
    task = (payload.get("request") or {}).get("task")
    if task == "upscale":  # upscaling uses the separate Real-ESRGAN / SeedVR2 path
        import upscale

        if upscale.is_seedvr2((payload.get("request") or {}).get("model")):
            release_gpu()  # SeedVR2 runs in a subprocess that needs most of the GPU
        return upscale.run_upscale(payload, storage, reporter)
    if task == "cutout":  # cutout: BiRefNet (MIT) -> transparent PNG
        import cutout

        return cutout.run_cutout(payload, storage, reporter)
    task_id = str(payload.get("task_id") or "unknown")
    reporter = reporter or rt.ProgressReporter(task_id, storage, stage_ranges=STAGE_RANGES, model="image")
    result = {
        "task_id": task_id,
        "model": "image",
        "mode": "generate",
        "status": "failed",
        "images": [],
        "artifacts_prefix": None,
        "timing": {},
        "error": None,
    }
    start = time.perf_counter()
    workdir = tempfile.mkdtemp(prefix="image-")
    try:
        r = validate(payload)
        result["model_id"] = r["model_id"]
        result["quant"] = r["quant"]
        reporter.set_stage("loading", label=f"Loading {r['model_id']} ({r['quant']})")
        pipe = loader(r["model_id"], r["preset"]) if loader else load_pipeline(r["model_id"], r["preset"], r["quant"])
        if reporter.cancelled():
            raise Cancelled()
        result["timing"]["load_seconds"] = round(time.perf_counter() - start, 3)

        call = {
            "prompt": r["prompt"],
            "width": r["width"],
            "height": r["height"],
            "num_inference_steps": r["steps"],
            "num_images_per_prompt": r["num_images"],
            "generator": _generator(r["seed"]),
        }
        if r["negative_prompt"]:
            if accepts(pipe, "negative_prompt"):
                call["negative_prompt"] = r["negative_prompt"]
            else:  # e.g. Flux2KleinPipeline: passing it fails the whole call
                print(f"[image] {type(pipe).__name__} takes no negative_prompt; ignored", flush=True)
        if r["guidance_scale"] is not None:
            call["guidance_scale"] = float(r["guidance_scale"])
        if r["image"]:
            from PIL import Image

            result["mode"] = "edit"
            src = rt.fetch_uri(r["image"], workdir, storage.s3_client(), "source")
            call["image"] = Image.open(src).convert("RGB")
            call.pop("width"), call.pop("height")  # editing follows the source size

        total = r["steps"]
        reporter.set_stage("denoising", label=f"Denoising ({r['quant']})", total=total, unit="steps")

        def on_step(p, step, timestep, kwargs):
            reporter.set_count(step + 1, total)
            if reporter.cancelled():
                p._interrupt = True  # diffusers checks this flag between steps
            return kwargs

        gen_start = time.perf_counter()
        if r["preset"].get("modular"):
            out = type("Out", (), {"images": _run_modular(pipe, r, call, reporter)})()
        else:
            out = pipe(**call, callback_on_step_end=on_step)
        if reporter.cancelled():
            raise Cancelled()
        result["timing"]["generate_seconds"] = round(time.perf_counter() - gen_start, 3)

        reporter.set_stage("uploading", label="Uploading images")
        for i, img in enumerate(out.images):
            buf = io.BytesIO()
            img.save(buf, format="PNG")
            uri = storage.write_bytes(f"image_{i}.png", buf.getvalue(), "image/png")
            result["images"].append({**storage.ref(uri), "format": "png", "width": img.width, "height": img.height})
        storage.write_bytes(
            "request.json",
            json.dumps({k: v for k, v in r.items() if k != "preset"}, ensure_ascii=False, indent=2).encode(),
            "application/json",
        )
        result["seed"] = r["seed"]
        result["status"] = "succeeded"
    except Cancelled:
        result["status"] = "cancelled"
        result["error"] = "cancelled"
    except Exception as exc:
        logger.exception("image job %s failed", task_id)
        result["error"] = f"{type(exc).__name__}: {exc}"
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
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
