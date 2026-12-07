"""Public music image (ACE-Step 1.5): payload → output → progress → cancel with fake pipelines, engine selection in
serve.py, the ACE-Step adapter against a fake `acestep` package, build / weights wiring and the deploy script
(fake boto3). No GPU, network or AWS.

  cd /tmp && python3 -I /path/to/sagemaker/tests/test_music.py
"""

import io
import os
import re
import sys
import tempfile
import types
import unittest
import wave
import zipfile
from dataclasses import dataclass, field
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
for p in (ROOT / "music", ROOT / "common", ROOT / "infra", ROOT / "tests", ROOT):
    sys.path.insert(0, str(p))
import engines  # noqa: E402
import runner  # noqa: E402
import serve  # noqa: E402
import studio_runtime as rt  # noqa: E402

__import__("logging").disable(__import__("logging").CRITICAL)  # expected failures log tracebacks; keep the output short
PAYLOAD = {
    "task_id": "t1",
    "model": "music",
    "mode": "generate",
    "request": {
        "style": "City Pop, female vocal, groovy bass",
        "lyrics": "[Verse]\n路灯眨着眼睛\n\n[Chorus]\n今晚不眠",
        "cot": "full",
        "seed": 42,
        "abc": None,
        "cfg_scale": None,
        "duration_seconds": 95,
    },
    "abc_sampling": None,
    "semantic_sampling": None,
    "output_format": "wav",
}


def write_wav(path, seconds=1.0, sr=48000):
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(b"\0\0\0\0" * int(sr * seconds))
    return path


class FakeEngine:
    """Stands in for the ACE-Step pipeline: steps the diffusion loop through on_progress and writes one wav per take."""

    name, title = "ace-step", "fake ACE-Step"

    def __init__(self, steps=8, cancel_at=None):
        self.steps, self.cancel_at, self.loads, self.seen = steps, cancel_at, 0, []

    def load(self):
        self.loads += 1
        return self

    def generate(self, r, workdir, on_progress):
        self.seen.append(r)
        on_progress("planning", fraction=0.5)
        for i in range(1, self.steps + 1):
            if self.cancel_at and i == self.cancel_at:
                self.cancel_flag.set()
            on_progress("denoising", done=i, total=self.steps)
        on_progress("decoding", fraction=0.9)
        files = [write_wav(os.path.join(workdir, f"take{i}.wav")) for i in range(r["variations"])]
        return {"files": files, "params": {"steps": self.steps}}


class Recorder(rt.LocalStorage):
    """LocalStorage that keeps every progress document and can be cancelled from the fake engine."""

    def __init__(self, out_dir):
        super().__init__(out_dir)
        self.docs = []
        self.put_progress = self.docs.append


def run(payload, engine=None, cancel_at=None, steps=8):
    d = tempfile.mkdtemp(prefix="music-test-")
    storage = Recorder(d)
    engine = engine or FakeEngine(steps=steps, cancel_at=cancel_at)
    engine.cancel_flag = storage.cancel_event
    reporter = rt.ProgressReporter(
        "t1", storage, interval=0, cancel_interval=0, stage_ranges=runner.STAGE_RANGES, model="music"
    )
    return runner.run_job(engine, payload, storage, reporter), storage, engine


