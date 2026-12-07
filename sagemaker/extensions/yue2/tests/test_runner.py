"""Unit tests for yue2_runner using a fake yue2 package (no torch / GPU required)."""

import json
import os
import shutil
import sys
import tempfile
import threading
import types
import unittest
from dataclasses import asdict, dataclass, field
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "code"))
sys.path.insert(0, str(HERE.parent / "local"))


# ---------------------------------------------------------------- fake yue2 package -------------
@dataclass(frozen=True)
class SongRequest:
    style: str
    lyrics: str
    cot: str = "full"
    seed: int = 831001
    abc: str = None
    cfg_scale: float = None
    id: str = "song"

    def to_dict(self):
        return asdict(self)


@dataclass
class _Sampling:
    max_tokens: int


@dataclass
class _GenCfg:
    abc: _Sampling = field(default_factory=lambda: _Sampling(4096))
    semantic: _Sampling = field(default_factory=lambda: _Sampling(9000))


class FakePipeline:
    def __init__(self, abc_tokens=20, sem_tokens=50, cancel_at=None):
        self.progress = False
        self.generation_config = _GenCfg()
        self.abc_tokens, self.sem_tokens, self.cancel_at = abc_tokens, sem_tokens, cancel_at
        self.calls = []

    def _tokens(self, label, n, cancelled, phase):
        with self._status(label, unit="tokens") as st:
            for i in range(n):
                if cancelled and cancelled():
                    raise InterruptedError(f"Cancelled during {phase}")
                if self.cancel_at == (phase, i):
                    self.trigger_cancel()
                st.advance()

    def plan(self, request=None, abc_sampling=None, cancelled=None, **kw):
        self.calls.append(("plan", request, abc_sampling))
        if request.abc:
            with self._status("Using provided score"):
                pass
            abc = request.abc
        else:
            with self._status("Loading model"):
                pass
            self._tokens("Planning score", self.abc_tokens, cancelled, "abc")
            abc = "X:1\nK:C\nCDEF|"
        return types.SimpleNamespace(request=request, abc=abc, truncated=False, timing={"seconds": 0.1})

    def generate_semantic(self, plan, sampling=None, cancelled=None, **kw):
        self.calls.append(("semantic", sampling))
        self._tokens("Generating song", self.sem_tokens, cancelled, "semantic")
        return types.SimpleNamespace(plan=plan, tokens=list(range(self.sem_tokens)), truncated=False, timing={})

    def synthesize(self, semantic, cancelled=None):
        with self._status("Synthesizing audio", unit="steps") as st:
            for i in range(4):
                if cancelled and cancelled():
                    raise InterruptedError("Cancelled during acoustic flow matching")
                st.update(i + 1, total=4)
        return [[0.0] * 64 for _ in range(10)]

    def decode(self, latents):
        with self._status("Loading audio decoder"):
            pass
        with self._status("Decoding audio", total=2, unit="chunks") as st:
            st.update(1, total=2)
            st.update(2, total=2)
        return [[0.0, 0.0]] * 48000  # 1 second stereo

    def effective_config(self, request, a=None, s=None):
        return {"cot": request.cot}


def install_fake_modules():
    yue2 = types.ModuleType("yue2")
    proto = types.ModuleType("yue2.protocol")
    proto.SongRequest = SongRequest
    yue2.protocol = proto
    yue2.YuE2Pipeline = FakePipeline
    sys.modules["yue2"] = yue2
    sys.modules["yue2.protocol"] = proto
    sf = types.ModuleType("soundfile")

    def write(path, audio, sr, subtype=None):
        Path(path).write_bytes(b"FAKEAUDIO" + str(len(audio)).encode())

    sf.write = write
    sys.modules["soundfile"] = sf


install_fake_modules()
import worker  # noqa: E402
import yue2_runner  # noqa: E402


def payload(**over):
    p = {
        "task_id": "t-123",
        "mode": "generate",
        "request": {
            "style": "City Pop, upbeat",
            "lyrics": "[Verse]\nla la",
            "cot": "full",
            "seed": 7,
            "abc": None,
            "cfg_scale": None,
        },
        "abc_sampling": None,
        "semantic_sampling": {"max_tokens": 100, "temperature": 0.9},
        "output_format": "flac",
        "output": {"bucket": "b", "prefix": "yue2/outputs/t-123"},
        "progress": {"bucket": "b", "key": "yue2/progress/t-123.json"},
        "cancel": {"bucket": "b", "key": "yue2/cancel/t-123"},
    }
    p.update(over)
    return p


class FakeS3:
    class _NotFound(Exception):
        response = {"Error": {"Code": "404"}}

    def __init__(self):
        self.objects = {}
        self.progress_docs = []

    def put_object(self, Bucket, Key, Body, ContentType=None):
        self.objects[(Bucket, Key)] = Body
        if Key.startswith("yue2/progress/"):
            self.progress_docs.append(json.loads(Body))

    def upload_file(self, path, bucket, key, ExtraArgs=None):
        self.objects[(bucket, key)] = Path(path).read_bytes()

    def head_object(self, Bucket, Key):
        if (Bucket, Key) not in self.objects:
            raise self._NotFound()
        return {}


