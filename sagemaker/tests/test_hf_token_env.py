"""The HF token only goes into the SageMaker Model environment when the endpoint downloads from the Hub at run time."""

import argparse
import io
import sys
import unittest
from contextlib import redirect_stderr
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
for p in (ROOT / "common", ROOT):
    sys.path.insert(0, str(p))
import deploy_common as dc  # noqa: E402

TOKEN = "hf_" + "x" * 34  # fake value


def args_for(*argv):
    p = argparse.ArgumentParser()
    dc.add_common_args(p, default_instance="ml.g7.2xlarge", default_prefix="image")
    return p.parse_args(list(argv))


class HfTokenEnvTests(unittest.TestCase):
    def token(self, *argv, value=TOKEN):
        with redirect_stderr(io.StringIO()):
            return dc.endpoint_hf_token(args_for(*argv), value)

    def test_not_passed_when_weights_are_staged(self):
        self.assertIsNone(self.token("--weights-s3-uri", "s3://b/image/weights/qwen-image/"))

    def test_passed_without_staged_weights(self):
        self.assertEqual(self.token(), TOKEN)

    def test_explicit_override(self):
        self.assertEqual(self.token("--weights-s3-uri", "s3://b/w/", "--pass-hf-token"), TOKEN)

    def test_no_token(self):
        self.assertIsNone(self.token(value=None))

    def test_scripts_use_the_helper(self):
        for rel in ("image/deploy_image.py", "video/deploy_video.py", "extensions/yue2/deploy_yue2.py"):
            self.assertIn("dc.endpoint_hf_token(args, hf_token", (ROOT / rel).read_text(), rel)
        self.assertNotIn('env["HF_TOKEN"] = hf_token', (ROOT / "image/deploy_image.py").read_text())


if __name__ == "__main__":
    unittest.main()
