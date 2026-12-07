"""Video image (video/sdcpp): generic sd-cli helpers (sd_common), the Wan2.2 runner end to end with a fake sd-cli, and
serve.py's runner selection. No GPU, network or AWS.

  cd /tmp && python3 -I /path/to/sagemaker/tests/test_sdcpp.py
"""

import importlib
import json
import os
import stat
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
for p in (ROOT / "common", ROOT / "video" / "sdcpp"):
    sys.path.insert(0, str(p))
os.environ.update({"STUDIO_PROGRESS_INTERVAL": "0", "STUDIO_CANCEL_INTERVAL": "0"})
import studio_runtime as rt  # noqa: E402

rt.PROGRESS_INTERVAL = 0
rt.CANCEL_INTERVAL = 0
import sd_common as sdc  # noqa: E402
import wan_runner  # noqa: E402

FAKE_SD = r"""#!/usr/bin/env python3
import json, os, sys, time
args = sys.argv[1:]
if "--help" in args:
    print("usage: sd-cli [options]\n  -M, --mode MODE  (img_gen, vid_gen)\n  --diffusion-model PATH\n"
          "  --high-noise-diffusion-model PATH\n  --offload-to-cpu\n  --diffusion-fa\n  -s, --seed SEED\n"
          + os.environ.get("FAKE_EXTRA_HELP", ""))
    sys.exit(0)
log = os.environ.get("FAKE_ARGS_LOG")
if log:
    open(log, "w").write(json.dumps(args))
print("loading model from gguf", flush=True)
print("get_learned_condition completed", flush=True)
for flag in ("--high-noise-steps", "--steps"):
    steps = int(args[args.index(flag) + 1])
    for i in range(1, steps + 1):
        print(f"  |{'=' * i}>{' ' * (steps - i)}| {i}/{steps} - 1.00s/it", flush=True)
        time.sleep(float(os.environ.get("FAKE_STEP_SLEEP", "0")))
print("decoding video latents with vae", flush=True)
if os.environ.get("FAKE_FAIL"):
    print("error: out of memory", flush=True); sys.exit(3)
open(args[args.index("-o") + 1], "wb").write(b"\x1aE\xdf\xa3fake-webm")
"""
WEIGHTS = {k: f"/w/{k}.gguf" for k in ("t2v_high", "t2v_low", "i2v_high", "i2v_low", "t5", "vae")}


def make_fake(tmp):
    path = Path(tmp) / "sd-cli"
    path.write_text(FAKE_SD)
    path.chmod(path.stat().st_mode | stat.S_IEXEC)
    return str(path)


def payload(**req):
    base = {
        "task": "wan-t2v",
        "prompt": "一只小熊猫在竹林里",
        "target": {"aspect_ratio": "16:9", "short_edge": 480, "duration_seconds": 5},
        "seed": 11,
        "steps": 9,
    }
    base.update(req)
    return {"task_id": "t1.gen", "model": "video", "request": base}


class SdCommonTests(unittest.TestCase):
    def test_progress_parsing(self):
        self.assertEqual(sdc.parse_progress("  |=====>   | 3/8 - 1.2s/it"), ("denoising", 3, 8))
        self.assertEqual(sdc.parse_progress("step 5/8"), ("denoising", 5, 8))
        self.assertEqual(sdc.parse_progress("decoding video latents")[0], "decoding")
        self.assertEqual(sdc.parse_progress("get_learned_condition completed")[0], "encoding")
        self.assertIsNone(sdc.parse_progress("hello"))

    def test_capabilities_from_help(self):
        tmp = tempfile.mkdtemp()
        binary = make_fake(tmp)
        caps = sdc.detect_capabilities(binary)
        self.assertTrue(caps["available"] and caps["vid_gen"] and caps["offload"] and caps["diffusion_fa"])
        self.assertFalse(caps["end_img"])
        os.environ["FAKE_EXTRA_HELP"] = "  --end-img PATH\n"
        try:
            self.assertTrue(sdc.detect_capabilities(binary)["end_img"])
        finally:
            del os.environ["FAKE_EXTRA_HELP"]
        self.assertFalse(sdc.detect_capabilities(str(Path(tmp) / "missing"))["available"])

    def test_sd_bin_env(self):
        os.environ["SDCPP_BIN"] = "/x/sd-cli"
        try:
            self.assertEqual(sdc.sd_bin(), "/x/sd-cli")
            self.assertEqual(wan_runner.sd_bin(), "/x/sd-cli")
        finally:
            del os.environ["SDCPP_BIN"]

    def test_ffprobe_meta_is_shared(self):
        self.assertIs(sdc.ffprobe_meta, rt.ffprobe_meta)
        self.assertIs(wan_runner.base.ffprobe_meta, rt.ffprobe_meta)