PROGRESS_KEYS = {
    "task_id",
    "model",
    "status",
    "stage",
    "stage_label",
    "progress",
    "completed",
    "total",
    "unit",
    "tokens_per_second",
    "elapsed",
    "message",
    "updated_at",
}
RESULT_KEYS = {"task_id", "model", "mode", "status", "audio", "abc", "artifacts_prefix", "timing", "truncated", "error"}


class RunnerTests(unittest.TestCase):
    def setUp(self):
        self.s3 = FakeS3()
        self.tmp = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _reporter(self, task_id, storage):
        return yue2_runner.ProgressReporter(task_id, storage, interval=0, cancel_interval=0)

    def test_generate_s3(self):
        storage = yue2_runner.S3Storage(payload(), client=self.s3)
        pipe = FakePipeline()
        res = yue2_runner.run_job(pipe, payload(), storage, self._reporter("t-123", storage))
        self.assertEqual(set(res), RESULT_KEYS)
        self.assertEqual(res["status"], "succeeded", res["error"])
        self.assertEqual(res["audio"]["s3_uri"], "s3://b/yue2/outputs/t-123/audio.flac")
        self.assertEqual(res["audio"]["format"], "flac")
        self.assertEqual(res["audio"]["sample_rate"], 48000)
        self.assertAlmostEqual(res["audio"]["seconds"], 1.0)
        self.assertEqual(res["abc"], "X:1\nK:C\nCDEF|")
        self.assertEqual(res["artifacts_prefix"], "s3://b/yue2/outputs/t-123/")
        for name in ("audio.flac", "score.abc", "request.json", "config.json", "result.json"):
            self.assertIn(("b", f"yue2/outputs/t-123/{name}"), self.s3.objects)
        self.assertNotIn(("b", "yue2/outputs/t-123/semantic.npy"), self.s3.objects)
        # sampling overrides passed through and used for progress totals
        self.assertEqual(pipe.calls[1], ("semantic", {"max_tokens": 100, "temperature": 0.9}))
        self.assertFalse("_status" in pipe.__dict__)  # hook removed afterwards

        docs = self.s3.progress_docs
        self.assertTrue(docs)
        for d in docs:
            self.assertEqual(set(d), PROGRESS_KEYS)
            self.assertTrue(d["updated_at"].endswith("Z"))
            self.assertEqual(d["model"], "yue2")
        values = [d["progress"] for d in docs]
        self.assertEqual(values, sorted(values), "overall progress must be monotonic")
        stages = [d["stage"] for d in docs]
        for s in ("loading", "planning", "semantic", "synthesizing", "decoding", "uploading", "done"):
            self.assertIn(s, stages)
        self.assertEqual(docs[-1]["status"], "succeeded")
        self.assertEqual(docs[-1]["progress"], 1.0)
        sem = [d for d in docs if d["stage"] == "semantic" and d["completed"] > 0]
        self.assertEqual(sem[-1]["total"], 100)
        self.assertEqual(sem[-1]["unit"], "tokens")
        self.assertLessEqual(sem[-1]["progress"], 0.75)
        self.assertGreaterEqual(min(d["progress"] for d in sem), 0.25)

    def test_plan_mode(self):
        p = payload(mode="plan")
        storage = yue2_runner.S3Storage(p, client=self.s3)
        pipe = FakePipeline()
        res = yue2_runner.run_job(pipe, p, storage, self._reporter("t-123", storage))
        self.assertEqual(res["status"], "succeeded")
        self.assertIsNone(res["audio"])
        self.assertEqual(res["abc"], "X:1\nK:C\nCDEF|")
        self.assertIn(("b", "yue2/outputs/t-123/score.abc"), self.s3.objects)
        self.assertEqual([c[0] for c in pipe.calls], ["plan"])

    def test_provided_abc(self):
        p = payload(mode="plan")
        p["request"]["abc"] = "X:1\nK:G\nGABc|"
        p["request"]["cot"] = "melody"
        storage = yue2_runner.S3Storage(p, client=self.s3)
        res = yue2_runner.run_job(FakePipeline(), p, storage, self._reporter("t-123", storage))
        self.assertEqual(res["abc"], "X:1\nK:G\nGABc|")

    def test_cancel_via_s3_object(self):
        storage = yue2_runner.S3Storage(payload(), client=self.s3)
        pipe = FakePipeline(cancel_at=("semantic", 10))
        pipe.trigger_cancel = lambda: self.s3.put_object(Bucket="b", Key="yue2/cancel/t-123", Body=b"1")
        res = yue2_runner.run_job(pipe, payload(), storage, self._reporter("t-123", storage))
        self.assertEqual(res["status"], "cancelled")
        self.assertIn("Cancelled", res["error"])
        self.assertIsNone(res["audio"])
        self.assertEqual(self.s3.progress_docs[-1]["status"], "cancelled")
        self.assertNotIn(("b", "yue2/outputs/t-123/audio.flac"), self.s3.objects)

    def test_invalid_payload(self):
        p = payload(output_format="ogg")
        storage = yue2_runner.S3Storage(p, client=self.s3)
        res = yue2_runner.run_job(FakePipeline(), p, storage, self._reporter("t-123", storage))
        self.assertEqual(res["status"], "failed")
        self.assertIn("output_format", res["error"])
        self.assertEqual(self.s3.progress_docs[-1]["status"], "failed")

    def test_mp3_fallback_without_ffmpeg(self):
        p = payload(output_format="mp3")
        storage = yue2_runner.S3Storage(p, client=self.s3)
        orig = yue2_runner.shutil.which
        yue2_runner.shutil.which = lambda name: None
        try:
            res = yue2_runner.run_job(FakePipeline(), p, storage, self._reporter("t-123", storage))
        finally:
            yue2_runner.shutil.which = orig
        self.assertEqual(res["status"], "succeeded")
        self.assertEqual(res["audio"]["format"], "flac")

    def test_local_worker(self):
        out_dir = Path(self.tmp) / "out"
        pfile = Path(self.tmp) / "job.json"
        pfile.write_text(json.dumps(payload()), encoding="utf-8")
        lines = []
        orig_emit = worker.emit
        worker.emit = lambda doc: lines.append(json.loads(json.dumps(doc)))
        try:
            code = worker.main(["--payload", str(pfile), "--out-dir", str(out_dir)], pipe=FakePipeline())
        finally:
            worker.emit = orig_emit
        self.assertEqual(code, 0)
        self.assertEqual(lines[-1]["type"], "result")
        result = lines[-1]
        self.assertEqual(result["status"], "succeeded")
        self.assertEqual(result["audio"]["path"], str((out_dir / "audio.flac").resolve()))
        self.assertTrue((out_dir / "audio.flac").exists())
        self.assertTrue((out_dir / "score.abc").exists())
        self.assertTrue((out_dir / "result.json").exists())
        self.assertTrue(all(line["type"] == "progress" for line in lines[:-1]))
        self.assertTrue(any(line["stage"] == "semantic" for line in lines[:-1]))

    def test_local_cancel_file(self):
        out_dir = Path(self.tmp) / "out2"
        storage = yue2_runner.LocalStorage(out_dir)
        pipe = FakePipeline(cancel_at=("abc", 3))
        pipe.trigger_cancel = lambda: (out_dir / "CANCEL").write_text("1")
        res = yue2_runner.run_job(pipe, payload(), storage, self._reporter("t-123", storage))
        self.assertEqual(res["status"], "cancelled")

    def test_local_cancel_event(self):
        ev = threading.Event()
        storage = yue2_runner.LocalStorage(Path(self.tmp) / "out3", cancel_event=ev)
        pipe = FakePipeline(cancel_at=("semantic", 1))
        pipe.trigger_cancel = ev.set
        res = yue2_runner.run_job(pipe, payload(), storage, self._reporter("t-123", storage))
        self.assertEqual(res["status"], "cancelled")