class ValidateTests(unittest.TestCase):
    def test_studio_payload(self):
        r = runner.validate(PAYLOAD)
        self.assertEqual(
            (r["style"], r["duration"], r["seed"], r["variations"], r["format"], r["engine"]),
            ("City Pop, female vocal, groovy bass", 95.0, 42, 1, "wav", "ace-step"),
        )
        self.assertEqual(r["warnings"], [])  # the studio's defaults (cot=full, nulls) are not worth a warning

    def test_score_fields_warn(self):
        p = {
            **PAYLOAD,
            "abc_sampling": {"temperature": 0.7},
            "semantic_sampling": {},
            "request": {**PAYLOAD["request"], "cot": "melody", "abc": "X:1\nK:C\n", "cfg_scale": 1.2},
        }
        w = runner.validate(p)["warnings"]
        for k in ("cot", "abc", "cfg_scale", "abc_sampling"):
            self.assertTrue(any(x.startswith(k) for x in w), (k, w))
        self.assertFalse(any(x.startswith("semantic_sampling") for x in w))  # empty dict = not set

    def test_plan_mode_rejected(self):
        for p in ({**PAYLOAD, "mode": "plan"}, {**PAYLOAD, "request": {**PAYLOAD["request"], "plan_only": True}}):
            with self.assertRaisesRegex(ValueError, "score"):
                runner.validate(p)

    def test_aliases_and_limits(self):
        r = runner.validate(
            {
                "request": {"tags": ["rock", " live "], "duration_seconds": 5000},
                "variations": 9,
                "output_format": "MP3",
                "engine": "ACE-Step",
            }
        )
        self.assertEqual(
            (r["style"], r["duration"], r["variations"], r["format"], r["engine"], r["lyrics"]),
            ("rock, live", runner.MAX_SECONDS, 4, "mp3", "ace-step", ""),
        )
        self.assertEqual(len(r["warnings"]), 2)
        self.assertIsNone(runner.validate({"request": {"style": "x", "duration_seconds": 0}})["duration"])
        self.assertEqual(
            runner.validate({"request": {"style": "x", "duration_seconds": 3}})["duration"], runner.MIN_SECONDS
        )
        self.assertTrue(0 <= runner.validate({"request": {"style": "x"}})["seed"] < 2**31)
        with self.assertRaises(ValueError):
            runner.validate({"request": {}})
        with self.assertRaises(ValueError):
            runner.validate({"request": {"style": "x"}, "output_format": "ogg"})


class RunJobTests(unittest.TestCase):
    def test_payload_to_output_and_progress(self):
        res, storage, engine = run({**PAYLOAD, "variations": 2})
        self.assertEqual(res["status"], "succeeded", res["error"])
        self.assertEqual((res["model"], res["mode"], res["engine"]), ("music", "generate", "ace-step"))
        self.assertEqual(len(res["audios"]), 2)
        self.assertEqual(res["audio"], res["audios"][0])
        self.assertTrue(res["audio"]["path"].endswith("audio.wav") and os.path.isfile(res["audio"]["path"]))
        self.assertTrue(res["audios"][1]["path"].endswith("audio_1.wav"))
        self.assertEqual(res["audio"]["format"], "wav")
        self.assertIsNone(res["abc"])
        self.assertEqual(res["params"]["duration"], 95.0)
        self.assertEqual(engine.seen[0]["lyrics"], PAYLOAD["request"]["lyrics"])
        docs = storage.docs
        stages = [d["stage"] for d in docs]
        for s in ("loading", "planning", "denoising", "decoding", "uploading", "done"):
            self.assertIn(s, stages)
        steps = [(d["completed"], d["total"], d["unit"]) for d in docs if d["stage"] == "denoising"]
        self.assertIn((8, 8, "steps"), steps)
        self.assertEqual(sorted({c for c, _, _ in steps}), list(range(0, 9)) if steps[0][0] == 0 else list(range(1, 9)))
        prog = [d["progress"] for d in docs]
        self.assertEqual(prog, sorted(prog))  # monotonic
        self.assertEqual((docs[-1]["status"], docs[-1]["progress"], docs[-1]["model"]), ("succeeded", 1.0, "music"))

    def test_cancel_mid_diffusion(self):
        res, storage, _ = run(PAYLOAD, cancel_at=3)
        self.assertEqual((res["status"], res["error"], res["audio"]), ("cancelled", "cancelled", None))
        last_step = max(d["completed"] for d in storage.docs if d["stage"] == "denoising")
        self.assertLess(last_step, 3)
        self.assertEqual(storage.docs[-1]["status"], "cancelled")
        self.assertFalse(any(Path(storage.out_dir).glob("audio*")))

    def test_failure_and_warnings_reported(self):
        class Boom(FakeEngine):
            def generate(self, r, workdir, on_progress):
                raise RuntimeError("CUDA out of memory")

        res, storage, _ = run({**PAYLOAD, "request": {**PAYLOAD["request"], "abc": "X:1"}}, engine=Boom())
        self.assertEqual(res["status"], "failed")
        self.assertIn("CUDA out of memory", res["error"])
        self.assertTrue(any(w.startswith("abc") for w in res["warnings"]))
        self.assertEqual(storage.docs[-1]["status"], "failed")
        res, _, _ = run({**PAYLOAD, "mode": "plan"})
        self.assertEqual(res["status"], "failed")
        self.assertIn("score", res["error"])

    def test_encode_without_codecs_passes_wav_only(self):
        d = tempfile.mkdtemp()
        src = write_wav(os.path.join(d, "x.wav"))
        try:
            import soundfile  # noqa: F401

            has_sf = True
        except ImportError:
            has_sf = False
        out, fmt = runner.encode(src, "wav", d, "audio")
        self.assertEqual(fmt, "wav")
        self.assertTrue(os.path.isfile(out))
        if not has_sf and not __import__("shutil").which("ffmpeg"):
            with self.assertRaises(RuntimeError):
                runner.encode(src, "flac", d, "audio")


