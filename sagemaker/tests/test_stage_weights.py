"""infra/stage_weights.py with fake boto3 session + fake Hugging Face API (no network, no AWS)."""

import io
import json
import os
import sys
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

HERE = Path(__file__).resolve().parent
for p in (HERE.parent / "common", HERE.parent / "infra", HERE.parent):
    sys.path.insert(0, str(p))
import cli_contract as cli  # noqa: E402
import stage_weights as sw  # noqa: E402

FAKE_TOKEN = "hf_FAKE_TOKEN_FOR_TESTS_ONLY"

REPOS = {
    "Tongyi-MAI/Z-Image-Turbo": [
        "model_index.json",
        "transformer/a.safetensors",
        "text_encoder/b.safetensors",
        "assets/x.png",
        "README.md",
    ],
    "QuantStack/Wan2.2-T2V-A14B-GGUF": [
        "Wan2.2-T2V-A14B-HighNoise-Q8_0.gguf",
        "Wan2.2-T2V-A14B-LowNoise-Q8_0.gguf",
        "HighNoise/Wan2.2-T2V-A14B-HighNoise-Q4_K_M.gguf",
    ],
    "QuantStack/Wan2.2-I2V-A14B-GGUF": ["Wan2.2-I2V-A14B-HighNoise-Q8_0.gguf", "Wan2.2-I2V-A14B-LowNoise-Q8_0.gguf"],
    "city96/umt5-xxl-encoder-gguf": ["umt5-xxl-encoder-Q8_0.gguf", "umt5-xxl-encoder-Q4_K_M.gguf"],
    "Comfy-Org/Wan_2.1_ComfyUI_repackaged": [
        "split_files/vae/wan_2.1_vae.safetensors",
        "split_files/vae/other.safetensors",
    ],
    "Wan-AI/Wan2.1-I2V-14B-480P": [
        "config.json",
        "diffusion_pytorch_model.safetensors",
        "assets/a.png",
        "examples/i2v.jpg",
        "README.md",
    ],
    "TencentGameMate/chinese-wav2vec2-base": [
        "config.json",
        "pytorch_model.bin",
        "chinese-wav2vec2-base-fairseq-ckpt.pt",
    ],
    "MeiGen-AI/InfiniteTalk": ["single/infinitetalk.safetensors", "multi/infinitetalk.safetensors"],
    "example/gated-model": ["model_index.json", "variants/fp8/x.safetensors", "transformer/t.safetensors"],
}


def fake_hf_get(url, token):
    repo = url.split("/api/models/")[1].split("/revision/")[0]
    if repo == "example/gated-model" and token != "granted":
        raise sw.StageError(f"Hugging Face API 403 for {repo}")
    return {"sha": f"sha-{repo.split('/')[-1]}", "siblings": [{"rfilename": f, "size": 1000} for f in REPOS[repo]]}


class Fake:
    def __init__(self, store, calls):
        self.store, self.calls = store, calls

    def __getattr__(self, name):
        def f(**kw):
            self.calls.append((name, kw))
            if name == "get_caller_identity":
                return {"Account": "123456789012"}
            if name == "get_object":
                if kw["Key"] not in self.store:
                    raise type("NoSuchKey", (Exception,), {"response": {"Error": {"Code": "NoSuchKey"}}})()
                return {"Body": io.BytesIO(self.store[kw["Key"]])}
            if name == "put_object":
                self.store[kw["Key"]] = kw["Body"]
                return {}
            if name == "list_objects_v2":
                keys = sorted(k for k in self.store if k.startswith(kw["Prefix"]))[: kw.get("MaxKeys", 1000)]
                return {
                    "Contents": [{"Key": k, "Size": len(self.store[k])} for k in keys],
                    "KeyCount": len(keys),
                    "IsTruncated": False,
                }
            if name == "delete_objects":
                for o in kw["Delete"]["Objects"]:
                    self.store.pop(o["Key"], None)
                return {}
            if name == "get_role":
                raise type("NoSuchEntity", (Exception,), {"response": {"Error": {"Code": "NoSuchEntity"}}})()
            if name == "create_role":
                return {"Role": {"Arn": "arn:aws:iam::123456789012:role/" + kw["RoleName"]}}
            if name == "get_role_policy":
                raise Exception("none")
            if name == "batch_get_projects":
                return {"projects": []}
            if name == "start_build":
                return {"build": {"id": "kiloframe-stage-weights:abc"}}
            if name == "batch_get_builds":
                # simulate the worker writing the marker on success
                for k in list(self.store):
                    if k.endswith("plan.json"):
                        plan = json.loads(self.store[k])
                        self.store[plan["dest_prefix"] + sw.MARKER] = json.dumps({"repos": plan["repos"]}).encode()
                return {"builds": [{"buildStatus": "SUCCEEDED", "currentPhase": "COMPLETED"}]}
            return {}

        return f


