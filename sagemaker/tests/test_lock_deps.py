"""infra/lock_deps.py: CodeBuild log → per-venv constraint files; build sources include constraints/."""

import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "infra"))
import build_image  # noqa: E402
import lock_deps  # noqa: E402

LOG = """#5 [stage-1 2/9] RUN apt-get update && pip3 install --no-cache-dir boto3 "huggingface_hub>=0.36"
#5 12.1 Successfully installed boto3-1.43.1 botocore-1.43.1 huggingface_hub-2.4.0
#7 [stage-1 4/9] RUN python3 -m venv /opt/venv && /opt/venv/bin/pip install torch==2.10.0 einops
#7 40.2 Successfully installed torch-2.10.0+cu128 einops-0.8.2 Pillow-11.0.0
#8 [stage-1 5/9] RUN /opt/venv/bin/pip install "einops==0.7.0" x_transformers==2.11.24
#8 9.9 Successfully installed einops-0.7.0 x_transformers-2.11.24
#9 [stage-1 6/9] RUN python3 -m venv /opt/venv-speech && /opt/venv-speech/bin/pip install transformers==4.57.6
#9 20.0 Successfully installed transformers-4.57.6 nvidia-cudnn-cu12-9.10.2.21
"""


class LockTests(unittest.TestCase):
    def test_parse_attributes_steps_to_interpreters(self):
        locked, notes = lock_deps.parse_log(LOG.splitlines())
        self.assertEqual(locked["system"]["huggingface-hub"], "2.4.0")
        self.assertEqual(locked["venv"]["torch"], "2.10.0+cu128")
        self.assertEqual(locked["venv"]["pillow"], "11.0.0")
        self.assertEqual(locked["venv"]["x-transformers"], "2.11.24")
        self.assertEqual(locked["venv-speech"], {"transformers": "4.57.6", "nvidia-cudnn-cu12": "9.10.2.21"})
        # einops changes between steps → left to the Dockerfile pin, not locked
        self.assertNotIn("einops", locked["venv"])
        self.assertTrue(any("einops changes version" in n for n in notes))

    def test_unpinned_detects_floating_packages(self):
        df = 'RUN pip install "einops==0.7.0" "huggingface_hub>=0.36" X_Transformers==2.11.24'
        self.assertEqual(lock_deps.unpinned(["einops", "huggingface-hub", "x-transformers"], df), ["huggingface-hub"])

    def test_write_and_dockerfile_wiring(self):
        with tempfile.TemporaryDirectory() as d:
            files = lock_deps.write_constraints(Path(d), {"venv": {"b": "2", "a": "1"}}, "proj:1")
            self.assertEqual(files[0].read_text().splitlines()[1:], ["a==1", "b==2"])
        df = (ROOT / "video" / "sdcpp" / "Dockerfile").read_text()
        self.assertIn("COPY video/sdcpp/constraints/ /opt/constraints/", df)
        for venv in ("venv", "venv-speech", "venv-cosy"):
            self.assertIn(f"constraint = /opt/constraints/{venv}.txt", df)
            self.assertTrue((ROOT / "video" / "sdcpp" / "constraints" / f"{venv}.txt").is_file())
        self.assertIn("constraint = /opt/constraints/system.txt", df)

    def test_build_sources_include_constraints(self):
        arcs = [a for a, _ in build_image.source_files("video-plus")]
        self.assertIn("video/sdcpp/constraints/venv.txt", arcs)
        self.assertFalse(any("__pycache__" in a for a in arcs))


if __name__ == "__main__":
    unittest.main()