class ServeTests(unittest.TestCase):
    def setUp(self):
        self._saved = (serve.FACTORIES, dict(serve.STATE), serve.DEFAULT_ENGINE)
        self.made = {}

        def factory(name):
            def make():
                e = FakeEngine()
                e.name = name
                e.cancel_flag = types.SimpleNamespace(set=lambda: None)
                self.made.setdefault(name, []).append(e)
                return e

            return make

        serve.FACTORIES = {"ace-step": factory("ace-step"), "other": factory("other")}
        serve.STATE.update({"engines": {}, "error": None, "ready": False})
        serve.DEFAULT_ENGINE = "ace-step"
        self.dir = tempfile.mkdtemp()
        self.store = lambda p: rt.LocalStorage(self.dir)

    def tearDown(self):
        serve.FACTORIES, state, serve.DEFAULT_ENGINE = self._saved
        serve.STATE.clear()
        serve.STATE.update(state)

    def test_engine_selection(self):
        self.assertEqual(serve.engine_for({}), "ace-step")
        self.assertEqual(serve.engine_for({"engine": "Other"}), "other")
        self.assertEqual(serve.engine_for({"request": {"engine": "other"}}), "other")
        r1 = serve.invoke({**PAYLOAD, "task_id": "a"}, self.store)
        r2 = serve.invoke({**PAYLOAD, "task_id": "b", "engine": "other"}, self.store)
        r3 = serve.invoke({**PAYLOAD, "task_id": "c"}, self.store)
        self.assertEqual([r["status"] for r in (r1, r2, r3)], ["succeeded"] * 3)
        self.assertEqual([r["engine"] for r in (r1, r2, r3)], ["ace-step", "other", "ace-step"])
        self.assertEqual({k: len(v) for k, v in self.made.items()}, {"ace-step": 1, "other": 1})  # loaded once, cached
        self.assertEqual(self.made["ace-step"][0].loads, 1)

    def test_unknown_engine_and_bad_payload(self):
        r = serve.invoke({**PAYLOAD, "engine": "no-such-engine"}, self.store)
        self.assertEqual((r["status"], r["model"], r["engine"]), ("failed", "music", "no-such-engine"))
        self.assertIn("ace-step, other", r["error"])
        r = serve.invoke({**PAYLOAD, "output": {}})  # default S3 storage needs output.bucket
        self.assertEqual(r["status"], "failed")
        self.assertIn("output.bucket", r["error"])

    def test_ping(self):
        code, body = serve.ping()
        self.assertEqual((code, body["capabilities"]), (503, ["generate"]))
        self.assertNotIn("score", body["capabilities"])
        serve.warm_up()
        code, body = serve.ping()
        self.assertEqual(
            (code, body["ready"], body["engine"], body["engines"]), (200, True, "ace-step", ["ace-step", "other"])
        )

        def broken():
            raise FileNotFoundError("ACE-Step weights missing")

        serve.FACTORIES = {"ace-step": broken}
        serve.STATE.update({"engines": {}, "error": None, "ready": False})
        serve.warm_up()
        code, body = serve.ping()
        self.assertEqual(code, 500)
        self.assertIn("weights missing", body["error"])