class FakeSession:
    region_name = "us-west-2"

    def __init__(self):
        self.store, self.calls = {}, []

    def client(self, name):
        return Fake(self.store, self.calls)


def run(argv, session, token=FAKE_TOKEN):
    cli.SESSION_FACTORY = lambda profile=None, region=None: session
    cli.SLEEP = lambda s: None
    sw.HF_GET = globals()["fake_hf_get"]
    os.environ.pop("HF_HOME", None)
    if token:
        os.environ["HF_TOKEN"] = token
    else:
        os.environ.pop("HF_TOKEN", None)
        os.environ["HF_HOME"] = "/nonexistent-muse-test"
    out, err = io.StringIO(), io.StringIO()
    with redirect_stdout(out), redirect_stderr(err):
        code = cli.run(sw.main, argv)
    return code, out.getvalue().strip().splitlines()[-1], err.getvalue()


class PlanTests(unittest.TestCase):
    def setUp(self):
        sw.HF_GET = fake_hf_get

    def test_subdirs_and_patterns(self):
        dests = [f["dest"] for f in sw.build_plan("infinitetalk", "main", None)["files"]]
        self.assertIn("Wan2.1-I2V-14B-480P/diffusion_pytorch_model.safetensors", dests)
        self.assertIn("chinese-wav2vec2-base/pytorch_model.bin", dests)
        self.assertIn("InfiniteTalk/single/infinitetalk.safetensors", dests)
        self.assertFalse(
            any("/assets/" in d or "/examples/" in d or d.endswith((".md", "fairseq-ckpt.pt")) for d in dests)
        )
        self.assertNotIn("InfiniteTalk/multi/infinitetalk.safetensors", dests)

    def test_exact_files_are_flattened_by_basename(self):
        dests = [f["dest"] for f in sw.build_plan("wan22-a14b-q8", "main", None)["files"]]
        self.assertIn("Wan2.2-T2V-A14B-HighNoise-Q8_0.gguf", dests)
        self.assertIn("umt5-xxl-encoder-Q8_0.gguf", dests)
        self.assertIn("wan_2.1_vae.safetensors", dests)  # flat, resolved by basename
        self.assertNotIn("umt5-xxl-encoder-Q4_K_M.gguf", dests)
        self.assertEqual(len(dests), 6)

    def test_image_ignores_readme_and_assets(self):
        dests = [f["dest"] for f in sw.build_plan("zimage", "main", None)["files"]]
        self.assertEqual(sorted(dests), ["model_index.json", "text_encoder/b.safetensors", "transformer/a.safetensors"])


