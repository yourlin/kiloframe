"""Music engines of the public music image. One engine = one model family behind the same job contract (runner.py).

  ace-step   ACE-Step 1.5 (github.com/ace-step/ACE-Step-1.5 @ ACESTEP_REF, MIT; weights MIT). Python API:
             acestep.handler.AceStepHandler (DiT + VAE + text encoder), acestep.llm_inference.LLMHandler (5Hz LM
             planner, optional), acestep.inference.generate_music(GenerationParams, GenerationConfig).

Engine interface (what runner.run_job needs):
  name, title           ids for results / logs
  load()                load weights from MUSIC_WEIGHTS_DIR (/opt/ml/model); never downloads
  generate(r, workdir, on_progress) -> {"files": [wav paths], "params": {...}, "warnings": [...]}
      r            normalised request from runner.validate()
      on_progress  on_progress(stage, done=None, total=None, fraction=None, label=None); raises to cancel

Weights layout (infra/stage_weights.py key ace-step-15, optionally ace-step-15-xl), mounted read-only:
  /opt/ml/model/{acestep-v15-turbo, vae, Qwen3-Embedding-0.6B, acestep-5Hz-lm-1.7B}/   (ACE-Step/Ace-Step1.5)
  /opt/ml/model/acestep-v15-xl-sft/, acestep-5Hz-lm-4B/                                   (xl key only)
ACE-Step copies its own model code (*.py) into the checkpoint directory when it differs from the repo version (the
HF copies do differ), so the engine builds a writable overlay under /tmp: real directories, weight files symlinked,
*.py copied. Upstream auto-download is disabled: a missing component is a clear error naming the stage_weights key.
"""

from __future__ import annotations

import logging
import os
import shutil
import threading
from pathlib import Path

logger = logging.getLogger("music.engines")

# Components ACE-Step's initialize_service() requires in every checkpoint dir (model_downloader.MAIN_MODEL_COMPONENTS),
# whatever DiT / LM is selected; and the files that count as "weights present" (model_downloader._contains_model_weights).
ACE_MAIN_COMPONENTS = ("acestep-v15-turbo", "vae", "Qwen3-Embedding-0.6B", "acestep-5Hz-lm-1.7B")
ACE_WEIGHT_FILES = (
    "model.safetensors",
    "model.safetensors.index.json",
    "diffusion_pytorch_model.safetensors",
    "diffusion_pytorch_model.safetensors.index.json",
    "pytorch_model.bin",
    "pytorch_model.bin.index.json",
)
ACE_XL_COMPONENTS = ("acestep-v15-xl-sft", "acestep-v15-xl-turbo", "acestep-v15-xl-base", "acestep-5Hz-lm-4B")
COPY_SUFFIXES = (".py",)  # files ACE-Step may overwrite in place → real copies in the overlay


def stage_key_for(component: str) -> str:
    return "ace-step-15-xl" if component in ACE_XL_COMPONENTS else "ace-step-15"


def find_weights_root(base: Path) -> Path:
    """Directory that holds vae/ etc. (the staged layout puts it at the root; also accept one nesting level)."""
    hits = sorted(base.rglob("vae/diffusion_pytorch_model.safetensors"), key=lambda p: len(str(p)))
    if not hits:
        raise FileNotFoundError(
            f"ACE-Step weights missing under {base}: vae/diffusion_pytorch_model.safetensors "
            "(stage them with python infra/stage_weights.py --key ace-step-15)"
        )
    return hits[0].parent.parent


def check_components(root: Path, components) -> None:
    missing = [c for c in components if not any((root / c / f).exists() for f in ACE_WEIGHT_FILES)]
    if missing:
        keys = sorted({stage_key_for(c) for c in missing})
        raise FileNotFoundError(
            f"ACE-Step weights missing under {root}: {', '.join(missing)} "
            f"(stage them with python infra/stage_weights.py --key {' / '.join(keys)})"
        )


def build_overlay(src: Path, dst: Path) -> Path:
    """Writable mirror of a read-only checkpoint tree: directories recreated, *.py copied, everything else symlinked."""
    if dst.exists():
        shutil.rmtree(dst)
    for d, _, files in os.walk(src):
        rel = Path(d).relative_to(src)
        (dst / rel).mkdir(parents=True, exist_ok=True)
        for f in files:
            if f.startswith("_MUSE_") or f.startswith("."):
                continue
            s, t = Path(d) / f, dst / rel / f
            if s.suffix in COPY_SUFFIXES:
                shutil.copy2(s, t)
            else:
                t.symlink_to(s.resolve())
    return dst


def gpu_memory_gb() -> float | None:
    try:
        import torch  # noqa: PLC0415

        if torch.cuda.is_available():
            return torch.cuda.get_device_properties(0).total_memory / 1024**3
    except Exception:  # noqa: BLE001
        logger.warning("could not read GPU memory", exc_info=True)
    return None


