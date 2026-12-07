"""H3 extension: video/deploy_video.py dry-runs for --runtime sglang / --video-model h3 and the h3-sglang build flavor
(fake boto3). No GPU, network or AWS.

  cd /tmp && python3 -I /path/to/sagemaker/extensions/h3/tests/test_h3_deploy.py
"""

import io
import re
import sys
import unittest
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXT = HERE.parent  # sagemaker/extensions/h3
ROOT = HERE.parents[2]  # sagemaker/
for p in (ROOT / "common", ROOT / "infra", ROOT / "video", ROOT / "tests"):
    sys.path.insert(0, str(p))
import build_image as bi  # noqa: E402
import deploy_video  # noqa: E402
from test_build_image import ACCOUNT, REGION, World  # noqa: E402
from test_build_image import run as run_build  # noqa: E402
from test_warm import deploy_session, run_script  # noqa: E402


class DeployTests(unittest.TestCase):
    def test_sdcpp_h3_env(self):
        code, r = run_script(
            deploy_video,
            [
                "--region",
                "us-west-2",
                "--dry-run",
                "--image-uri",
                "img",
                "--runtime",
                "sdcpp",
                "--gguf-quant",
                "Q8_0",
                "--weights-s3-uri",
                "s3://b/h3/weights/h3-gguf-q8/",
            ],
            deploy_session(),
        )
        self.assertEqual(code, 0, r)
        self.assertEqual(r["env"].get("H3_SDCPP_WEIGHTS_DIR"), "/opt/ml/model")
        self.assertEqual(r["env"]["MUSE_VIDEO_MODEL"], "h3")
        self.assertEqual(r["weights_s3_uri"], "s3://b/h3/weights/h3-gguf-q8/")
        self.assertEqual((r["model"], r["s3_prefix"], r["variants"]), ("video", "video", ["fl2va"]))
        self.assertRegex(r["endpoint_name"], r"^kiloframe-video-\d{8}-\d{6}$")

    def test_sglang_env(self):
        code, r = run_script(
            deploy_video,
            [
                "--region",
                "us-west-2",
                "--dry-run",
                "--image-uri",
                "img",
                "--weights-s3-uri",
                "s3://b/h3/weights/h3-bf16/",
                "--variants",
                "fl2va,ref2va",
            ],
            deploy_session(),
        )
        self.assertEqual(code, 0, r)
        self.assertEqual(r["env"].get("H3_MODEL_PATH"), "/opt/ml/model")
        self.assertEqual(r["env"]["H3_VARIANTS"], "fl2va,ref2va")
        self.assertEqual((r["variant"], r["instance_type"]), ({"runtime": "sglang", "quant": "bf16"}, "ml.p5.48xlarge"))
        self.assertEqual(r["variants"], ["fl2va", "ref2va"])

    def test_bad_quant_and_variants(self):
        for argv in (["--runtime", "sdcpp", "--gguf-quant", "Q4_K_M"], ["--variants", "nope"]):
            code, r = run_script(
                deploy_video, ["--region", "us-west-2", "--dry-run", "--image-uri", "img", *argv], deploy_session()
            )
            self.assertEqual(code, 1, argv)


class FlavorTests(unittest.TestCase):
    def test_sglang_flavor(self):
        spec = bi.FLAVORS["h3-sglang"]
        self.assertEqual(
            (spec["repo"], spec["project"], spec["prefix"]),
            ("kiloframe-h3-sglang", "kiloframe-h3-sglang-build", "video"),
        )
        names = set(zipfile.ZipFile(io.BytesIO(bi.build_zip("h3-sglang"))).namelist())
        df = "extensions/h3/byoc/Dockerfile"
        for line in (ROOT / df).read_text().splitlines():
            if line.startswith("COPY ") and "--from=" not in line:
                src = re.match(r"^COPY\s+(?:--\S+\s+)*(\S+)\s+\S+", line).group(1)
                self.assertIn(src, names)
        self.assertNotEqual(
            bi.source_hash("h3-sglang", {"SGLANG_IMAGE": "a"}), bi.source_hash("h3-sglang", {"SGLANG_IMAGE": "b"})
        )

    def test_build_passes_sglang_image(self):
        w = World()
        code, kind, r, err = run_build(
            bi.main, ["--flavor", "h3-sglang", "--region", REGION, "--sglang-image", "lmsysorg/sglang:v1"], w
        )
        self.assertEqual((code, kind), (0, "MUSE_RESULT"), err)
        self.assertEqual((r["repo"], r["build_id"]), ("kiloframe-h3-sglang", "kiloframe-h3-sglang-build:1"))
        env = {
            e["name"]: e["value"]
            for e in next(kw for c, kw in w.calls if c == "codebuild.start_build")["environmentVariablesOverride"]
        }
        self.assertEqual(env["SGLANG_IMAGE"], "lmsysorg/sglang:v1")
        self.assertTrue(all(k.startswith("video/build/") for k in w.objects))
        self.assertEqual(r["image_uri"], f"{ACCOUNT}.dkr.ecr.{REGION}.amazonaws.com/kiloframe-h3-sglang:{r['tag']}")

    def test_video_image_tag_includes_extension_runner(self):
        public = [a for a, _ in bi.source_files("video") if not a.startswith("video/sdcpp/ext/ext_")]
        self.assertIn("video/sdcpp/ext/ext_h3_runner.py", [a for a, _ in bi.source_files("video")])
        self.assertIn("video/sdcpp/ext/.keep", public)


if __name__ == "__main__":
    unittest.main()
