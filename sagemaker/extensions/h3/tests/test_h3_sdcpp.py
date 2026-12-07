"""Unit tests for the H3 extension's low-VRAM GGUF runner (extensions/h3/sdcpp/ext_h3_runner.py) with a fake sd-cli,
plus the H3 options it adds to video/deploy_video.py and to the video image build. No GPU, network or AWS.

  cd /tmp && python3 -I /path/to/sagemaker/extensions/h3/tests/test_h3_sdcpp.py
"""

import json
import os

os.environ.setdefault("STUDIO_ALLOW_LOCAL_INPUTS", "1")  # tests pass local files as inputs (development mode)
import stat
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXT = HERE.parent  # sagemaker/extensions/h3
ROOT = HERE.parents[2]  # sagemaker/
for p in (ROOT / "common", ROOT / "infra", ROOT / "video", ROOT / "video" / "sdcpp", EXT / "sdcpp"):
    sys.path.insert(0, str(p))
os.environ.update({"STUDIO_PROGRESS_INTERVAL": "0", "STUDIO_CANCEL_INTERVAL": "0"})
import studio_runtime as rt  # noqa: E402

rt.PROGRESS_INTERVAL = 0
rt.CANCEL_INTERVAL = 0
import deploy_video  # noqa: E402
import ext_h3_runner as sd  # noqa: E402

FAKE_SD = r"""#!/usr/bin/env python3
import json, os, sys, time
args = sys.argv[1:]
if "--help" in args:
    print("usage: sd-cli [options]\n  --mode MODE  (img_gen, vid_gen)\n  --diffusion-model PATH\n  --llm PATH\n"
          "  --audio-vae PATH\n  --offload-to-cpu\n  --diffusion-fa\n  -s, --seed SEED\n"
          + os.environ.get("FAKE_EXTRA_HELP", ""))
    sys.exit(0)
log = os.environ.get("FAKE_ARGS_LOG")
if log:
    open(log, "w").write(json.dumps(args))
print("loading model from gguf", flush=True)
print("get_learned_condition completed", flush=True)
steps = int(args[args.index("--steps") + 1])
for i in range(1, steps + 1):
    print(f"  |{'=' * i}>{' ' * (steps - i)}| {i}/{steps} - 1.00s/it", flush=True)
    time.sleep(float(os.environ.get("FAKE_STEP_SLEEP", "0")))
print("decoding video latents with vae", flush=True)
if os.environ.get("FAKE_FAIL"):
    print("error: out of memory", flush=True); sys.exit(3)
open(args[args.index("--output") + 1], "wb").write(b"\x1aE\xdf\xa3fake-webm")
"""


def make_fake(tmp):
    path = Path(tmp) / "sd-cli"
    path.write_text(FAKE_SD)
    path.chmod(path.stat().st_mode | stat.S_IEXEC)
    return str(path)


WEIGHTS = {"diffusion": "/w/d.gguf", "llm": "/w/te.gguf", "vae": "/w/v.safetensors", "audio_vae": "/w/a.safetensors"}


def payload(**req):
    base = {
        "prompt": "integrated_multimodal_description: [Shot 1] a red panda",
        "target": {"aspect_ratio": "16:9", "duration_seconds": 8},
        "seed": 11,
    }
    base.update(req)
    return {"task_id": "t1.gen", "model": "h3", "request": base}


class SdcppTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.bin = make_fake(self.tmp)
        self.out = Path(self.tmp) / "out"
        self.progress = []
        self.storage = rt.LocalStorage(self.out, emit=self.progress.append)
        os.environ["H3_GGUF_QUANT"] = "Q4_K"
        os.environ.pop("FAKE_FAIL", None)
        os.environ.pop("FAKE_STEP_SLEEP", None)
        os.environ.pop("FAKE_EXTRA_HELP", None)
        os.environ["FAKE_ARGS_LOG"] = str(Path(self.tmp) / "args.json")

    def run_job(self, p, caps=None):
        caps = caps if caps is not None else sd.detect_capabilities(self.bin)
        return sd.run_job(p, self.storage, weights=WEIGHTS, caps=caps, binary=self.bin)

    def test_mandatory_flags_and_success(self):
        r = self.run_job(payload())
        self.assertEqual(r["status"], "succeeded", r["error"])
        self.assertEqual(r["mode"], "t2va")
        self.assertEqual(r["variant"], {"runtime": "sdcpp", "quant": "Q4_K"})
        for key in ("task_id", "model", "mode", "status", "video", "artifacts_prefix", "sglang_id", "timing", "error"):
            self.assertIn(key, r)
        args = json.loads(Path(os.environ["FAKE_ARGS_LOG"]).read_text())
        joined = " ".join(args)
        for frag in (
            "--mode vid_gen",
            "--cfg-scale 1.0",
            "--backend te=cpu",
            "--offload-to-cpu",
            "--diffusion-fa",
            "--seed 11",
        ):
            self.assertIn(frag, joined)
        self.assertEqual(args[args.index("--video-frames") + 1], "192")
        self.assertEqual(args[args.index("--steps") + 1], "8")
        self.assertIn(r["video"]["format"], ("mp4", "webm"))
        self.assertTrue(Path(r["video"]["path"]).is_file())
        self.assertEqual(self.progress[-1]["status"], "succeeded")
        stages = [d["stage"] for d in self.progress]
        self.assertIn("denoising", stages)
        self.assertIn("decoding", stages)
        overall = [d["progress"] for d in self.progress]
        self.assertEqual(overall, sorted(overall))

    def test_size_and_frames_mapping(self):
        self.assertEqual(sd.plan_size({"aspect_ratio": "16:9", "short_edge": 768}, max_short=544), (960, 544))
        self.assertEqual(sd.plan_size({"aspect_ratio": "9:16"}, max_short=544), (544, 960))
        self.assertEqual(sd.plan_size({"aspect_ratio": "auto", "short_edge": 384}, max_short=544), (672, 384))
        w, h = sd.plan_size({"aspect_ratio": "4:3"}, max_short=544)
        self.assertEqual((w % 32, h % 32), (0, 0))
        self.assertEqual(sd.frames_for(5), 120)
        self.assertEqual(sd.frames_for(15), 360)
        self.assertEqual(sd.frames_for(2), 96)  # clamped to 4 s

    def test_encoder_pairing(self):
        self.assertEqual(sd.weight_names("Q2_K")["llm"], "qwen3vl_32b_minimax_h3-Q2_K_M.gguf")
        self.assertEqual(sd.weight_names("UD-Q2_K_XL")["llm"], "qwen3vl_32b_minimax_h3-Q2_K_M.gguf")
        self.assertEqual(sd.weight_names("Q3_K")["llm"], "qwen3vl_32b_minimax_h3-Q4_K_M.gguf")
        self.assertEqual(sd.weight_names("Q8_0")["diffusion"], "minimax_h3_fl2va_pruned-Q8_0.gguf")

    def test_weights_resolution_lists_repo(self):
        class FakeHF:
            calls = []

            def list_repo_files(self, repo, token=None):
                return {
                    "unsloth/MiniMax-H3-GGUF": [
                        "minimax_h3_fl2va_pruned-Q4_K.gguf",
                        "qwen3vl_32b_minimax_h3-Q4_K_M.gguf",
                    ],
                    "Comfy-Org/MiniMax-H3": [
                        "split_files/vae/minimax_h3_video_vae_fp16.safetensors",
                        "split_files/vae/minimax_h3_audio_vae_fp32.safetensors",
                    ],
                }[repo]

            def hf_hub_download(self, repo, path, token=None, cache_dir=None):
                self.calls.append((repo, path))
                return f"/cache/{path}"

        os.environ["H3_SDCPP_WEIGHTS_DIR"] = self.tmp
        hf = FakeHF()
        w = sd.ensure_weights("Q4_K", hf=hf)
        self.assertEqual(w["vae"], "/cache/split_files/vae/minimax_h3_video_vae_fp16.safetensors")
        self.assertEqual(len(hf.calls), 4)

    def test_rejects_references_and_unsupported_keyframes(self):
        ref = payload(conditions=[{"type": "video", "uri": "file:///x.mp4", "role": "reference"}])
        r = self.run_job(ref)
        self.assertEqual(r["status"], "failed")
        self.assertEqual(r["error"], sd.UNSUPPORTED_COND)
        img = Path(self.tmp) / "f.png"
        img.write_bytes(b"png")
        kf = payload(conditions=[{"type": "image", "uri": f"file://{img}", "role": "keyframe", "frame_index": 0}])
        r = self.run_job(kf)  # fake help has no --init-img
        self.assertEqual(r["error"], sd.UNSUPPORTED_COND)

    def test_first_frame_when_supported(self):
        os.environ["FAKE_EXTRA_HELP"] = "  -i, --init-img PATH\n"
        img = Path(self.tmp) / "f.png"
        img.write_bytes(b"png")
        r = self.run_job(
            payload(conditions=[{"type": "image", "uri": f"file://{img}", "role": "keyframe", "frame_index": 0}])
        )
        self.assertEqual(r["status"], "succeeded", r["error"])
        self.assertEqual(r["mode"], "fl2va")
        args = json.loads(Path(os.environ["FAKE_ARGS_LOG"]).read_text())
        self.assertIn("--init-img", args)

    def test_cancel_kills_process(self):
        os.environ["FAKE_STEP_SLEEP"] = "0.5"
        threading.Timer(0.6, lambda: (self.out / "CANCEL").write_text("1")).start()
        t0 = time.time()
        r = self.run_job(payload())
        self.assertEqual(r["status"], "cancelled")
        self.assertLess(time.time() - t0, 4)

    def test_process_failure(self):
        os.environ["FAKE_FAIL"] = "1"
        r = self.run_job(payload())
        self.assertEqual(r["status"], "failed")
        self.assertIn("out of memory", r["error"])

    def test_progress_parsing(self):
        self.assertEqual(sd.parse_progress("  |=====>   | 3/8 - 1.2s/it"), ("denoising", 3, 8))
        self.assertEqual(sd.parse_progress("step 5/8"), ("denoising", 5, 8))
        self.assertEqual(sd.parse_progress("decoding video latents")[0], "decoding")
        self.assertEqual(sd.parse_progress("get_learned_condition completed")[0], "encoding")
        self.assertIsNone(sd.parse_progress("hello"))

    def test_runner_ships_in_the_video_image(self):
        import io
        import zipfile

        import build_image

        for flavor in ("video", "video-plus", "h3-sdcpp"):
            names = zipfile.ZipFile(io.BytesIO(build_image.build_zip(flavor))).namelist()
            for required in (
                "common/studio_runtime.py",
                "video/sdcpp/Dockerfile",
                "video/sdcpp/serve.py",
                "video/sdcpp/sd_common.py",
                "video/sdcpp/ext/ext_h3_runner.py",
            ):
                self.assertIn(required, names, flavor)
            self.assertFalse(any(n.startswith("extensions/") for n in names), flavor)
        self.assertEqual(build_image.FLAVORS["video"]["repo"], "kiloframe-video")

    def test_serve_loads_the_extension_runner(self):
        import importlib

        sys.modules.pop("serve", None)
        os.environ["MUSE_VIDEO_MODEL"] = "h3"
        try:
            serve = importlib.import_module("serve")
            self.assertIs(serve.sdcpp_runner, sd)
            self.assertIn("generate", serve.CAPABILITIES)
        finally:
            del os.environ["MUSE_VIDEO_MODEL"]
            sys.modules.pop("serve", None)

    def test_deploy_env(self):
        args, ext = deploy_video.parse_args(
            ["--image-uri", "img", "--runtime", "sdcpp", "--video-model", "h3", "--gguf-quant", "Q2_K"]
        )
        self.assertEqual(ext.EXTENSION_NAME, "h3")
        env = deploy_video.build_env(args, "hf_x")
        self.assertEqual(env["H3_GGUF_QUANT"], "Q2_K")
        self.assertEqual(env["H3_RUNTIME"], "sdcpp")
        self.assertEqual(env["MUSE_VIDEO_MODEL"], "h3")
        self.assertNotIn("H3_VARIANTS", env)
        self.assertEqual(args.instance_type, "ml.g7.4xlarge")

    def test_deploy_defaults_keep_the_previous_cli(self):
        args, ext = deploy_video.parse_args(["--image-uri", "img"])
        self.assertEqual(
            (args.runtime, args.video_model, args.gguf_quant, args.instance_type),
            ("sglang", "h3", "Q4_K", "ml.p5.48xlarge"),
        )
        env = deploy_video.build_env(args, None)
        self.assertEqual(env["H3_VARIANTS"], "fl2va")
        with self.assertRaises(deploy_video.dc.cli.UsageError):
            deploy_video.parse_args(["--image-uri", "img", "--runtime", "sdcpp", "--variants", "ref2va"])
        # public runtimes are unaffected by the extension
        a, e = deploy_video.parse_args(["--image-uri", "img", "--runtime", "avatar"])
        self.assertIsNone(e)
        self.assertIn("AVATAR_WEIGHTS_DIR", deploy_video.build_env(a, None))
        a, e = deploy_video.parse_args(["--image-uri", "img", "--runtime", "sdcpp", "--video-model", "wan22"])
        self.assertIsNone(e)
        self.assertEqual(deploy_video.build_env(a, None)["MUSE_VIDEO_MODEL"], "wan22")

    def test_quant_validation(self):
        deploy_video.check_quant("h3", "Q8_0")
        with self.assertRaises(deploy_video.dc.cli.UsageError):
            deploy_video.check_quant("h3", "Q4_K_M")