def offload_wanted(mode: str, vram_gb: float | None, dit_model: str) -> bool:
    """MUSIC_MEMORY=full|offload|auto. auto: keep everything resident unless the GPU is smaller than the selected
    configuration needs (README tiers: 2B DiT + 1.7B LM fit in 16 GB, XL DiT + 4B LM in 24 GB)."""
    if mode in ("full", "offload"):
        return mode == "offload"
    need = 24 if "-xl-" in dit_model else 16
    return vram_gb is not None and vram_gb < need


class DecoderStepCounter:
    """Per-step progress + cancellation for ACE-Step's diffusion loop.

    generate_music() has no per-step callback (its own progress is a time-based estimate), but every DiT sampler step
    calls model.decoder(...) exactly once (classifier-free guidance is batched into the same call; only the optional
    Heun sampler adds a corrector call). A forward hook on the decoder therefore counts real steps, and a pre-hook
    that raises aborts the loop at the next step when the job is cancelled.
    """

    def __init__(self, steps: int, on_progress):
        self.steps, self.on_progress, self.calls, self.lock = max(1, steps), on_progress, 0, threading.Lock()

    def pre(self, *_args, **_kwargs):
        self.on_progress("denoising", done=min(self.calls, self.steps), total=self.total())

    def post(self, *_args, **_kwargs):
        with self.lock:
            self.calls += 1
        self.on_progress("denoising", done=self.calls, total=self.total())

    def total(self):
        # the VRAM guard may split a batch into chunks: each chunk runs the full schedule again
        return self.steps * max(1, -(-self.calls // self.steps))

    def attach(self, decoder):
        return [
            decoder.register_forward_pre_hook(lambda m, a: self.pre()),
            decoder.register_forward_hook(lambda m, a, o: self.post()),
        ]


class AceStepEngine:
    name = "ace-step"
    title = "ACE-Step 1.5"

    def __init__(self, weights_dir=None, dit_model=None, lm_model=None, memory=None, lm_backend=None, work_root=None):
        self.weights_dir = Path(weights_dir or os.environ.get("MUSIC_WEIGHTS_DIR", "/opt/ml/model"))
        self.dit_model = dit_model or os.environ.get("ACESTEP_DIT_MODEL", "acestep-v15-turbo")
        lm = lm_model or os.environ.get("ACESTEP_LM_MODEL", "acestep-5Hz-lm-1.7B")
        self.lm_model = None if lm in ("", "none") else lm
        self.memory = (memory or os.environ.get("MUSIC_MEMORY", "auto")).lower()
        # "pt" = plain transformers (works everywhere); "vllm" = bundled nano-vllm (faster LM, needs triton)
        self.lm_backend = lm_backend or os.environ.get("ACESTEP_LM_BACKEND", "pt")
        self.work_root = Path(work_root or os.environ.get("ACESTEP_PROJECT_ROOT", "/tmp/acestep"))  # nosec B108 - fallback equals the Dockerfile ENV ACESTEP_PROJECT_ROOT=/tmp/acestep
        self.dit = self.lm = None
        self.title = f"ACE-Step 1.5 ({self.dit_model}{' + ' + self.lm_model if self.lm_model else ''})"

    @property
    def turbo(self):
        return "turbo" in self.dit_model

    def components(self):
        return [
            *ACE_MAIN_COMPONENTS,
            *(c for c in (self.dit_model, self.lm_model) if c and c not in ACE_MAIN_COMPONENTS),
        ]

    def prepare(self) -> Path:
        """Check the staged weights and build the writable checkpoint overlay → checkpoints dir."""
        root = find_weights_root(self.weights_dir)
        check_components(root, self.components())
        ckpt = build_overlay(root, self.work_root / "checkpoints")
        os.environ["ACESTEP_PROJECT_ROOT"] = str(self.work_root)  # writable: .cache/acestep/progress_estimates.json
        os.environ["ACESTEP_CHECKPOINTS_DIR"] = str(ckpt)
        os.environ.setdefault("ACESTEP_DISABLE_TQDM", "1")
        os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
        return ckpt

    @staticmethod
    def block_downloads():
        """The image never fetches weights at run time: make upstream's auto-download fail loudly instead."""
        import acestep.model_downloader as md  # noqa: PLC0415

        def refuse(repo_id, local_dir, *a, **k):
            raise RuntimeError(
                f"refusing to download {repo_id} into {local_dir}: weights must be staged to S3 "
                f"(infra/stage_weights.py) and mounted at /opt/ml/model"
            )

        md._smart_download = refuse

    def load(self):
        ckpt = self.prepare()
        self.block_downloads()
        from acestep.handler import AceStepHandler  # noqa: PLC0415 - heavy, GPU stack

        vram = gpu_memory_gb()
        offload = offload_wanted(self.memory, vram, self.dit_model)
        logger.info(
            "loading %s (GPU %.0f GB, offload=%s, lm backend=%s)", self.title, vram or 0, offload, self.lm_backend
        )
        dit = AceStepHandler()
        msg, ok = dit.initialize_service(
            project_root=str(self.work_root),
            config_path=self.dit_model,
            device="auto",
            use_flash_attention=False,
            compile_model=False,
            offload_to_cpu=offload,
            prefer_source="huggingface",
        )
        if not ok:
            raise RuntimeError(f"ACE-Step DiT init failed: {msg}")
        lm = None
        if self.lm_model:
            from acestep.llm_inference import LLMHandler  # noqa: PLC0415

            lm = LLMHandler()
            msg, ok = lm.initialize(
                checkpoint_dir=str(ckpt),
                lm_model_path=self.lm_model,
                backend=self.lm_backend,
                device="auto",
                offload_to_cpu=offload,
            )
            if not ok:
                raise RuntimeError(f"ACE-Step LM init failed: {msg}")
        self.dit, self.lm = dit, lm
        return self

    def default_steps(self):
        return 8 if self.turbo else 50

    def build_params(self, r):
        """GenerationParams kwargs from a normalised request (runner.validate)."""
        lyrics = r["lyrics"] or "[Instrumental]"
        kw = {
            "task_type": "text2music",
            "caption": r["style"],
            "lyrics": lyrics,
            "instrumental": not r["lyrics"],
            "vocal_language": r["language"] or "unknown",
            "duration": float(r["duration"] or -1),
            "inference_steps": int(r["steps"] or self.default_steps()),
            "seed": int(r["seed"]),
            # LM chain-of-thought (structure / metadata / audio codes) only when an LM is loaded
            "thinking": self.lm is not None,
            "use_cot_metas": self.lm is not None,
            "use_cot_caption": self.lm is not None,
            "use_cot_language": self.lm is not None,
        }
        if r.get("bpm"):
            kw["bpm"] = int(r["bpm"])
        if r.get("key"):
            kw["keyscale"] = r["key"]
        if self.turbo:
            kw["shift"] = 3.0  # recommended for turbo (docs/en/INFERENCE.md); guidance is fixed to 1.0 upstream
        elif r.get("guidance_scale") is not None:
            kw["guidance_scale"] = float(r["guidance_scale"])
        return kw

    def generate(self, r, workdir, on_progress):
        from acestep.inference import GenerationConfig, GenerationParams, generate_music  # noqa: PLC0415

        warnings = []
        if self.turbo and r.get("guidance_scale") is not None:
            warnings.append("guidance_scale ignored: turbo models run without CFG")
        kw = self.build_params(r)
        params = GenerationParams(**kw)
        seeds = [(int(r["seed"]) + i) % 2**31 for i in range(r["variations"])]
        # wav32 is written by soundfile directly (no torchaudio / torchcodec / ffmpeg); runner.encode() makes flac / mp3 / wav
        config = GenerationConfig(batch_size=r["variations"], use_random_seed=False, seeds=seeds, audio_format="wav32")
        abort = {}

        def guarded(fn):
            def call(*a, **k):
                if abort:
                    raise abort["exc"]
                try:
                    return fn(*a, **k)
                except BaseException as exc:  # cancellation from on_progress: remember it, upstream swallows errors
                    abort["exc"] = exc
                    raise

            return call

        @guarded
        def progress(value, desc=None, **_):
            # upstream: LM planning reports 0.1 / 0.5, DiT preparation 0.51+ (time-based estimates afterwards)
            if self.lm is not None and value < 0.51:
                on_progress("planning", fraction=min(value / 0.51, 0.99), label=desc or "Planning song structure")

        counter = DecoderStepCounter(kw["inference_steps"], guarded(on_progress))
        hooks = counter.attach(self.dit.model.decoder)
        try:
            res = generate_music(self.dit, self.lm, params, config, save_dir=workdir, progress=progress)
        finally:
            for h in hooks:
                h.remove()
        if abort:
            raise abort["exc"]
        if not getattr(res, "success", False):
            raise RuntimeError(
                f"ACE-Step generation failed: {getattr(res, 'error', None) or getattr(res, 'status_message', '')}"
            )
        on_progress("decoding", fraction=0.99, label="Decoding audio")
        files = [a["path"] for a in res.audios if a.get("path") and os.path.isfile(a["path"])]
        used = [int((a.get("params") or {}).get("seed", s)) for a, s in zip(res.audios, seeds, strict=False)]
        return {
            "files": files,
            "warnings": warnings,
            "params": {
                "dit_model": self.dit_model,
                "lm_model": self.lm_model,
                "steps": kw["inference_steps"],
                "seeds": used,
                "duration": kw["duration"] if kw["duration"] > 0 else None,
            },
        }


ENGINES = {"ace-step": AceStepEngine}