# ---------------------------------------------------------------------------------------------------------------------
# ACE-Step adapter against a fake `acestep` package (records the upstream calls; drives the decoder like the real loop)
# ---------------------------------------------------------------------------------------------------------------------
class FakeDecoder:
    def __init__(self):
        self.pre, self.post = [], []

    def register_forward_pre_hook(self, fn):
        self.pre.append(fn)
        return types.SimpleNamespace(remove=lambda: self.pre.remove(fn))

    def register_forward_hook(self, fn):
        self.post.append(fn)
        return types.SimpleNamespace(remove=lambda: self.post.remove(fn))

    def __call__(self):
        for h in list(self.pre):
            h(self, ())
        for h in list(self.post):
            h(self, (), None)


def fake_acestep(calls):
    @dataclass
    class GenerationParams:
        task_type: str = "text2music"
        caption: str = ""
        lyrics: str = ""
        instrumental: bool = False
        vocal_language: str = "unknown"
        bpm: int = None
        keyscale: str = ""
        duration: float = -1.0
        inference_steps: int = 8
        seed: int = -1
        guidance_scale: float = 7.0
        shift: float = 1.0
        thinking: bool = True
        use_cot_metas: bool = True
        use_cot_caption: bool = True
        use_cot_language: bool = True

    @dataclass
    class GenerationConfig:
        batch_size: int = 2
        use_random_seed: bool = True
        seeds: list = field(default_factory=list)
        audio_format: str = "flac"

    def generate_music(dit, llm, params, config, save_dir=None, progress=None):
        calls.append(("generate", params, config))
        if llm is not None:
            progress(0.1, desc="LM")
            progress(0.5, desc="LM")
        progress(0.52, desc="dit")
        try:
            for _ in range(params.inference_steps):
                dit.model.decoder()
        except BaseException as exc:  # upstream turns errors into an unsuccessful result
            return types.SimpleNamespace(success=False, error=str(exc), audios=[])
        audios = [
            {"path": write_wav(os.path.join(save_dir, f"k{i}.wav")), "params": {"seed": s}}
            for i, s in enumerate(config.seeds)
        ]
        return types.SimpleNamespace(success=True, error=None, audios=audios)

    class AceStepHandler:
        def initialize_service(self, **kw):
            calls.append(("dit_init", kw))
            self.model = types.SimpleNamespace(decoder=FakeDecoder())
            return "ok", True

    class LLMHandler:
        llm_initialized = True

        def initialize(self, **kw):
            calls.append(("lm_init", kw))
            return "ok", True

    def smart_download(*a, **k):
        raise AssertionError("must be patched")

    mods = {
        "acestep": types.ModuleType("acestep"),
        "acestep.inference": types.ModuleType("acestep.inference"),
        "acestep.handler": types.ModuleType("acestep.handler"),
        "acestep.llm_inference": types.ModuleType("acestep.llm_inference"),
        "acestep.model_downloader": types.ModuleType("acestep.model_downloader"),
    }
    mods["acestep.inference"].__dict__.update(
        GenerationParams=GenerationParams, GenerationConfig=GenerationConfig, generate_music=generate_music
    )
    mods["acestep.handler"].AceStepHandler = AceStepHandler
    mods["acestep.llm_inference"].LLMHandler = LLMHandler
    mods["acestep.model_downloader"]._smart_download = smart_download
    for k, v in mods.items():
        if "." in k:
            setattr(mods["acestep"], k.split(".", 1)[1], v)
    return mods


def stage_tree(base, components):
    for c in components:
        (base / c).mkdir(parents=True, exist_ok=True)
        (base / c / ("diffusion_pytorch_model.safetensors" if c == "vae" else "model.safetensors")).write_bytes(b"w")
        (base / c / "config.json").write_text("{}")
    (base / "acestep-v15-turbo" / "modeling_acestep_v15_turbo.py").write_text("# hf version\n")
    (base / "_MUSE_COMPLETE.json").write_text("{}")