class ExplainFailureTest(unittest.TestCase):
    def test_skips_backtrace_and_keeps_assert(self):
        tail = [
            "[INFO ] loading model",
            "/src/ggml/src/ggml-cuda.cu:88: GGML_ASSERT(buf != NULL) failed",
            "/usr/local/bin/sd-cli(+0x321676)[0x55ebb2079676]",
            "/lib/x86_64-linux-gnu/libc.so.6(+0x29d90)[0x7effcc5d7d90]",
        ]
        msg = sd.explain_failure(-6, tail)
        self.assertIn("GGML_ASSERT(buf != NULL)", msg)
        self.assertNotIn("0x55ebb2079676", msg)

    def test_collapses_repeated_text_and_arch_hint(self):
        line = "Support for cp.async instructions has not been enabled" * 40
        msg = sd.explain_failure(-6, [line, "/usr/local/bin/sd-cli(+0x1)[0x2]"])
        self.assertEqual(msg.count("cp.async"), 1)  # 重复 40 次的报错只保留一次
        self.assertIn("CMAKE_CUDA_ARCHITECTURES", msg)

    def test_oom_hint(self):
        msg = sd.explain_failure(-6, ["CUDA error: out of memory"])
        self.assertIn("shorter duration", msg)


if __name__ == "__main__":
    unittest.main(verbosity=1)