class ExplainFailureTest(unittest.TestCase):
    def test_skips_backtrace_and_keeps_assert(self):
        tail = [
            "[INFO ] loading model",
            "/src/ggml/src/ggml-cuda.cu:88: GGML_ASSERT(buf != NULL) failed",
            "/usr/local/bin/sd-cli(+0x321676)[0x55ebb2079676]",
            "/lib/x86_64-linux-gnu/libc.so.6(+0x29d90)[0x7effcc5d7d90]",
        ]
        msg = sdc.explain_failure(-6, tail)
        self.assertIn("GGML_ASSERT(buf != NULL)", msg)
        self.assertNotIn("0x55ebb2079676", msg)

    def test_collapses_repeated_text_and_arch_hint(self):
        line = "Support for cp.async instructions has not been enabled" * 40
        msg = sdc.explain_failure(-6, [line, "/usr/local/bin/sd-cli(+0x1)[0x2]"])
        self.assertEqual(msg.count("cp.async"), 1)  # an error repeated 40 times is kept once
        self.assertIn("CMAKE_CUDA_ARCHITECTURES", msg)

    def test_oom_hint(self):
        self.assertIn("shorter duration", sdc.explain_failure(-6, ["CUDA error: out of memory"]))


class WanJobTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.bin = make_fake(self.tmp)
        self.out = Path(self.tmp) / "out"
        self.progress = []
        self.storage = rt.LocalStorage(self.out, emit=self.progress.append)
        for k in ("FAKE_FAIL", "FAKE_STEP_SLEEP"):
            os.environ.pop(k, None)
        os.environ["FAKE_ARGS_LOG"] = str(Path(self.tmp) / "args.json")

    def run_job(self, p):
        return wan_runner.run_job(
            p, self.storage, weights=WEIGHTS, caps=sdc.detect_capabilities(self.bin), binary=self.bin
        )

    def test_success(self):
        r = self.run_job(payload())
        self.assertEqual(r["status"], "succeeded", r["error"])
        self.assertEqual((r["model"], r["mode"]), ("video", "wan-t2v"))
        self.assertEqual(r["variant"]["model"], "wan2.2-a14b")
        self.assertTrue(Path(r["video"]["path"]).is_file())
        args = json.loads(Path(os.environ["FAKE_ARGS_LOG"]).read_text())
        self.assertEqual(args[args.index("--video-frames") + 1], "81")
        self.assertEqual((args[args.index("-W") + 1], args[args.index("-H") + 1]), ("848", "480"))
        self.assertEqual(self.progress[-1]["status"], "succeeded")
        self.assertEqual(self.progress[-1]["model"], "video")
        overall = [d["progress"] for d in self.progress]
        self.assertEqual(overall, sorted(overall))
        self.assertIn("denoising", [d["stage"] for d in self.progress])

    def test_process_failure(self):
        os.environ["FAKE_FAIL"] = "1"
        r = self.run_job(payload())
        self.assertEqual(r["status"], "failed")
        self.assertIn("out of memory", r["error"])

    def test_cancel_kills_process(self):
        os.environ["FAKE_STEP_SLEEP"] = "0.5"
        threading.Timer(0.6, lambda: (self.out / "CANCEL").write_text("1")).start()
        t0 = time.time()
        r = self.run_job(payload())
        self.assertEqual(r["status"], "cancelled")
        self.assertLess(time.time() - t0, 4)

    def test_weights_dir_env(self):
        os.environ["VIDEO_WEIGHTS_DIR"] = self.tmp
        try:
            with self.assertRaises(FileNotFoundError) as ctx:
                wan_runner.ensure_weights("Q8_0")
            self.assertIn(self.tmp, str(ctx.exception))
            for f in wan_runner.weight_names("Q8_0").values():
                (Path(self.tmp) / "sub").mkdir(exist_ok=True)
                (Path(self.tmp) / "sub" / f).write_bytes(b"x")
            self.assertEqual(set(wan_runner.ensure_weights("Q8_0")), set(wan_runner.weight_names("Q8_0")))
        finally:
            del os.environ["VIDEO_WEIGHTS_DIR"]