class StageTests(unittest.TestCase):
    def test_destination_layout_token_to_ssm_and_parameter_store(self):
        s = FakeSession()
        code, last, err = run(["--region", "us-west-2", "--key", "zimage"], s)
        self.assertEqual(code, 0, last)
        r = json.loads(last[len("MUSE_RESULT ") :])
        self.assertEqual(r["weights_s3_uri"], "s3://sagemaker-us-west-2-123456789012/image/weights/zimage/")
        self.assertFalse(r["skipped"])
        ssm = [kw for n, kw in s.calls if n == "put_parameter"][0]
        self.assertEqual((ssm["Name"], ssm["Type"]), ("/kiloframe/hf-token", "SecureString"))
        env = [kw for n, kw in s.calls if n == "start_build"][0]["environmentVariablesOverride"]
        tok = [e for e in env if e["name"] == "HF_TOKEN"][0]
        self.assertEqual((tok["type"], tok["value"]), ("PARAMETER_STORE", "/kiloframe/hf-token"))
        # the token value never appears in logs, stdout, build env or uploaded objects
        self.assertNotIn(FAKE_TOKEN, err + last + json.dumps(env))
        self.assertFalse(
            any(FAKE_TOKEN.encode() in (v if isinstance(v, bytes) else str(v).encode()) for v in s.store.values())
        )
        project = [kw for n, kw in s.calls if n == "create_project"][0]
        self.assertEqual(project["environment"]["computeType"], "BUILD_GENERAL1_LARGE")
        self.assertNotIn("environmentVariables", project["environment"])

    def test_staging_role_scoped_to_weights_prefix(self):
        s = FakeSession()
        run(["--region", "us-west-2", "--key", "zimage"], s)
        doc = json.loads([kw for n, kw in s.calls if n == "put_role_policy"][0]["PolicyDocument"])
        st = {x["Sid"]: x for x in doc["Statement"]}
        self.assertEqual(
            st["WeightsWrite"]["Resource"], "arn:aws:s3:::sagemaker-us-west-2-123456789012/image/weights/*"
        )
        self.assertTrue(st["HfToken"]["Resource"].endswith("parameter/kiloframe/hf-token"))

    def test_marker_with_same_revisions_skips(self):
        s = FakeSession()
        plan = sw.build_plan("zimage", "main", None)
        s.store["image/weights/zimage/" + sw.MARKER] = json.dumps({"repos": plan["repos"]}).encode()
        code, last, _ = run(["--region", "us-west-2", "--key", "zimage"], s)
        self.assertEqual(code, 0)
        self.assertTrue(json.loads(last[len("MUSE_RESULT ") :])["skipped"])
        self.assertFalse(any(n == "start_build" for n, _ in s.calls))

    def test_force_restages(self):
        s = FakeSession()
        plan = sw.build_plan("zimage", "main", None)
        s.store["image/weights/zimage/" + sw.MARKER] = json.dumps({"repos": plan["repos"]}).encode()
        code, last, _ = run(["--region", "us-west-2", "--key", "zimage", "--force"], s)
        self.assertEqual(code, 0)
        self.assertTrue(any(n == "start_build" for n, _ in s.calls))

    def test_hf_unreachable_reuses_complete_copy(self):
        import urllib.error

        def offline(url, token):
            raise urllib.error.URLError(OSError(65, "No route to host"))

        s = FakeSession()
        s.store["video/weights/wan22-a14b-q8/" + sw.MARKER] = json.dumps(
            {"repos": [{"repo": "QuantStack/Wan2.2-T2V-A14B-GGUF", "revision": "abc"}], "bytes": 5, "files": 4}
        ).encode()
        orig = fake_hf_get
        try:
            globals()["fake_hf_get"] = offline
            code, last, err = run(["--region", "us-west-2", "--key", "wan22-a14b-q8"], s)
        finally:
            globals()["fake_hf_get"] = orig
            sw.HF_GET = orig
        self.assertEqual(code, 0, err)
        res = json.loads(last[len("MUSE_RESULT ") :])
        self.assertTrue(res["skipped"] and res["offline"])
        self.assertTrue(res["weights_s3_uri"].endswith("/video/weights/wan22-a14b-q8/"))
        self.assertNotIn("legacy_prefix", res)
        self.assertIn("unreachable", err)
        self.assertFalse(any(n == "start_build" for n, _ in s.calls))

    def test_hf_unreachable_without_copy_fails(self):
        import urllib.error

        def offline(url, token):
            raise urllib.error.URLError(OSError(65, "No route to host"))

        orig = fake_hf_get
        try:
            globals()["fake_hf_get"] = offline
            code, _, _ = run(["--region", "us-west-2", "--key", "wan22-a14b-q8"], FakeSession())
        finally:
            globals()["fake_hf_get"] = orig
            sw.HF_GET = orig
        self.assertEqual(code, 1)

    def test_gated_repo_error_carries_hint_from_spec_file(self):
        import tempfile

        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            json.dump(
                {
                    "prefix": "image",
                    "gatedHint": "Accept the licence on the model page",
                    "sources": [{"repo": "example/gated-model", "ignore": ["variants/*"]}],
                },
                f,
            )
        try:
            code, last, _ = run(["--region", "us-west-2", "--key", "gated-model", "--spec-file", f.name], FakeSession())
        finally:
            os.unlink(f.name)
        self.assertEqual(code, 1)
        err = json.loads(last[len("MUSE_ERROR ") :])
        self.assertIn("Accept the licence", err["hint"])

    def test_spec_file_patterns_apply(self):
        spec = {"prefix": "image", "sources": [{"repo": "example/gated-model", "subdir": "", "ignore": ["variants/*"]}]}
        dests = [f["dest"] for f in sw.build_plan("gated-model", "main", "granted", spec)["files"]]
        self.assertEqual(sorted(dests), ["model_index.json", "transformer/t.safetensors"])

    def test_dry_run_makes_no_writes(self):
        s = FakeSession()
        code, last, _ = run(["--region", "us-west-2", "--key", "wan22-a14b-q8", "--dry-run"], s)
        self.assertEqual(code, 0)
        writes = {"put_object", "put_parameter", "create_role", "put_role_policy", "create_project", "start_build"}
        self.assertFalse(any(n in writes for n, _ in s.calls))

    def test_no_token_means_no_ssm(self):
        s = FakeSession()
        code, _, _ = run(["--region", "us-west-2", "--key", "zimage"], s, token=None)
        self.assertFalse(any(n == "put_parameter" for n, _ in s.calls))


