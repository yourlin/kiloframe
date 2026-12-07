"""Super-resolution request validation, size limits and routing (no torch needed)."""

import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
for p in (ROOT / "image", ROOT / "common", ROOT / "infra", ROOT):
    sys.path.insert(0, str(p))
import upscale  # noqa: E402


class UpscaleTests(unittest.TestCase):
    def test_validate(self):
        r = upscale.validate({"input": {"uri": "s3://b/k.png", "kind": "image"}, "scale": 4})
        self.assertEqual(
            r, {"kind": "image", "uri": "s3://b/k.png", "model": "realesrgan-x4plus", "scale": 4, "target": None}
        )
        v = upscale.validate(
            {"input": {"uri": "s3://b/v.mp4", "kind": "video"}, "target": 3840, "model": "realesr-animevideov3"}
        )
        self.assertEqual((v["target"], v["scale"], v["model"]), (3840, None, "realesr-animevideov3"))
        bad = (
            {"input": {"uri": "x", "kind": "audio"}},
            {"input": {"kind": "image"}},
            {"input": {"uri": "x", "kind": "image"}, "scale": 3},
            {"input": {"uri": "x", "kind": "image"}, "model": "swinir-l-x4x"},
            {"input": {"uri": "x", "kind": "video"}, "model": "swinir-l-x4"},  # SwinIR is image-only
            {"input": {"uri": "x", "kind": "video"}, "target": 7680},  # video max 4K
            {"input": {"uri": "x", "kind": "image"}, "target": 9000},  # image max 8192
        )
        for b in bad:
            with self.assertRaises(ValueError, msg=b):
                upscale.validate(b)

    def test_target_sizes(self):
        self.assertEqual(upscale.target_size(1328, 1328, 4, "image"), (5312, 5312))
        self.assertEqual(upscale.target_size(1312, 1312, None, "image", 7680), (7680, 7680))  # 8K
        self.assertEqual(upscale.target_size(2048, 1152, None, "image", 8192), (8192, 4608))
        self.assertEqual(upscale.target_size(960, 544, 2, "video"), (1920, 1088))
        self.assertEqual(upscale.target_size(960, 544, None, "video", 3840), (3840, 2176))  # 4K
        self.assertEqual(upscale.target_size(544, 960, None, "video", 3840), (2176, 3840))  # portrait 4K
        self.assertEqual(upscale.target_size(960, 544, 4, "video"), (3840, 2176))
        w, h = upscale.target_size(1280, 720, 4, "video")  # 5120 -> capped at 4K
        self.assertEqual((w, h), (3840, 2160))

    def test_plan_passes(self):
        self.assertIsNone(upscale.plan_passes(1328, 1328, (5312, 5312)))
        self.assertEqual(
            upscale.plan_passes(1312, 1312, (7680, 7680)), (1920, 1920)
        )  # x5.85 -> pre-scale to 1920, then x4

    def test_catalog_matches_dockerfile(self):
        df = (ROOT / "image" / "byoc" / "Dockerfile").read_text()
        for spec in upscale.MODELS.values():
            if spec.get("engine") == "seedvr2":
                continue  # downloaded at runtime (seedvr2.WEIGHTS), not baked
            self.assertIn(spec["file"], df)
        shared = (ROOT.parent / "shared" / "index.ts").read_text()
        for mid in upscale.MODELS:
            self.assertIn(f"'{mid}'", shared, f"{mid} missing from shared UPSCALE_MODELS")

    def test_runner_dispatches_upscale(self):
        import image_runner

        called = {}
        upscale.run_upscale, orig = (
            (lambda p, s, r=None: called.setdefault("ok", p) or {"status": "succeeded"}),
            upscale.run_upscale,
        )
        try:
            image_runner.run_job({"task_id": "t", "request": {"task": "upscale"}}, storage=None)
        finally:
            upscale.run_upscale = orig
        self.assertIn("ok", called)

    def test_files_shipped(self):
        import build_image
        import deploy_image

        self.assertIn("image/upscale.py", build_image.FLAVORS["image"]["files"])
        self.assertIn("code/upscale.py", [arc for _, arc in deploy_image.code_files()])
        df = (ROOT / "image" / "byoc" / "Dockerfile").read_text()
        self.assertIn("COPY image/upscale.py image/seedvr2.py", df)
        self.assertIn("sha256sum -c SHA256SUMS", df)
        self.assertIn("image/seedvr2.py", build_image.FLAVORS["image"]["files"])
        self.assertIn("image/seedvr2.py", build_image.FLAVORS["video-plus"]["files"])