class ServeSelectionTests(unittest.TestCase):
    def load_serve(self, **env):
        sys.modules.pop("serve", None)
        saved = {k: os.environ.pop(k, None) for k in ("MUSE_VIDEO_MODEL", "KILOFRAME_VIDEO_MODEL")}
        os.environ.update(env)
        try:
            return importlib.import_module("serve")
        finally:
            for k in ("MUSE_VIDEO_MODEL", "KILOFRAME_VIDEO_MODEL"):
                os.environ.pop(k, None)
            os.environ.update({k: v for k, v in saved.items() if v is not None})
            sys.modules.pop("serve", None)

    def test_default_is_wan(self):
        serve = self.load_serve()
        self.assertIs(serve.sdcpp_runner, wan_runner)
        self.assertEqual(serve.CAPABILITIES[0], "wan")
        self.assertIsNone(serve.STATE["error"])

    def test_both_env_names(self):
        self.assertIs(self.load_serve(MUSE_VIDEO_MODEL="wan22").sdcpp_runner, wan_runner)
        self.assertIs(self.load_serve(KILOFRAME_VIDEO_MODEL="wan22").sdcpp_runner, wan_runner)

    def test_missing_extension_runner_is_a_clear_error(self):
        serve = self.load_serve(KILOFRAME_VIDEO_MODEL="nosuchmodel")
        self.assertIsNone(serve.sdcpp_runner)
        self.assertIn("ext_nosuchmodel_runner", serve.STATE["error"])
        self.assertIn("--video-model wan22", serve.STATE["error"])
        with self.assertRaises(SystemExit):
            serve.main()
        with self.assertRaises(ValueError):
            serve.load_runner("../x")

    def test_dockerfile_copies_runners_and_extension_dir(self):
        df = (ROOT / "video" / "sdcpp" / "Dockerfile").read_text()
        self.assertRegex(
            df, r"COPY [^\n]*video/sdcpp/sd_common\.py[^\n]*video/sdcpp/wan_runner\.py[^\n]* /opt/program/"
        )
        self.assertIn("COPY video/sdcpp/ext/ /opt/program/", df)
        self.assertTrue((ROOT / "video" / "sdcpp" / "ext" / ".keep").is_file())
        self.assertIn("SDCPP_BIN=/usr/local/bin/sd-cli", df)


class WanMemoryGuardTests(unittest.TestCase):
    def test_720p_falls_back_to_480p_on_small_hosts(self):
        import wan_runner

        short, warn = wan_runner.short_edge_for({"short_edge": 720}, 61.0)
        self.assertEqual(short, 480)
        self.assertIn("480p", warn)
        self.assertEqual(wan_runner.short_edge_for({"short_edge": 720}, 123.0), (720, None))
        self.assertEqual(wan_runner.short_edge_for({"short_edge": 720}, None), (720, None))
        self.assertEqual(wan_runner.short_edge_for({"short_edge": 480}, 61.0), (480, None))
        self.assertEqual(wan_runner.plan_size({"aspect_ratio": "16:9"}, 480), (848, 480))


if __name__ == "__main__":
    unittest.main(verbosity=1)