REPOS["someone/my-sdxl"] = ["model_index.json", "unet/u.safetensors", "unet/u.bin", "assets/a.png", "README.md"]


class CustomListDeleteTests(unittest.TestCase):
    def test_custom_key_destination_and_patterns(self):
        s = FakeSession()
        code, last, _ = run(
            [
                "--region",
                "us-west-2",
                "--key",
                "custom-my-sdxl",
                "--repo",
                "someone/my-sdxl",
                "--module",
                "image",
                "--allow-patterns",
                "*.json,*.safetensors",
                "--dry-run",
            ],
            s,
        )
        self.assertEqual(code, 0, last)
        r = json.loads(last[len("MUSE_RESULT ") :])
        self.assertEqual(r["weights_s3_uri"], "s3://sagemaker-us-west-2-123456789012/image/weights/custom-my-sdxl/")
        self.assertEqual((r["files"], r["module"]), (2, "image"))

    def test_custom_key_music_prefix_and_validation(self):
        code, last, _ = run(
            [
                "--region",
                "us-west-2",
                "--key",
                "custom-x",
                "--repo",
                "someone/my-sdxl",
                "--module",
                "music",
                "--dry-run",
            ],
            FakeSession(),
        )
        self.assertIn("/music/weights/custom-x/", last)
        code, last, _ = run(["--region", "us-west-2", "--key", "custom-x"], FakeSession())
        self.assertEqual(code, 1)
        code, last, _ = run(
            ["--region", "us-west-2", "--key", "Bad_Key", "--repo", "a/b", "--module", "image"], FakeSession()
        )
        self.assertEqual(code, 1)

    def test_list_complete_and_partial(self):
        s = FakeSession()
        s.store["image/weights/zimage/a.safetensors"] = b"x" * 10
        s.store["image/weights/zimage/" + sw.MARKER] = json.dumps(
            {"repos": [{"repo": "Tongyi-MAI/Z-Image-Turbo"}], "created": "2026-11-02T00:00:00Z"}
        ).encode()
        s.store["h3/weights/wan22-a14b-q8/part.gguf"] = b"y" * 5  # pre-rename prefix: still listed
        s.store["h3/weights/_staging/wan22-a14b-q8/plan.json"] = b"{}"
        s.store["video/weights/infinitetalk/" + sw.MARKER] = b"{}"
        s.store["yue2/weights/custom-song/" + sw.MARKER] = json.dumps({"repos": []}).encode()
        code, last, _ = run(["--region", "us-west-2", "--list"], s)
        items = {i["key"]: i for i in json.loads(last[len("MUSE_RESULT ") :])["items"]}
        self.assertEqual(set(items), {"zimage", "wan22-a14b-q8", "infinitetalk", "custom-song"})
        self.assertEqual(items["custom-song"]["module"], "music")
        self.assertTrue(items["custom-song"]["s3_uri"].endswith("/yue2/weights/custom-song/"))
        self.assertEqual(items["infinitetalk"]["module"], "video")
        self.assertTrue(items["zimage"]["complete"])
        self.assertEqual(items["zimage"]["created"], "2026-11-02T00:00:00Z")
        self.assertEqual(
            (items["wan22-a14b-q8"]["complete"], items["wan22-a14b-q8"]["module"], items["wan22-a14b-q8"]["bytes"]),
            (False, "video", 5),
        )
        self.assertFalse(any(n in ("put_object", "delete_objects") for n, _ in s.calls))

    def test_delete_plan_then_yes(self):
        s = FakeSession()
        s.store["image/weights/custom-my-sdxl/a"] = b"x" * 7
        s.store["image/weights/custom-my-sdxl/" + sw.MARKER] = b"{}"
        s.store["image/weights/_staging/custom-my-sdxl/plan.json"] = b"{}"
        s.store["image/weights/zimage/keep"] = b"k"
        code, last, _ = run(["--region", "us-west-2", "--delete", "--key", "custom-my-sdxl"], s)
        plan = json.loads(last[len("MUSE_RESULT ") :])["plan"]
        self.assertEqual(plan["objects"], 3)
        self.assertIn("image/weights/custom-my-sdxl/a", s.store)
        code, last, _ = run(["--region", "us-west-2", "--delete", "--key", "custom-my-sdxl", "--yes"], s)
        r = json.loads(last[len("MUSE_RESULT ") :])
        self.assertEqual((r["deleted_objects"], r["bytes"]), (3, 7 + 2 + 2))
        self.assertEqual(sorted(s.store), ["image/weights/zimage/keep"])