class HandlerTests(unittest.TestCase):
    def test_inference_handler(self):
        import inference

        s3 = FakeS3()
        orig = yue2_runner.S3Storage
        yue2_runner.S3Storage = lambda data: orig(data, client=s3)
        try:
            data = inference.input_fn(json.dumps(payload()).encode(), "application/json")
            res = inference.predict_fn(data, FakePipeline())
            body = json.loads(inference.output_fn(res))
        finally:
            yue2_runner.S3Storage = orig
        self.assertEqual(body["status"], "succeeded")
        self.assertEqual(set(body), RESULT_KEYS)

    def test_handler_missing_bucket(self):
        import inference

        p = payload()
        p["output"] = {}
        res = inference.predict_fn(p, FakePipeline())
        self.assertEqual(res["status"], "failed")


class DeployTests(unittest.TestCase):
    def test_hf_token_resolution_and_image(self):
        sys.path.insert(0, str(HERE.parent))
        sys.modules.setdefault("boto3", types.ModuleType("boto3"))
        import deploy_yue2 as deploy

        # HF token is never taken from argv: env HF_TOKEN > $HF_HOME/token
        self.assertNotIn("--hf-token", deploy.dc.add_common_args.__code__.co_consts)
        tmp = tempfile.mkdtemp()
        old = {k: os.environ.get(k) for k in ("HF_TOKEN", "HF_HOME")}
        try:
            os.environ.pop("HF_TOKEN", None)
            os.environ["HF_HOME"] = tmp
            self.assertEqual(deploy.dc.resolve_hf_token(), (None, None))
            Path(tmp, "token").write_text("filetok\n")
            self.assertEqual(deploy.dc.resolve_hf_token()[0], "filetok")
            os.environ["HF_TOKEN"] = "envtok"
            self.assertEqual(deploy.dc.resolve_hf_token(), ("envtok", "env HF_TOKEN"))
        finally:
            for k, v in old.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v
            shutil.rmtree(tmp, ignore_errors=True)
        self.assertTrue(
            deploy.default_image_uri("us-west-2").startswith("763104351884.dkr.ecr.us-west-2.amazonaws.com/")
        )
        self.assertIn("amazonaws.com.cn", deploy.default_image_uri("cn-north-1"))


if __name__ == "__main__":
    unittest.main()