class AceStepEngineTests(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self._mods = {k: sys.modules.get(k) for k in fake_acestep([])}
        sys.modules.update(fake_acestep(self.calls))
        self.tmp = Path(tempfile.mkdtemp())
        self.weights = self.tmp / "opt-ml-model"
        stage_tree(self.weights, engines.ACE_MAIN_COMPONENTS)
        self._env = {k: os.environ.get(k) for k in ("ACESTEP_PROJECT_ROOT", "ACESTEP_CHECKPOINTS_DIR")}

    def tearDown(self):
        for k, v in self._mods.items():
            if v is None:
                sys.modules.pop(k, None)
            else:
                sys.modules[k] = v
        for k, v in self._env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    def engine(self, **kw):
        return engines.AceStepEngine(weights_dir=self.weights, work_root=self.tmp / "work", memory="full", **kw)

    def test_load_uses_staged_weights_offline(self):
        e = self.engine().load()
        ckpt = self.tmp / "work" / "checkpoints"
        self.assertEqual(os.environ["ACESTEP_CHECKPOINTS_DIR"], str(ckpt))
        self.assertTrue((ckpt / "vae" / "diffusion_pytorch_model.safetensors").is_symlink())
        py = ckpt / "acestep-v15-turbo" / "modeling_acestep_v15_turbo.py"
        self.assertTrue(py.is_file() and not py.is_symlink())  # upstream overwrites model code in place
        self.assertFalse((ckpt / "_MUSE_COMPLETE.json").exists())
        (_, dit), (_, lm) = [c for c in self.calls if c[0] in ("dit_init", "lm_init")]
        self.assertEqual(
            (dit["config_path"], dit["offload_to_cpu"], dit["use_flash_attention"]), ("acestep-v15-turbo", False, False)
        )
        self.assertEqual(
            (lm["checkpoint_dir"], lm["lm_model_path"], lm["backend"]), (str(ckpt), "acestep-5Hz-lm-1.7B", "pt")
        )
        with self.assertRaisesRegex(RuntimeError, "refusing to download"):
            sys.modules["acestep.model_downloader"]._smart_download("ACE-Step/Ace-Step1.5", "/x")
        self.assertIsNotNone(e.dit)

    def test_missing_xl_weights_name_the_stage_key(self):
        with self.assertRaisesRegex(FileNotFoundError, "ace-step-15-xl"):
            self.engine(dit_model="acestep-v15-xl-sft", lm_model="acestep-5Hz-lm-4B").load()
        stage_tree(self.weights, ["acestep-v15-xl-sft", "acestep-5Hz-lm-4B"])
        self.engine(dit_model="acestep-v15-xl-sft", lm_model="acestep-5Hz-lm-4B").load()

    def test_generate_maps_params_and_reports_every_step(self):
        e = self.engine().load()
        res, storage, _ = run(
            {**PAYLOAD, "variations": 2, "request": {**PAYLOAD["request"], "bpm": 96, "language": "zh"}}, engine=e
        )
        self.assertEqual(res["status"], "succeeded", res["error"])
        _, params, config = next(c for c in self.calls if c[0] == "generate")
        self.assertEqual(
            (
                params.caption,
                params.duration,
                params.inference_steps,
                params.seed,
                params.shift,
                params.bpm,
                params.vocal_language,
                params.thinking,
                params.instrumental,
            ),
            ("City Pop, female vocal, groovy bass", 95.0, 8, 42, 3.0, 96, "zh", True, False),
        )
        self.assertEqual(
            (config.batch_size, config.use_random_seed, config.seeds, config.audio_format),
            (2, False, [42, 43], "wav32"),
        )
        self.assertEqual(res["params"]["seeds"], [42, 43])
        steps = sorted({d["completed"] for d in storage.docs if d["stage"] == "denoising"})
        self.assertEqual(steps[-1], 8)
        self.assertGreaterEqual(len(steps), 8)
        self.assertIn("planning", [d["stage"] for d in storage.docs])
        self.assertEqual(e.dit.model.decoder.pre, [])  # hooks removed after the job

    def test_sft_without_lm_and_instrumental(self):
        stage_tree(self.weights, ["acestep-v15-sft"])
        e = self.engine(dit_model="acestep-v15-sft", lm_model="none").load()
        self.assertFalse(any(c[0] == "lm_init" for c in self.calls))
        res, _, _ = run(
            {"task_id": "i", "request": {"style": "ambient piano", "guidance_scale": 5}, "output_format": "wav"},
            engine=e,
        )
        self.assertEqual(res["status"], "succeeded", res["error"])
        _, params, _ = next(c for c in self.calls if c[0] == "generate")
        self.assertEqual(
            (
                params.lyrics,
                params.instrumental,
                params.inference_steps,
                params.guidance_scale,
                params.thinking,
                params.duration,
            ),
            ("[Instrumental]", True, 50, 5.0, False, -1.0),
        )

    def test_cancel_stops_the_diffusion_loop(self):
        e = self.engine().load()
        storage = Recorder(tempfile.mkdtemp())
        reporter = rt.ProgressReporter("t2", storage, interval=0, cancel_interval=0, stage_ranges=runner.STAGE_RANGES)
        calls = {"n": 0}

        class CancellingDecoder(FakeDecoder):
            def __call__(self_):
                calls["n"] += 1
                if calls["n"] == 3:  # the user cancels while step 3 runs
                    storage.cancel_event.set()
                super().__call__()

        e.dit.model.decoder = CancellingDecoder()
        res = runner.run_job(e, PAYLOAD, storage, reporter)
        self.assertEqual((res["status"], res["audio"]), ("cancelled", None), res)
        self.assertEqual(calls["n"], 3)  # aborted at the step that saw the signal, not after all 8
        self.assertLess(max(x["completed"] for x in storage.docs if x["stage"] == "denoising"), 3)
        self.assertEqual(storage.docs[-1]["status"], "cancelled")

    def test_step_counter_and_memory(self):
        seen = []
        c = engines.DecoderStepCounter(4, lambda stage, done, total: seen.append((done, total)))
        for _ in range(6):  # batch split into two chunks by the VRAM guard
            c.pre()
            c.post()
        self.assertEqual(seen[-1], (6, 8))
        self.assertTrue(engines.offload_wanted("auto", 12.0, "acestep-v15-turbo"))
        self.assertFalse(engines.offload_wanted("auto", 31.4, "acestep-v15-turbo"))
        self.assertTrue(engines.offload_wanted("auto", 22.0, "acestep-v15-xl-sft"))
        self.assertFalse(engines.offload_wanted("auto", None, "acestep-v15-xl-sft"))
        self.assertTrue(engines.offload_wanted("offload", 96.0, "acestep-v15-turbo"))


# ---------------------------------------------------------------------------------------------------------------------
# build / weights / deploy wiring
# ---------------------------------------------------------------------------------------------------------------------
SHA = re.compile(r"^[0-9a-f]{40}$")


class WiringTests(unittest.TestCase):
    def test_build_flavor(self):
        import build_image as bi

        spec = bi.FLAVORS["music"]
        self.assertEqual(
            (spec["repo"], spec["project"], spec["prefix"], spec["buildspec"]),
            ("kiloframe-music", "kiloframe-music-build", "music", "music/buildspec.yml"),
        )
        self.assertRegex(spec["args"]["ACESTEP_REF"], SHA)
        df = (ROOT / "music" / "Dockerfile").read_text()
        self.assertIn(f"ARG ACESTEP_REF={spec['args']['ACESTEP_REF']}", df)
        names = set(zipfile.ZipFile(io.BytesIO(bi.build_zip("music"))).namelist())
        for line in df.splitlines():
            if line.startswith("COPY "):
                for src in line.split()[1:-1]:
                    self.assertTrue(src in names or any(n.startswith(src) for n in names), src)
        self.assertIn("music/constraints/system.txt", names)
        self.assertIn("python /opt/program/selftest.py", df)
        for bad in ("flash-attn", "flash_attn", "gradio", "ffmpeg", "modelscope", "huggingface-cli download"):
            for line in df.splitlines():
                if "pip install" in line or "apt-get install" in line:
                    self.assertNotIn(bad, line, line)
        self.assertNotIn("snapshot_download", df)
        self.assertIn("ACESTEP_REF", (ROOT / "music" / "buildspec.yml").read_text())

    def test_stage_keys_pinned(self):
        import stage_weights as sw

        for key in ("ace-step-15", "ace-step-15-xl"):
            spec = sw.KEYS[key]
            self.assertEqual(spec["prefix"], "music")
            for src in spec["sources"]:
                self.assertRegex(src["revision"], SHA, src["repo"])
        subdirs = [s["subdir"] for s in sw.KEYS["ace-step-15-xl"]["sources"]]
        self.assertEqual(subdirs, ["", "acestep-v15-xl-sft/", "acestep-5Hz-lm-4B/"])
        self.assertEqual(sw.KEYS["ace-step-15"]["sources"][0]["repo"], "ACE-Step/Ace-Step1.5")

    def test_stage_plan_uses_pinned_revision(self):
        import stage_weights as sw

        urls = []

        def hf_get(url, token):
            urls.append(url)
            return {
                "sha": url.split("/revision/")[1].split("?")[0],
                "siblings": [
                    {"rfilename": "vae/diffusion_pytorch_model.safetensors", "size": 10},
                    {"rfilename": "README.md", "size": 1},
                    {"rfilename": ".gitattributes", "size": 1},
                ],
            }

        old, sw.HF_GET = sw.HF_GET, hf_get
        try:
            plan = sw.build_plan("ace-step-15", "main", None)
        finally:
            sw.HF_GET = old
        self.assertIn("/revision/19671f406d603126926c1b7e2adc169acbcade22?", urls[0])
        self.assertEqual([f["dest"] for f in plan["files"]], ["vae/diffusion_pytorch_model.safetensors"])


class DeployTests(unittest.TestCase):
    def setUp(self):
        import deploy_music

        self.dm = deploy_music
        self._ext = deploy_music.EXTENSIONS
        os.environ.pop("HF_TOKEN", None)

    def tearDown(self):
        self.dm.EXTENSIONS = self._ext

    ARGS = [
        "--region",
        "us-west-2",
        "--runtime",
        "ace-step",
        "--image-uri",
        "123.dkr.ecr.us-west-2.amazonaws.com/kiloframe-music:src-1",
        "--weights-s3-uri",
        "s3://b/music/weights/ace-step-15/",
    ]

    def test_dry_run_env(self):
        from test_warm import deploy_session, run_script

        code, r = run_script(
            self.dm, [*self.ARGS, "--dry-run", "--keep-warm", "workhours", "--timezone", "UTC"], deploy_session()
        )
        self.assertEqual(code, 0, r)
        self.assertEqual(
            (r["model"], r["module"], r["s3_prefix"], r["instance_type"]), ("music", "music", "music", "ml.g7.2xlarge")
        )
        self.assertRegex(r["endpoint_name"], r"^kiloframe-music-\d{8}-\d{6}$")
        self.assertEqual(r["env"]["MUSIC_WEIGHTS_DIR"], "/opt/ml/model")
        self.assertEqual(
            (r["env"]["ACESTEP_DIT_MODEL"], r["env"]["ACESTEP_LM_MODEL"], r["env"]["HF_HUB_OFFLINE"]),
            ("acestep-v15-turbo", "acestep-5Hz-lm-1.7B", "1"),
        )
        self.assertEqual((r["keep_warm"], r["autoscale_to_zero"]), ("workhours", True))
        self.assertEqual(
            r["variant"],
            {
                "runtime": "ace-step",
                "engine": "ace-step",
                "dit_model": "acestep-v15-turbo",
                "lm_model": "acestep-5Hz-lm-1.7B",
                "quant": "bf16",
            },
        )
        self.assertNotIn("HF_TOKEN", r["env"])

    def test_full_deploy_fake_boto3(self):
        import test_oneclick as oc

        w = oc.World()
        w.roles["KiloframeSageMakerRole"] = {"Arn": "arn:aws:iam::1:role/KiloframeSageMakerRole"}
        code, lines, err = oc.run_script(
            self.dm.main,
            [
                *self.ARGS,
                "--bucket",
                "b",
                "--instance-type",
                "ml.g7e.2xlarge",
                "--dit-model",
                "acestep-v15-xl-sft",
                "--lm-model",
                "acestep-5Hz-lm-4B",
                "--success-topic-arn",
                "arn:ok",
                "--error-topic-arn",
                "arn:err",
                "--autoscale-to-zero",
            ],
            w,
        )
        self.assertEqual(code, 0, err)
        r = oc.parse(lines)
        self.assertEqual(
            (r["model"], r["instance_type"], r["autoscale_to_zero"], r["status"]),
            ("music", "ml.g7e.2xlarge", True, "InService"),
        )
        model = w.models[r["endpoint_name"]]
        c = model["PrimaryContainer"]
        self.assertEqual(c["Image"], self.ARGS[5])
        self.assertEqual(c["ModelDataSource"]["S3DataSource"]["S3Uri"], "s3://b/music/weights/ace-step-15/")
        self.assertEqual(c["Environment"]["ACESTEP_DIT_MODEL"], "acestep-v15-xl-sft")
        self.assertEqual(model["Tags"], [{"Key": "kiloframe:module", "Value": "music"}])
        cfg = w.configs[r["endpoint_name"]]
        self.assertEqual(
            cfg["AsyncInferenceConfig"]["OutputConfig"]["NotificationConfig"],
            {"SuccessTopic": "arn:ok", "ErrorTopic": "arn:err"},
        )
        self.assertNotIn("VolumeSizeInGB", cfg["ProductionVariants"][0])  # g7e has NVMe instance storage
        self.assertTrue(any(n == "application-autoscaling.register_scalable_target" for n, _ in w.calls))

    def test_rollback_and_errors(self):
        import test_oneclick as oc

        w = oc.World()
        w.roles["KiloframeSageMakerRole"] = {"Arn": "arn:aws:iam::1:role/KiloframeSageMakerRole"}
        w.describe_sequence = ["Creating", "Failed"]
        code, lines, _ = oc.run_script(self.dm.main, [*self.ARGS, "--bucket", "b"], w)
        self.assertEqual(code, 1)
        self.assertIn("Failed", oc.parse(lines, "MUSE_ERROR")["error"])
        self.assertFalse(w.models)  # rolled back
        code, lines, _ = oc.run_script(
            self.dm.main, ["--region", "us-west-2", "--runtime", "ace-step", "--image-uri", "img"], oc.World()
        )
        self.assertEqual(code, 1)
        self.assertIn("stage_weights.py", oc.parse(lines, "MUSE_ERROR")["error"])
        self.dm.EXTENSIONS = []
        code, lines, _ = oc.run_script(self.dm.main, ["--region", "us-west-2", "--runtime", "nope"], oc.World())
        self.assertEqual(code, 1)
        self.assertIn("not available", oc.parse(lines, "MUSE_ERROR")["error"])

    def test_extension_runtime_hand_off(self):
        got = []
        ext = types.SimpleNamespace(
            EXTENSION_NAME="ext", MUSIC_RUNTIMES=("legacy",), music_main=lambda argv: got.append(argv) or {"ok": 1}
        )
        self.dm.EXTENSIONS = [ext]
        self.assertEqual(self.dm.main(["--region", "r", "--runtime", "legacy", "--quantization", "fp8"]), {"ok": 1})
        self.assertEqual(self.dm.main(["--runtime=legacy", "--x"]), {"ok": 1})
        self.assertEqual(got, [["--region", "r", "--quantization", "fp8"], ["--x"]])
        self.assertEqual(self.dm.runtimes(), ["ace-step", "legacy"])
        self.assertEqual(self.dm.default_runtime(), "ace-step")  # no MUSIC_DEFAULT_RUNTIME → the public runtime
        ext.MUSIC_DEFAULT_RUNTIME = "legacy"
        self.dm.main(["--region", "r"])
        self.assertEqual(got[-1], ["--region", "r"])
        old = types.SimpleNamespace(EXTENSION_NAME="old", music_main=lambda argv: "old")  # pre-MUSIC_RUNTIMES extension
        self.dm.EXTENSIONS = [old]
        self.assertEqual(self.dm.main(["--runtime", "old"]), "old")


if __name__ == "__main__":
    unittest.main()