class SpecFileTests(unittest.TestCase):
    """Custom models from the user's model config: weights list passed as --spec-file."""

    def _write(self, data):
        import json
        import tempfile

        f = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
        json.dump(data, f)
        f.close()
        return f.name

    def test_spec_file_is_normalized(self):
        path = self._write(
            {
                "prefix": "video",
                "sources": [
                    {"repo": "QuantStack/Wan2.2-T2V-A14B-GGUF", "revision": "a" * 40, "files": ["x-Q4_K_M.gguf"]},
                    {"repo": "city96/umt5-xxl-encoder-gguf", "subdir": "t5", "allow": ["*.gguf"]},
                ],
            }
        )
        spec = sw.load_spec_file(path, "wan22-a14b-q4km")
        self.assertEqual(spec["prefix"], "video")
        # pre-rename prefixes (legacy model configs) map to the module's new prefix
        self.assertEqual(
            sw.load_spec_file(self._write({"prefix": "h3", "sources": [{"repo": "a/b"}]}), "clip")["prefix"], "video"
        )
        self.assertEqual(
            sw.load_spec_file(self._write({"prefix": "yue2", "sources": [{"repo": "a/b"}]}), "song")["prefix"], "music"
        )
        self.assertEqual(spec["sources"][0]["revision"], "a" * 40)
        self.assertEqual(spec["sources"][1]["subdir"], "t5/")
        self.assertEqual(spec["sources"][1]["allow"], ["*.gguf"])

    def test_spec_file_rejects_bad_input(self):
        good = {"prefix": "video", "sources": [{"repo": "a/b"}]}
        for key in ("wan22-a14b-q8", "Bad_Key", ""):  # built-in key / bad characters
            with self.assertRaises(sw.cli.UsageError, msg=key):
                sw.load_spec_file(self._write(good), key)
        for bad in (
            {"prefix": "nope", "sources": [{"repo": "a/b"}]},
            {"prefix": "video", "sources": []},
            {"prefix": "video", "sources": [{"subdir": "x"}]},
            {"prefix": "video", "sources": [{"repo": "a/b", "subdir": "../x"}]},
        ):
            with self.assertRaises(sw.cli.UsageError, msg=str(bad)):
                sw.load_spec_file(self._write(bad), "custom-model")