class SeedVR2Tests(unittest.TestCase):
    def test_validate_caps(self):
        r = upscale.validate({"input": {"uri": "s3://b/v.mp4", "kind": "video"}, "model": "seedvr2-3b", "target": 2560})
        self.assertEqual((r["model"], r["target"]), ("seedvr2-3b", 2560))
        upscale.validate({"input": {"uri": "x", "kind": "image"}, "model": "seedvr2-7b", "target": 4096})
        for b in (
            {"input": {"uri": "x", "kind": "video"}, "model": "seedvr2-3b", "target": 3840},
            {"input": {"uri": "x", "kind": "video"}, "model": "seedvr2-7b", "target": 2560},
            {"input": {"uri": "x", "kind": "image"}, "model": "seedvr2-3b", "target": 7680},
        ):
            with self.assertRaises(ValueError, msg=b):
                upscale.validate(b)
        self.assertTrue(upscale.is_seedvr2("seedvr2-3b"))
        self.assertFalse(upscale.is_seedvr2("realesrgan-x4plus") or upscale.is_seedvr2(None))

    def test_target_size_model_cap(self):
        self.assertEqual(upscale.target_size(1920, 1080, 2, "video", None, "seedvr2-3b"), (2560, 1440))  # ×2 clamped
        self.assertEqual(upscale.target_size(1920, 1080, 2, "video", None, "seedvr2-7b"), (1920, 1080))
        self.assertEqual(upscale.target_size(2048, 1024, 4, "image", None, "seedvr2-3b"), (4096, 2048))
        self.assertEqual(upscale.target_size(1280, 720, 4, "video"), (3840, 2160))  # others unchanged

    def test_command_and_weights(self):
        import seedvr2

        for mid, spec in upscale.MODELS.items():
            if spec.get("engine") == "seedvr2":
                self.assertIn(spec["dit"], seedvr2.WEIGHTS, mid)
        for _repo, rev, digest in seedvr2.WEIGHTS.values():
            self.assertRegex(rev, r"^[0-9a-f]{40}$")  # pinned revisions only
            self.assertRegex(digest, r"^[0-9a-f]{64}$")
        img = seedvr2.build_command("/t/in.png", "/t/out.png", "seedvr2_ema_3b_fp16.safetensors", (4096, 2304), "image")
        self.assertEqual(img[img.index("--resolution") + 1], "2304")
        self.assertEqual(img[img.index("--max_resolution") + 1], "4096")
        self.assertEqual(img[img.index("--batch_size") + 1], "1")
        self.assertNotIn("--chunk_size", img)
        vid = seedvr2.build_command("/t/in.mp4", "/t/out.mp4", "seedvr2_ema_3b_fp16.safetensors", (1920, 1080), "video")
        self.assertEqual(int(vid[vid.index("--batch_size") + 1]) % 4, 1)  # 4n+1
        self.assertIn("--chunk_size", vid)
        self.assertIn("--vae_decode_tiled", vid)

    def test_seedvr2_mux_keeps_all_frames(self):
        src = (ROOT / "image" / "upscale.py").read_text()
        body = src[src.index("def _run_seedvr2") :]
        self.assertNotIn('"-shortest"', body)  # -shortest + copied audio truncated the x264 lookahead (frames lost)

    def test_dockerfiles_pin_seedvr2(self):
        for df in (ROOT / "image" / "byoc" / "Dockerfile", ROOT / "video" / "sdcpp" / "Dockerfile"):
            text = df.read_text()
            self.assertRegex(text, r"ARG SEEDVR2_REF=[0-9a-f]{40}")
            self.assertIn("/opt/venv-seedvr2", text)
            self.assertTrue((df.parent / "constraints" / "venv-seedvr2.txt").is_file())

    def test_unavailable_is_a_clear_error(self):
        import seedvr2

        orig = seedvr2.SEEDVR2_DIR
        seedvr2.SEEDVR2_DIR = "/nonexistent"
        try:
            with self.assertRaisesRegex(RuntimeError, "not installed"):
                seedvr2.run("a", "b", "seedvr2_ema_3b_fp16.safetensors", (512, 512), "image")
        finally:
            seedvr2.SEEDVR2_DIR = orig


class PlusFlavorTests(unittest.TestCase):
    def test_plus_flavor_builds_with_extras(self):
        import build_image

        spec = build_image.FLAVORS["video-plus"]
        self.assertEqual(spec["args"]["MUSE_EXTRAS"], "upscale,lipsync,speech,separate")
        self.assertIn("image/upscale.py", spec["files"])
        df = (ROOT / "video" / "sdcpp" / "Dockerfile").read_text()
        self.assertIn(",upscale,", df)
        self.assertIn("COPY image/upscale.py image/seedvr2.py /opt/program/", df)
        for name in (
            "realesr-general-x4v3.pth",
            "realesr-animevideov3.pth",
            "realesr-general-wdn-x4v3.pth",
            "RealESRGAN_x4plus.pth",
        ):
            self.assertIn(name, df)
        bs = (ROOT / "video" / "sdcpp" / "buildspec.yml").read_text()
        self.assertIn("--build-arg MUSE_EXTRAS=$MUSE_EXTRAS", bs)

    def test_plus_and_base_hash_differ(self):
        import build_image

        a = build_image.source_hash("video", {"SDCPP_REF": "x"})
        b = build_image.source_hash("video-plus", {"SDCPP_REF": "x", "MUSE_EXTRAS": "upscale,lipsync,speech,separate"})
        self.assertNotEqual(a, b)

    def test_serve_dispatches_upscale(self):
        src = (ROOT / "video" / "sdcpp" / "serve.py").read_text()
        self.assertIn('task == "upscale"', src)
        self.assertIn("upscale.run_upscale(payload, storage)", src)


if __name__ == "__main__":
    unittest.main()
