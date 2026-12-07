"""Lip-sync request validation, audio fitting and the MediaPipe → LatentSync landmark mapping (no torch needed)."""

import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
for p in (ROOT / "video" / "sdcpp", ROOT / "image", ROOT / "common", ROOT / "infra", ROOT):
    sys.path.insert(0, str(p))
import lipsync  # noqa: E402

try:
    import numpy as np  # noqa: E402
except ImportError:  # pragma: no cover
    np = None


class ValidateTests(unittest.TestCase):
    def test_defaults(self):
        r = lipsync.validate({"input": {"uri": "s3://b/v.mp4"}, "audio": {"uri": "s3://b/a.mp3"}})
        self.assertEqual(
            r,
            {
                "video": "s3://b/v.mp4",
                "audio": "s3://b/a.mp3",
                "fit": "video",
                "audio_offset": 0.0,
                "steps": 20,
                "guidance": 1.5,
                "seed": 1247,
            },
        )

    def test_bad(self):
        ok = {"input": {"uri": "v"}, "audio": {"uri": "a"}}
        for patch in (
            {"input": {}},
            {"audio": {}},
            {"fit": "loop"},
            {"audio_offset": -1},
            {"steps": 2},
            {"steps": 80},
            {"guidance": 0.5},
            {"guidance": 4},
        ):
            with self.assertRaises(ValueError, msg=patch):
                lipsync.validate({**ok, **patch})

    def test_seed_zero_kept(self):
        r = lipsync.validate({"input": {"uri": "v"}, "audio": {"uri": "a"}, "seed": 0})
        self.assertEqual(r["seed"], 0)


class FitTests(unittest.TestCase):
    def test_output_seconds(self):
        self.assertEqual(lipsync.output_seconds(6.0, 30.0, "video"), 6.0)
        self.assertEqual(lipsync.output_seconds(6.0, 3.0, "video"), 6.0)  # audio padded with silence
        self.assertEqual(lipsync.output_seconds(6.0, 9.5, "audio"), 9.5)
        self.assertEqual(lipsync.output_seconds(6.0, 500.0, "audio"), lipsync.MAX_SECONDS)
        with self.assertRaises(ValueError):
            lipsync.output_seconds(6.0, 0.0, "audio")

    def test_audio_args_trim_and_pad(self):
        a = lipsync.audio_ffmpeg_args("in.mp3", "out.wav", 12.5, 6.0)
        self.assertEqual(a[a.index("-ss") + 1], "12.500")
        self.assertEqual(a[a.index("-t") + 1], "6.000")
        self.assertIn("apad=whole_dur=6.000", a)
        self.assertEqual(a[a.index("-ar") + 1], "16000")
        self.assertEqual(a[a.index("-ac") + 1], "1")
        self.assertEqual(a[-1], "out.wav")


@unittest.skipIf(np is None, "numpy not installed")
class LandmarkMappingTests(unittest.TestCase):
    def setUp(self):
        import lipsync_face_detector as fd

        self.fd = fd
        pts = np.zeros((478, 2))
        pts[fd.BROW_A] = (300, 200)  # subject's right brow, image right in this synthetic frame
        pts[fd.BROW_B] = (200, 200)
        pts[fd.NOSE_MID] = (250, 260)
        self.pts = pts

    def test_slots_follow_image_left_right(self):
        lmk = self.fd.to_landmark_106(self.pts)
        self.assertEqual(lmk.shape, (106, 2))
        # the exact expressions LatentSync's ImageProcessor.affine_transform uses
        left = np.mean(lmk[[43, 48, 49, 51, 50]], axis=0)
        right = np.mean(lmk[101:106], axis=0)
        nose = np.mean(lmk[[74, 77, 83, 86]], axis=0)
        self.assertEqual(tuple(left), (200, 200))
        self.assertEqual(tuple(right), (300, 200))
        self.assertEqual(tuple(nose), (250, 260))

    def test_bbox_clamped(self):
        pts = np.tile([[50.0, 50.0]], (478, 1))
        pts[self.fd.FACE_OVAL[:18]] = (-10, -5)
        pts[self.fd.FACE_OVAL[18:]] = (120, 200)
        x1, y1, x2, y2 = self.fd.face_bbox(pts, 100, 180)
        self.assertEqual((x1, y1), (0, 0))
        self.assertEqual((x2, y2), (100, 180))


class WiringTests(unittest.TestCase):
    def test_serve_dispatch_and_capabilities(self):
        src = (ROOT / "video" / "sdcpp" / "serve.py").read_text()
        self.assertIn('task == "lipsync"', src)
        self.assertIn("lipsync.run_lipsync(payload, storage)", src)
        self.assertIn('("upscale", "lipsync")', src)

    def test_dockerfile_replaces_insightface(self):
        df = (ROOT / "video" / "sdcpp" / "Dockerfile").read_text()
        self.assertIn(",lipsync,", df)
        self.assertIn("cp /tmp/lipsync_face_detector.py latentsync/utils/face_detector.py", df)
        self.assertNotIn("insightface==", df)
        self.assertIn("LATENTSYNC_REF=a229c3948406bc2cf6eaf4873e662e70c6a04746", df)
        self.assertIn("64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff  face_landmarker.task", df)
        self.assertRegex(df, r"COPY [^\n]*video/sdcpp/lipsync\.py[^\n]* /opt/program/")
        # whisper/audio.py imports ffmpeg-python; a failing import check must fail the build
        self.assertIn('"ffmpeg-python==0.2.0"', df)
        self.assertIn("fi && rm -f /tmp/lipsync_face_detector.py", df)
        self.assertNotIn("fi; rm -f /tmp/lipsync_face_detector.py", df)

    def test_pinned_revisions(self):
        self.assertEqual(len(lipsync.WEIGHTS_REV), 40)
        self.assertEqual(len(lipsync.VAE_REV), 40)


if __name__ == "__main__":
    unittest.main()