def wan_marker(revisions=None):
    plan = sw.build_plan("wan22-a14b-q8", "main", None)
    repos = [dict(r, revision=revisions or r["revision"]) for r in plan["repos"]]
    return json.dumps({"repos": repos, "bytes": 123, "files": 6}).encode()


class LegacyPrefixReuseTests(unittest.TestCase):
    """Weights staged before the rename (h3/ for video, yue2/ for music) are reused instead of copied again."""

    def setUp(self):
        sw.HF_GET = fake_hf_get

    def result(self, last):
        return json.loads(last[len("MUSE_RESULT ") :])

    def test_same_revisions_under_legacy_prefix_are_reused(self):
        s = FakeSession()
        s.store["h3/weights/wan22-a14b-q8/" + sw.MARKER] = wan_marker()
        code, last, err = run(["--region", "us-west-2", "--key", "wan22-a14b-q8"], s)
        self.assertEqual(code, 0, err)
        r = self.result(last)
        self.assertEqual(r["weights_s3_uri"], "s3://sagemaker-us-west-2-123456789012/h3/weights/wan22-a14b-q8/")
        self.assertEqual((r["skipped"], r["legacy_prefix"], r["module"], r["build_id"]), (True, "h3", "video", None))
        self.assertIn("pre-rename prefix h3/", err)
        self.assertFalse(any(n in ("start_build", "put_object", "put_role_policy") for n, _ in s.calls))

    def test_new_prefix_wins_over_legacy(self):
        s = FakeSession()
        s.store["h3/weights/wan22-a14b-q8/" + sw.MARKER] = wan_marker()
        s.store["video/weights/wan22-a14b-q8/" + sw.MARKER] = wan_marker()
        r = self.result(run(["--region", "us-west-2", "--key", "wan22-a14b-q8"], s)[1])
        self.assertTrue(r["weights_s3_uri"].endswith("/video/weights/wan22-a14b-q8/"))
        self.assertNotIn("legacy_prefix", r)

    def test_different_revisions_restage_under_new_prefix(self):
        s = FakeSession()
        s.store["h3/weights/wan22-a14b-q8/" + sw.MARKER] = wan_marker(revisions="old-sha")
        code, last, err = run(["--region", "us-west-2", "--key", "wan22-a14b-q8"], s)
        self.assertEqual(code, 0, err)
        r = self.result(last)
        self.assertEqual((r["weights_s3_uri"].endswith("/video/weights/wan22-a14b-q8/"), r["skipped"]), (True, False))
        self.assertTrue(any(n == "start_build" for n, _ in s.calls))
        self.assertIn("video/weights/wan22-a14b-q8/" + sw.MARKER, s.store)

    def test_partial_legacy_copy_is_not_reused(self):
        s = FakeSession()
        s.store["h3/weights/wan22-a14b-q8/part.gguf"] = b"x"
        r = self.result(run(["--region", "us-west-2", "--key", "wan22-a14b-q8", "--dry-run"], s)[1])
        self.assertEqual((r["skipped"], r.get("dry_run")), (False, True))
        self.assertTrue(r["weights_s3_uri"].endswith("/video/weights/wan22-a14b-q8/"))

    def test_force_ignores_legacy_copy(self):
        s = FakeSession()
        s.store["h3/weights/wan22-a14b-q8/" + sw.MARKER] = wan_marker()
        r = self.result(run(["--region", "us-west-2", "--key", "wan22-a14b-q8", "--force"], s)[1])
        self.assertFalse(r["skipped"])
        self.assertTrue(r["weights_s3_uri"].endswith("/video/weights/wan22-a14b-q8/"))

    def test_music_spec_file_reuses_legacy_copy(self):
        import tempfile

        spec = {"prefix": "yue2", "sources": [{"repo": "someone/my-sdxl"}]}
        plan = sw.build_plan("custom-song", "main", None, sw.load_spec_file(self._spec(spec), "custom-song"))
        s = FakeSession()
        s.store["yue2/weights/custom-song/" + sw.MARKER] = json.dumps({"repos": plan["repos"]}).encode()
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            json.dump(spec, f)
        try:
            code, last, err = run(["--region", "us-west-2", "--key", "custom-song", "--spec-file", f.name], s)
        finally:
            os.unlink(f.name)
        self.assertEqual(code, 0, err)
        r = self.result(last)
        self.assertEqual(
            (r["weights_s3_uri"], r["legacy_prefix"], r["module"]),
            ("s3://sagemaker-us-west-2-123456789012/yue2/weights/custom-song/", "yue2", "music"),
        )

    def _spec(self, data):
        import tempfile

        f = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
        json.dump(data, f)
        f.close()
        self.addCleanup(os.unlink, f.name)
        return f.name

    def test_offline_falls_back_to_legacy_copy(self):
        import urllib.error

        def offline(url, token):
            raise urllib.error.URLError(OSError(65, "No route to host"))

        s = FakeSession()
        s.store["h3/weights/wan22-a14b-q8/" + sw.MARKER] = wan_marker()
        orig = fake_hf_get
        try:
            globals()["fake_hf_get"] = offline
            code, last, err = run(["--region", "us-west-2", "--key", "wan22-a14b-q8"], s)
        finally:
            globals()["fake_hf_get"] = orig
            sw.HF_GET = orig
        self.assertEqual(code, 0, err)
        r = self.result(last)
        self.assertTrue(r["offline"] and r["skipped"])
        self.assertEqual((r["legacy_prefix"], r["weights_s3_uri"].endswith("/h3/weights/wan22-a14b-q8/")), ("h3", True))

    def test_delete_and_find_prefix_see_legacy_copy(self):
        s = FakeSession()
        s.store["h3/weights/wan22-a14b-q8/a.gguf"] = b"x" * 4
        s.store["h3/weights/wan22-a14b-q8/" + sw.MARKER] = b"{}"
        s.store["video/weights/infinitetalk/keep"] = b"k"
        r = self.result(run(["--region", "us-west-2", "--delete", "--key", "wan22-a14b-q8"], s)[1])
        self.assertTrue(r["plan"]["s3_uri"].endswith("/h3/weights/wan22-a14b-q8/"))
        self.assertEqual(r["plan"]["objects"], 2)
        run(["--region", "us-west-2", "--delete", "--key", "wan22-a14b-q8", "--yes"], s)
        self.assertEqual(sorted(s.store), ["video/weights/infinitetalk/keep"])
        # nothing staged anywhere: built-in keys fall back to the new prefix, unknown keys are an error
        self.assertEqual(sw.find_prefix(Fake({}, []), "b", "wan22-a14b-q8"), "video")
        with self.assertRaises(sw.StageError):
            sw.find_prefix(Fake({}, []), "b", "custom-none")

    def test_prefix_maps(self):
        self.assertEqual(sw.MODULE_PREFIX, {"image": "image", "video": "video", "music": "music"})
        self.assertEqual(sw.PREFIX_MODULE["h3"], "video")
        self.assertEqual(sw.PREFIX_MODULE["yue2"], "music")
        self.assertEqual({k["prefix"] for k in sw.KEYS.values()}, {"image", "video", "music"})


class PinnedRevisionTests(unittest.TestCase):
    def test_every_builtin_source_is_pinned_to_a_commit(self):
        import re as _re

        for key, spec in sw.KEYS.items():
            for src in spec["sources"]:
                self.assertRegex(src.get("revision", ""), _re.compile(r"^[0-9a-f]{40}$"), f"{key}: {src['repo']}")


if __name__ == "__main__":
    unittest.main(verbosity=1)
