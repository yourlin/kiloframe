"""Digital-human image (InfiniteTalk): request validation, CLI, SDPA shim, wiring — no GPU needed."""

import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
for p in (ROOT / "avatar", ROOT / "video", ROOT / "common", ROOT / "infra", ROOT):
    sys.path.insert(0, str(p))
import runner  # noqa: E402


class AvatarTests(unittest.TestCase):
    def test_validate(self):
        r = runner.validate({"input": {"uri": "s3://b/p.png"}, "audio": {"uri": "s3://b/v.wav"}})
        self.assertEqual((r["resolution"], r["steps"], r["seed"]), (480, 20, 42))
        self.assertTrue(r["prompt"])
        self.assertEqual(
            runner.validate({"input": {"uri": "a"}, "audio": {"uri": "b"}, "resolution": 1080})["resolution"], 720
        )
        with self.assertRaises(ValueError):
            runner.validate({"input": {"uri": "a"}})

    def test_cli(self):
        w = {"ckpt": "/m/Wan", "wav2vec": "/m/w2v", "infinitetalk": "/m/it.safetensors"}
        cmd = runner.build_cmd(w, "in.json", "/tmp/out", {"resolution": 720, "steps": 20, "seed": 3}, 300)  # nosec B108 - path string passed to a command builder under test; no file is created
        self.assertIn("attn_shim.install()", cmd[2])
        for flag, val in (
            ("--size", "infinitetalk-720"),
            ("--mode", "streaming"),
            ("--max_frame_num", "300"),
            ("--base_seed", "3"),
            ("--infinitetalk_dir", "/m/it.safetensors"),
            ("--save_file", "/tmp/out"),
        ):  # nosec B108 - path string passed to a command builder under test; no file is created
            self.assertEqual(cmd[cmd.index(flag) + 1], val)

    def test_memory_flags_follow_gpu_size(self):
        import os

        os.environ.pop("AVATAR_MEMORY", None)
        self.assertEqual(runner.memory_flags(95.0), [])  # g7e 96 GB: full speed, unchanged behaviour
        self.assertEqual(runner.memory_flags(None), [])
        self.assertEqual(runner.memory_flags(44.4), ["--offload_model", "True"])
        self.assertEqual(runner.memory_flags(31.4), ["--offload_model", "True", "--num_persistent_param_in_dit", "0"])
        os.environ["AVATAR_MEMORY"] = "full"
        try:
            self.assertEqual(runner.memory_flags(31.4), [])
        finally:
            os.environ.pop("AVATAR_MEMORY")
        w = {"ckpt": "/m/Wan", "wav2vec": "/m/w2v", "infinitetalk": "/m/it.safetensors"}
        cmd = runner.build_cmd(w, "in.json", "/tmp/out", {"resolution": 480, "steps": 20, "seed": 3}, 81, 31.4)  # nosec B108 - path string passed to a command builder under test; no file is created
        self.assertEqual(cmd[cmd.index("--num_persistent_param_in_dit") + 1], "0")
        self.assertNotIn("--t5_cpu", cmd)  # buggy upstream path, see memory_flags

    def test_wav2vec2_eager_patch(self):
        src = (ROOT / "avatar" / "attn_shim.py").read_text()
        self.assertIn('kwargs.setdefault("attn_implementation", "eager")', src)
        self.assertIn("eager_wav2vec2()", src.split("def eager_wav2vec2", 1)[0])  # called from install()
        self.assertIn("wav2vec2 forward ok", (ROOT / "avatar" / "Dockerfile").read_text())
        try:
            import attn_shim  # needs torch (present in the image; build runs the real forward pass)
        except ImportError:
            return
        try:
            import transformers  # noqa: F401
        except ImportError:
            self.assertFalse(attn_shim.eager_wav2vec2())  # no-op without transformers
            return
        self.assertTrue(attn_shim.eager_wav2vec2())

    def test_wiring(self):
        import build_image
        import stage_weights

        self.assertEqual(build_image.FLAVORS["avatar"]["buildspec"], "avatar/buildspec.yml")
        subdirs = [s["subdir"] for s in stage_weights.KEYS["infinitetalk"]["sources"]]
        self.assertEqual(subdirs, ["Wan2.1-I2V-14B-480P/", "chinese-wav2vec2-base/", "InfiniteTalk/"])
        df = (ROOT / "avatar" / "Dockerfile").read_text()
        self.assertIn("INFINITETALK_REF=50aa0a94184315407a991ae804d9b58d6d311ba8", df)
        for bad in ("xformers", "flash-attn", "flash_attn==", "xfuser", "gradio", "kokoro"):
            for line in df.splitlines():
                if "pip install" in line:
                    self.assertNotIn(bad, line, line)
        import deploy_video

        env = deploy_video.build_env(type("A", (), {"runtime": "avatar"})(), None)
        self.assertEqual(env["AVATAR_WEIGHTS_DIR"], "/opt/ml/model")


class ShimTests(unittest.TestCase):
    def test_install_registers_modules(self):
        try:
            import torch  # noqa: F401
        except ImportError:
            self.skipTest("torch not installed")
        import attn_shim

        attn_shim.install()
        import xformers.ops  # noqa: F401
        from xfuser.core.distributed import get_sequence_parallel_world_size

        self.assertEqual(get_sequence_parallel_world_size(), 1)


if __name__ == "__main__":
    unittest.main()
