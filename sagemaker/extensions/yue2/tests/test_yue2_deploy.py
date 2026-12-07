"""YuE2 extension: deploy_yue2.py dry-run env / naming, the music/deploy_music.py hand-off and the yue2 build flavor
(fake boto3). No GPU, network or AWS.

  cd /tmp && python3 -I /path/to/sagemaker/extensions/yue2/tests/test_yue2_deploy.py
"""

import io
import re
import sys
import unittest
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXT = HERE.parent  # sagemaker/extensions/yue2
ROOT = HERE.parents[2]  # sagemaker/
for p in (ROOT / "common", ROOT / "infra", ROOT / "music", ROOT / "tests", EXT):
    sys.path.insert(0, str(p))
import deploy_yue2  # noqa: E402
from test_warm import deploy_session, run_script  # noqa: E402


class DeployEnvTests(unittest.TestCase):
    def test_weights_env_and_naming(self):
        code, r = run_script(
            deploy_yue2,
            [
                "--region",
                "us-west-2",
                "--dry-run",
                "--weights-s3-uri",
                "s3://b/yue2/weights/yue2/",
                "--keep-warm",
                "always",
            ],
            deploy_session(),
        )
        self.assertEqual(code, 0, r)
        self.assertEqual(
            r["env"],
            {"YUE2_MODEL_ID": "/opt/ml/model/YuE2-3B", "YUE2_VAE_ID": "/opt/ml/model/YuE2-Vae", "HF_HUB_OFFLINE": "1"},
        )
        self.assertEqual(
            (r["keep_warm"], r["autoscale_to_zero"], r["weights_s3_uri"]), ("always", True, "s3://b/yue2/weights/yue2/")
        )
        self.assertEqual((r["model"], r["module"], r["s3_prefix"]), ("music", "music", "music"))
        self.assertRegex(r["endpoint_name"], r"^kiloframe-music-\d{8}-\d{6}$")

    def test_without_weights_env_unchanged(self):
        code, r = run_script(deploy_yue2, ["--region", "us-west-2", "--dry-run"], deploy_session())
        self.assertEqual((code, r["env"], r["weights_s3_uri"], r["keep_warm"]), (0, {}, None, "none"))
        self.assertTrue(any("music/model/model.tar.gz" in line for line in r["plan"]))

    def test_dlc_constants_shared(self):
        self.assertIs(deploy_yue2.DLC_ACCOUNTS, deploy_yue2.dc.DLC_ACCOUNTS)
        import prepare

        self.assertEqual(prepare.dlc_account("af-south-1"), deploy_yue2.DLC_ACCOUNTS["af-south-1"])

    def test_music_entry_hands_off_to_extension(self):
        import deploy_music

        self.assertTrue(deploy_music.EXTENSIONS)
        # no --runtime: the extension's default runtime (model configs written before the public runtime existed)
        code, r = run_script(
            deploy_music, ["--region", "us-west-2", "--dry-run", "--quantization", "fp8"], deploy_session()
        )
        self.assertEqual(code, 0, r)
        self.assertEqual((r["model"], r["variant"]["quant"]), ("music", "fp8"))
        # explicit --runtime yue2 is stripped before the hand-off (deploy_yue2.py does not know the flag)
        code, r = run_script(
            deploy_music,
            ["--region", "us-west-2", "--dry-run", "--runtime", "yue2", "--quantization", "none"],
            deploy_session(),
        )
        self.assertEqual(code, 0, r)
        self.assertEqual(r["variant"]["model_id"], "m-a-p/YuE2-3B")

    def test_public_runtime_still_selectable_with_extension(self):
        import deploy_music

        code, r = run_script(
            deploy_music,
            [
                "--region",
                "us-west-2",
                "--dry-run",
                "--runtime",
                "ace-step",
                "--image-uri",
                "img",
                "--weights-s3-uri",
                "s3://b/music/weights/ace-step-15/",
            ],
            deploy_session(),
        )
        self.assertEqual(code, 0, r)
        self.assertEqual((r["variant"]["runtime"], r["env"]["MUSIC_WEIGHTS_DIR"]), ("ace-step", "/opt/ml/model"))

    def test_serve_reports_score_capability(self):
        src = (EXT / "byoc" / "serve.py").read_text()
        self.assertIn('CAPABILITIES = ["generate", "score"]', src)
        self.assertEqual(src.count('"capabilities": CAPABILITIES'), 2)


class FlavorTests(unittest.TestCase):
    def test_yue2_flavor_registered(self):
        import build_image as bi

        spec = bi.FLAVORS["yue2"]
        self.assertEqual(
            (spec["repo"], spec["project"], spec["prefix"]), ("kiloframe-yue2", "kiloframe-yue2-build", "music")
        )
        names = set(zipfile.ZipFile(io.BytesIO(bi.build_zip("yue2"))).namelist())
        df = "extensions/yue2/byoc/Dockerfile"
        self.assertIn(df, names)
        self.assertIn(spec["buildspec"], names)
        for line in (ROOT / df).read_text().splitlines():
            if line.startswith("COPY ") and "--from=" not in line:
                src = re.match(r"^COPY\s+(?:--\S+\s+)*(\S+)\s+\S+", line).group(1)
                self.assertTrue(src in names or any(n.startswith(src) for n in names), src)
        self.assertIn("kiloframe-yue2", bi.ALL_REPOS)
        self.assertNotIn("video/sdcpp/ext/", "".join(n for n in names))

    def test_changed_source_changes_tag(self):
        import build_image as bi

        a = bi.source_hash("yue2")
        self.assertEqual(a, bi.source_hash("yue2"))
        self.assertNotEqual(a, bi.source_hash("image"))


if __name__ == "__main__":
    unittest.main()
