"""Drop-in replacement for LatentSync's latentsync/utils/face_detector.py using MediaPipe Face Landmarker.

Why: upstream detects faces with insightface (buffalo_l / 2d106det), whose model weights are licensed for
non-commercial research only. MediaPipe (code and the face_landmarker.task model) is Apache-2.0.

LatentSync's inference path only needs, per frame:
  * a face bbox (checked for None), and
  * three points from the insightface 106-point layout for the similarity warp in ImageProcessor.affine_transform:
      mean(lmk[[43, 48, 49, 51, 50]])  image-left eyebrow centre
      mean(lmk[101:106])               image-right eyebrow centre
      mean(lmk[[74, 77, 83, 86]])      nose centre (mid nose)
Brief misses (occlusion, motion blur) reuse the last detection for up to HOLD_FRAMES frames instead of failing the
whole job like upstream does. So __call__ returns the same (bbox, landmark_2d_106) shape as upstream, with exactly those indices filled from
MediaPipe's 478-point mesh; every other index is unused by inference and left at the nose centre.
The model file is baked into the image (sha256-checked) at LIPSYNC_FACE_MODEL.
"""

import os

import numpy as np

FACE_MODEL = os.environ.get("LIPSYNC_FACE_MODEL", "/opt/models/face_landmarker.task")

# MediaPipe Face Mesh indices
BROW_A = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46]
BROW_B = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276]
NOSE_MID = [197, 195, 5, 4]
FACE_OVAL = [
    10,
    338,
    297,
    332,
    284,
    251,
    389,
    356,
    454,
    323,
    361,
    288,
    397,
    365,
    379,
    378,
    400,
    377,
    152,
    148,
    176,
    149,
    150,
    136,
    172,
    58,
    132,
    93,
    234,
    127,
    162,
    21,
    54,
    103,
    67,
    109,
]
# insightface-106 slots that LatentSync reads
SLOT_LEFT_BROW = [43, 48, 49, 51, 50]
SLOT_RIGHT_BROW = [101, 102, 103, 104, 105]
SLOT_NOSE = [74, 77, 83, 86]
HOLD_FRAMES = int(os.environ.get("LIPSYNC_FACE_HOLD_FRAMES", "12"))


def to_landmark_106(pts: np.ndarray) -> np.ndarray:
    """pts: (478, 2) pixel coords from MediaPipe → (106, 2) int array with LatentSync's slots filled."""
    a, b = pts[BROW_A].mean(axis=0), pts[BROW_B].mean(axis=0)
    left, right = (a, b) if a[0] <= b[0] else (b, a)
    nose = pts[NOSE_MID].mean(axis=0)
    lmk = np.tile(nose, (106, 1))
    lmk[SLOT_LEFT_BROW] = left
    lmk[SLOT_RIGHT_BROW] = right
    lmk[SLOT_NOSE] = nose
    return np.round(lmk).astype(np.int_)


def face_bbox(pts: np.ndarray, f_w: int, f_h: int):
    """Lower-face-friendly bbox like upstream: from the face oval, extended 10% down and 5% sideways."""
    oval = pts[FACE_OVAL]
    x1, y1 = oval.min(axis=0)
    x2, y2 = oval.max(axis=0)
    w = x2 - x1
    y2 += w * 0.1
    x1 -= w * 0.05
    x2 += w * 0.05
    return (max(0, int(x1)), max(0, int(y1)), min(f_w, int(x2)), min(f_h, int(y2)))


class FaceDetector:
    def __init__(self, device="cuda", max_faces=3):
        import mediapipe as mp  # noqa: PLC0415
        from mediapipe.tasks.python import BaseOptions, vision  # noqa: PLC0415

        self._mp = mp
        opts = vision.FaceLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=FACE_MODEL),
            running_mode=vision.RunningMode.IMAGE,
            num_faces=max_faces,
            min_face_detection_confidence=0.5,
            min_face_presence_confidence=0.5,
        )
        self.landmarker = vision.FaceLandmarker.create_from_options(opts)
        self._last, self._missed = None, 0

    def __call__(self, frame, threshold=0.5):
        """frame: HxWx3 uint8 RGB (LatentSync reads video with cv2 and converts to RGB)."""
        frame = np.ascontiguousarray(frame)
        f_h, f_w = frame.shape[:2]
        res = self.landmarker.detect(self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=frame))
        best, best_size = None, 0
        for face in res.face_landmarks or []:
            pts = np.array([(p.x * f_w, p.y * f_h) for p in face], dtype=np.float64)
            x1, y1, x2, y2 = face_bbox(pts, f_w, f_h)
            w, h = x2 - x1, y2 - y1
            if w < 50 or h < 80 or not 0.2 <= w / max(h, 1) <= 1.5:
                continue
            if w * h > best_size:
                best, best_size = (pts, (x1, y1, x2, y2)), w * h
        if best is None:
            self._missed += 1
            if self._last is not None and self._missed <= HOLD_FRAMES:
                return self._last
            return None, None
        pts, bbox = best
        self._last, self._missed = (bbox, to_landmark_106(pts)), 0
        return self._last

    def close(self):
        self.landmarker.close()
