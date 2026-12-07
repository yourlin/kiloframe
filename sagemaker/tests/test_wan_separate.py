"""Wan2.2 runner (sd-cli args, frames, sizes) and source separation helpers — no GPU needed."""

import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
for p in (ROOT / "video" / "sdcpp", ROOT / "video", ROOT / "image", ROOT / "common", ROOT / "infra", ROOT):
    sys.path.insert(0, str(p))
import separate  # noqa: E402
import wan_runner  # noqa: E402


class WanTests(unittest.TestCase):
    def test_frames_are_4k_plus_1_and_capped(self):
        self.assertEqual(wan_runner.frames_for(5), 81)
        self.assertEqual(wan_runner.frames_for(10), 81)
        self.assertEqual(wan_runner.frames_for(2), 33)
        for d in (1, 1.5, 3, 4.2):
            self.assertEqual((wan_runner.frames_for(d) - 1) % 4, 0)

    def test_sizes_multiple_of_16(self):
        self.assertEqual(wan_runner.plan_size({"short_edge": 480, "aspect_ratio": "16:9"}), (848, 480))
        self.assertEqual(wan_runner.plan_size({"short_edge": 720, "aspect_ratio": "9:16"}), (720, 1280))
        self.assertEqual(wan_runner.plan_size({"short_edge": 1080}), (1280, 720))  # capped at 720p

    def test_build_args_moe_experts_and_i2v(self):
        w = {k: f"/m/{k}" for k in ("t2v_high", "t2v_low", "i2v_high", "i2v_low", "t5", "vae")}
        a = wan_runner.build_args(
            "sd",
            w,
            task="wan-i2v",
            prompt="p",
            negative="n",
            width=848,
            height=480,
            frames=81,
            steps=20,
            seed=7,
            output="o.webm",
            caps={},
            init_img="f.png",
        )
        self.assertEqual(a[a.index("--diffusion-model") + 1], "/m/i2v_low")
        self.assertEqual(a[a.index("--high-noise-diffusion-model") + 1], "/m/i2v_high")
        self.assertEqual(int(a[a.index("--steps") + 1]) + int(a[a.index("--high-noise-steps") + 1]), 20)
        self.assertEqual(a[a.index("-i") + 1], "f.png")
        self.assertIn("--offload-to-cpu", a)
        t = wan_runner.build_args(
            "sd",
            w,
            task="wan-t2v",
            prompt="p",
            negative="n",
            width=848,
            height=480,
            frames=33,
            steps=20,
            seed=None,
            output="o.webm",
            caps={},
        )
        self.assertEqual(t[t.index("--diffusion-model") + 1], "/m/t2v_low")
        self.assertNotIn("-i", t)

    def test_validate(self):
        with self.assertRaises(ValueError):
            wan_runner.validate({"request": {"task": "t2va", "prompt": "x"}})
        with self.assertRaises(ValueError):
            wan_runner.validate({"request": {"task": "wan-i2v", "prompt": "x"}})
        task, *_ = wan_runner.validate({"request": {"task": "wan-t2v", "prompt": "猫"}})
        self.assertEqual(task, "wan-t2v")

    def test_serve_selects_runner_and_staging(self):
        serve = (ROOT / "video" / "sdcpp" / "serve.py").read_text()
        self.assertIn('os.environ.get("MUSE_VIDEO_MODEL") or os.environ.get("KILOFRAME_VIDEO_MODEL")', serve)
        self.assertIn('importlib.import_module("wan_runner")', serve)
        self.assertEqual(wan_runner.CAPABILITY, "wan")
        import stage_weights

        files = [f for src in stage_weights.KEYS["wan22-a14b-q8"]["sources"] for f in src["files"]]
        self.assertEqual(sorted(files), sorted(wan_runner.weight_names("Q8_0").values()))
        self.assertEqual(stage_weights.KEYS["wan22-a14b-q8"]["prefix"], "video")
        import deploy_video

        env = deploy_video.build_env(
            type(
                "A",
                (),
                {
                    "runtime": "sdcpp",
                    "gguf_quant": "Q8_0",
                    "model_s3_uri": "s3://x/",
                    "video_model": "wan22",
                    "wan_steps": 20,
                },
            )(),
            None,
        )
        self.assertEqual(
            (env["MUSE_VIDEO_MODEL"], env["WAN_GGUF_QUANT"], env["VIDEO_WEIGHTS_DIR"]),
            ("wan22", "Q8_0", "/opt/ml/model"),
        )


class SeparateTests(unittest.TestCase):
    def test_validate(self):
        self.assertEqual(
            separate.validate({"input": {"uri": "s3://b/s.flac"}}), {"uri": "s3://b/s.flac", "mode": "vocals"}
        )
        with self.assertRaises(ValueError):
            separate.validate({"input": {"uri": "x"}, "mode": "5stems"})

    def test_chunks_cover_everything(self):
        self.assertEqual(separate.chunk_starts(100, 352800, 176400), [0])
        starts = separate.chunk_starts(1_000_000, 352800, 176400)
        self.assertEqual(starts[0], 0)
        self.assertEqual(starts[-1] + 352800, 1_000_000)
        self.assertTrue(all(b - a <= 176400 for a, b in zip(starts, starts[1:], strict=False)))

    def test_dockerfile(self):
        df = (ROOT / "video" / "sdcpp" / "Dockerfile").read_text()
        self.assertIn(",separate,", df)
        self.assertIn("MSST_REF=f0b527736e7da24eae5b561a2bb1efd0569ec757", df)
        self.assertIn("ba3fe64ae8ef66ac9a4857222ce48efbdc5eb3ad375cb79dd13debee5aaa4066 f7e0c4bc-ba3fe64a.th", df)
        self.assertIn("separate deps ok", df)
        self.assertRegex(df, r"COPY [^\n]*video/sdcpp/wan_runner\.py[^\n]* /opt/program/")
        self.assertEqual(len(separate.MELBAND_REV), 40)


class FetchNameTests(unittest.TestCase):
    """Downloaded inputs must never share a name with files the job writes (ffmpeg would read and write one file)."""

    def test_no_input_output_collisions(self):
        import re

        for f in (
            list((ROOT / "video" / "sdcpp").glob("*.py"))
            + list((ROOT / "avatar").glob("*.py"))
            + list((ROOT / "image").glob("*.py"))
        ):
            src = f.read_text()
            fetched = set(re.findall(r'fetch_uri\([^)]*"([\w-]+)"\)', src))
            written = {Path(x).stem for x in re.findall(r'os\.path\.join\(workdir, "([\w.-]+)"\)', src)}
            self.assertFalse(fetched & written, f"{f.name}: {fetched & written}")


class WanQuantTests(unittest.TestCase):
    """Custom Wan quants from the user's model config (e.g. Q4_K_M) must pass; malformed names are rejected."""

    def test_quant_validation(self):
        import deploy_video

        deploy_video.check_quant("wan22", "Q4_K_M")
        deploy_video.check_quant("wan22", "Q8_0")
        for q in ("Q4 K M", "../x", ""):
            with self.assertRaises(deploy_video.dc.cli.UsageError, msg=q):
                deploy_video.check_quant("wan22", q)


if __name__ == "__main__":
    unittest.main()
