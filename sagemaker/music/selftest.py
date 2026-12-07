"""Build-time self-test of the music image (no GPU, no weights, no network). Run by the Dockerfile; a failure fails
the build, so an upstream API change at a new ACESTEP_REF is caught before the image is pushed.

Checks: every module the runtime imports loads; the upstream signatures and fields engines.py relies on exist; the
checkpoint-layout assumptions (main components, weight file names, auto-download hook) still hold; the DiT sampling
loop still calls self.decoder once per step (per-step progress / cancel hook); libsndfile writes flac and mp3; the
runner + serve path works end to end with a stub engine.
"""

import inspect
import json
import os
import sys
import tempfile
import wave
from pathlib import Path

sys.path[:0] = ["/opt/program", "/opt/program/common", "/opt/acestep"]
import acestep.model_downloader as md  # noqa: E402
import engines  # noqa: E402
import runner  # noqa: E402
import serve  # noqa: E402
import studio_runtime as rt  # noqa: E402
from acestep.handler import AceStepHandler  # noqa: E402
from acestep.inference import GenerationConfig, GenerationParams, generate_music  # noqa: E402,F401
from acestep.llm_inference import LLMHandler  # noqa: E402


def params_of(fn):
    return set(inspect.signature(fn).parameters)


# 1. upstream API used by engines.AceStepEngine
need = {
    "project_root",
    "config_path",
    "device",
    "use_flash_attention",
    "compile_model",
    "offload_to_cpu",
    "prefer_source",
}
assert need <= params_of(AceStepHandler.initialize_service), params_of(AceStepHandler.initialize_service)
assert {"checkpoint_dir", "lm_model_path", "backend", "device", "offload_to_cpu"} <= params_of(LLMHandler.initialize)
assert {"dit_handler", "llm_handler", "params", "config", "save_dir", "progress"} <= params_of(generate_music)
eng = engines.AceStepEngine(weights_dir="/nonexistent", dit_model="acestep-v15-turbo", lm_model="acestep-5Hz-lm-1.7B")
eng.lm = object()  # build_params only checks whether an LM is loaded
r = runner.validate(
    {
        "request": {
            "style": "city pop, female vocal",
            "lyrics": "[Verse]\n路灯",
            "duration_seconds": 30,
            "seed": 7,
            "bpm": 100,
            "key": "C major",
            "language": "zh",
        }
    }
)
GenerationParams(**eng.build_params(r))
GenerationConfig(batch_size=2, use_random_seed=False, seeds=[1, 2], audio_format="wav32")
assert tuple(md.MAIN_MODEL_COMPONENTS) == engines.ACE_MAIN_COMPONENTS, md.MAIN_MODEL_COMPONENTS
assert callable(md._smart_download)
src = inspect.getsource(md._contains_model_weights)
assert all(f in src for f in engines.ACE_WEIGHT_FILES), "weight file names changed upstream"

# 2. per-step hook: every DiT variant's generate_audio drives self.decoder(...) inside its step loop
import importlib  # noqa: E402

for mod_name in (
    "acestep.models.turbo.modeling_acestep_v15_turbo",
    "acestep.models.sft.modeling_acestep_v15_base",
    "acestep.models.xl_sft.modeling_acestep_v15_xl_base",
):
    mod = importlib.import_module(
        mod_name
    )  # mod_name comes from the fixed tuple above  # nosemgrep: non-literal-import
    gens = [c for c in vars(mod).values() if inspect.isclass(c) and "generate_audio" in vars(c)]
    assert gens, f"{mod_name}: no generate_audio"
    body = inspect.getsource(gens[0].generate_audio)
    assert "self.decoder(" in body and "for " in body, f"{mod_name}: sampling loop no longer calls self.decoder"

# 3. weights overlay + missing-component error names the stage key
with tempfile.TemporaryDirectory() as d:
    base = Path(d) / "model"
    for c in engines.ACE_MAIN_COMPONENTS:
        (base / c).mkdir(parents=True)
        (base / c / ("diffusion_pytorch_model.safetensors" if c == "vae" else "model.safetensors")).write_bytes(b"x")
    (base / "acestep-v15-turbo" / "modeling_acestep_v15_turbo.py").write_text("# hf copy\n")
    root = engines.find_weights_root(base)
    engines.check_components(root, engines.ACE_MAIN_COMPONENTS)
    try:
        engines.check_components(root, [*engines.ACE_MAIN_COMPONENTS, "acestep-v15-xl-sft"])
        raise AssertionError("missing xl component not detected")
    except FileNotFoundError as e:
        assert "ace-step-15-xl" in str(e), e
    ov = engines.build_overlay(root, Path(d) / "ckpt")
    assert (ov / "vae" / "diffusion_pytorch_model.safetensors").is_symlink()
    py = ov / "acestep-v15-turbo" / "modeling_acestep_v15_turbo.py"
    assert py.is_file() and not py.is_symlink()
    md._sync_model_code_files(
        "acestep-v15-turbo", ov
    )  # upstream rewrites model code in place: must work on the overlay

# 4. libsndfile encodes (no ffmpeg in the image)
import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402

with tempfile.TemporaryDirectory() as d:
    src = os.path.join(d, "take.wav")
    sf.write(
        src,
        (np.sin(np.linspace(0, 440 * 6.283, 48000)) * 0.2).astype("float32")[:, None].repeat(2, 1),
        48000,
        subtype="FLOAT",
    )
    for fmt in ("flac", "mp3", "wav"):
        out, got = runner.encode(src, fmt, d, f"audio_{fmt}")
        info = sf.info(out)
        assert got == fmt and info.samplerate == 48000 and info.frames > 40000, (fmt, info)


# 5. serve → runner with a stub engine (no model): payload → result, warnings, unknown engine
class Stub:
    name, title = "ace-step", "stub"

    def load(self):
        return self

    def generate(self, r, workdir, on_progress):
        for i in range(1, 9):
            on_progress("denoising", done=i, total=8)
        p = os.path.join(workdir, "take.wav")
        with wave.open(p, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(48000)
            w.writeframes(b"\0\0" * 48000)
        return {"files": [p]}


serve.FACTORIES = {"ace-step": Stub}
with tempfile.TemporaryDirectory() as d:
    store = lambda p: rt.LocalStorage(d)  # noqa: E731
    res = serve.invoke(
        {
            "task_id": "t",
            "request": {"style": "pop", "lyrics": "[Verse]\nla", "cot": "melody"},
            "output_format": "flac",
        },
        store,
    )
    assert res["status"] == "succeeded" and res["model"] == "music" and res["audio"]["format"] == "flac", res
    assert any("cot" in w for w in res["warnings"]), res["warnings"]
    bad = serve.invoke({"task_id": "u", "engine": "nope", "request": {"style": "pop"}}, store)
    assert bad["status"] == "failed" and "ace-step" in bad["error"], bad
print(json.dumps({"music image self-test": "ok", "acestep": os.environ.get("ACESTEP_REF", "pinned")}))
