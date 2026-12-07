"""Shared runtime for all Kiloframe SageMaker / local workers (image, video, music).

Provides:
  * Storage interface + S3Storage / LocalStorage (outputs, progress, cancel signal, input fetch)
  * ProgressReporter: throttled progress JSON with per-model stage ranges, monotonic overall progress,
    throttled cancel polling
  * fetch_uri(): resolve s3:// | data: inputs to local files (file / http(s) only with STUDIO_ALLOW_LOCAL_INPUTS=1)

Conventions (per module prefix P = "image" | "video" | "music"):
  P/input/<task_id>.json, P/outputs/<task_id>/..., P/progress/<task_id>.json, P/cancel/<task_id>

Dependency-free except boto3 (imported lazily).
"""

from __future__ import annotations

import base64
import datetime as _dt
import json
import logging
import mimetypes
import os
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.parse
import urllib.request
from pathlib import Path

logger = logging.getLogger("studio_runtime")

PROGRESS_INTERVAL = float(os.environ.get("STUDIO_PROGRESS_INTERVAL", "2"))
CANCEL_INTERVAL = float(os.environ.get("STUDIO_CANCEL_INTERVAL", "5"))


def now_iso():
    return _dt.datetime.now(_dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def split_s3(uri):
    u = urllib.parse.urlparse(uri)
    if u.scheme != "s3":
        raise ValueError(f"not an s3 uri: {uri}")
    return u.netloc, u.path.lstrip("/")


# --------------------------------------------------------------------------------------------
# Storage
# --------------------------------------------------------------------------------------------
class Storage:
    """Interface: where outputs, progress and cancel signals live."""

    def write_bytes(self, name: str, data: bytes, content_type: str = "application/octet-stream") -> str:
        raise NotImplementedError

    def write_file(self, name: str, path: str, content_type: str = "application/octet-stream") -> str:
        raise NotImplementedError

    def put_progress(self, doc: dict) -> None:
        raise NotImplementedError

    def is_cancelled(self) -> bool:
        return False

    def artifacts_prefix(self) -> str | None:
        return None

    def ref(self, uri: str) -> dict:
        """Reference dict for an output written by this storage ({"s3_uri"} or {"path"})."""
        raise NotImplementedError

    # Backwards-compatible name used by the music runner.
    def audio_ref(self, uri: str) -> dict:
        return self.ref(uri)

    def s3_client(self):
        return None


class S3Storage(Storage):
    def __init__(self, payload: dict, client=None, default_prefix: str = "music"):
        out = payload.get("output") or {}
        if not out.get("bucket"):
            raise ValueError("output.bucket is required")
        self.bucket = out["bucket"]
        self.prefix = (out.get("prefix") or f"{default_prefix}/outputs/{payload.get('task_id')}").strip("/")
        self.progress = payload.get("progress") or None
        self.cancel = payload.get("cancel") or None
        if client is None:
            import boto3

            client = boto3.client("s3")
        self.s3 = client

    def _key(self, name):
        return f"{self.prefix}/{name}"

    def write_bytes(self, name, data, content_type="application/octet-stream"):
        key = self._key(name)
        self.s3.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=content_type)
        return f"s3://{self.bucket}/{key}"

    def write_file(self, name, path, content_type="application/octet-stream"):
        key = self._key(name)
        self.s3.upload_file(path, self.bucket, key, ExtraArgs={"ContentType": content_type})
        return f"s3://{self.bucket}/{key}"

    def put_progress(self, doc):
        if not self.progress:
            return
        try:
            self.s3.put_object(
                Bucket=self.progress["bucket"],
                Key=self.progress["key"],
                Body=json.dumps(doc).encode("utf-8"),
                ContentType="application/json",
            )
        except Exception as exc:  # progress must never break generation
            logger.warning("progress upload failed: %s", exc)

    def is_cancelled(self):
        if not self.cancel:
            return False
        try:
            self.s3.head_object(Bucket=self.cancel["bucket"], Key=self.cancel["key"])
            return True
        except Exception as exc:
            code = getattr(exc, "response", {}).get("Error", {}).get("Code") if hasattr(exc, "response") else None
            if code not in (None, "404", "NoSuchKey", "NotFound"):
                logger.warning("cancel check failed: %s", exc)
            return False

    def artifacts_prefix(self):
        return f"s3://{self.bucket}/{self.prefix}/"

    def ref(self, uri):
        return {"s3_uri": uri}

    def s3_client(self):
        return self.s3


class LocalStorage(Storage):
    """Writes into out_dir; progress goes to an emit callback (JSON lines on stdout)."""

    def __init__(self, out_dir, emit=None, cancel_event: threading.Event | None = None):
        self.out_dir = Path(out_dir)
        self.out_dir.mkdir(parents=True, exist_ok=True)
        self.emit = emit
        self.cancel_event = cancel_event or threading.Event()

    def write_bytes(self, name, data, content_type="application/octet-stream"):
        path = self.out_dir / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        return str(path.resolve())

    def write_file(self, name, path, content_type="application/octet-stream"):
        dest = self.out_dir / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        if Path(path).resolve() != dest.resolve():
            shutil.copyfile(path, dest)
        return str(dest.resolve())

    def put_progress(self, doc):
        if self.emit:
            self.emit({"type": "progress", **doc})

    def is_cancelled(self):
        return self.cancel_event.is_set() or (self.out_dir / "CANCEL").exists()

    def artifacts_prefix(self):
        return str(self.out_dir.resolve())

    def ref(self, uri):
        return {"path": uri}


# --------------------------------------------------------------------------------------------
# Input fetching
# --------------------------------------------------------------------------------------------
def guess_ext(uri, content_type=None, default=".bin"):
    path = urllib.parse.urlparse(uri).path
    ext = os.path.splitext(path)[1]
    if ext and len(ext) <= 6:
        return ext
    if content_type:
        return mimetypes.guess_extension(content_type.split(";")[0].strip()) or default
    return default


def local_inputs_allowed() -> bool:
    """Local paths / file:// and http(s) inputs are off by default: the studio only sends s3:// (and data:) URIs, and
    accepting arbitrary paths or URLs from a job payload would let a request read container files or reach internal
    endpoints (SSRF). Set STUDIO_ALLOW_LOCAL_INPUTS=1 only for local development and tests."""
    return os.environ.get("STUDIO_ALLOW_LOCAL_INPUTS") == "1"


def fetch_uri(uri: str, dest_dir: str, s3_client=None, name: str = "input", timeout=120) -> str:
    """Download/resolve an input URI to a local file path. Accepts s3:// and data: URIs; local paths and http(s) only
    when local_inputs_allowed()."""
    dest_dir = Path(dest_dir)
    dest_dir.mkdir(parents=True, exist_ok=True)
    parsed = urllib.parse.urlparse(str(uri))
    scheme = parsed.scheme.lower()
    if scheme == "data":
        header, _, data = uri.partition(",")
        ctype = header[5:].split(";")[0] or "application/octet-stream"
        raw = base64.b64decode(data) if ";base64" in header else urllib.parse.unquote_to_bytes(data)
        path = dest_dir / f"{name}{mimetypes.guess_extension(ctype) or '.bin'}"
        path.write_bytes(raw)
        return str(path)
    if scheme == "s3":
        if s3_client is None:
            import boto3

            s3_client = boto3.client("s3")
        bucket, key = split_s3(uri)
        path = dest_dir / f"{name}{guess_ext(uri)}"
        s3_client.download_file(bucket, key, str(path))
        return str(path)
    if scheme in {"file", "", "http", "https"} and not local_inputs_allowed():
        raise ValueError(f"unsupported input URI scheme {scheme or 'path'!r}: inputs must be s3:// or data: URIs")
    if scheme == "file" or scheme == "":
        local = urllib.request.url2pathname(parsed.path) if scheme == "file" else uri
        if not Path(local).is_file():
            raise FileNotFoundError(local)
        return str(Path(local).resolve())
    if scheme in {"http", "https"}:
        with urllib.request.urlopen(uri, timeout=timeout) as resp:  # noqa: S310 # nosec B310 - scheme checked to be http/https just above; only with STUDIO_ALLOW_LOCAL_INPUTS=1 (local development)  # nosemgrep: dynamic-urllib-use-detected
            path = dest_dir / f"{name}{guess_ext(uri, resp.headers.get('Content-Type'))}"
            with open(path, "wb") as fh:
                shutil.copyfileobj(resp, fh)
        return str(path)
    raise ValueError(f"unsupported uri scheme: {scheme}")


def to_data_url(path: str) -> str:
    ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
    return f"data:{ctype};base64,{base64.b64encode(Path(path).read_bytes()).decode()}"


def presign_s3(uri: str, s3_client=None, expires=3600) -> str:
    if s3_client is None:
        import boto3

        s3_client = boto3.client("s3")
    bucket, key = split_s3(uri)
    return s3_client.generate_presigned_url("get_object", Params={"Bucket": bucket, "Key": key}, ExpiresIn=expires)


def make_workdir(prefix="studio-"):
    return tempfile.mkdtemp(prefix=prefix)


# --------------------------------------------------------------------------------------------
# Progress tracking
# --------------------------------------------------------------------------------------------
# default stage layout (music generation); other runners pass their own stage_ranges
MUSIC_STAGE_RANGES = {
    "loading": (0.0, 0.05),
    "planning": (0.05, 0.25),
    "semantic": (0.25, 0.75),
    "synthesizing": (0.75, 0.90),
    "decoding": (0.90, 0.97),
    "uploading": (0.97, 1.0),
    "done": (1.0, 1.0),
}


class ProgressReporter:
    """Throttled progress publisher with ordered stages and monotonic overall progress."""

    def __init__(
        self,
        task_id,
        storage: Storage,
        interval=None,
        cancel_interval=None,
        stage_ranges=None,
        token_cap=0.95,
        model=None,
    ):
        self.task_id = task_id
        self.model = model
        self.storage = storage
        self.interval = PROGRESS_INTERVAL if interval is None else interval
        self.cancel_interval = CANCEL_INTERVAL if cancel_interval is None else cancel_interval
        self.stage_ranges = dict(stage_ranges or MUSIC_STAGE_RANGES)
        self.stage_order = list(self.stage_ranges)
        self.token_cap = token_cap
        self.started = time.monotonic()
        self.lock = threading.RLock()
        self.stage = self.stage_order[0]
        self.stage_label = "Starting"
        self.completed = 0
        self.total = None
        self.unit = None
        self.fraction_override = None
        self.stage_started = self.started
        self.progress = 0.0
        self.last_sent = -1e9
        self.last_cancel_check = -1e9
        self.cancel_flag = False

    # -- cancellation ------------------------------------------------------------------------
    def cancelled(self) -> bool:
        if self.cancel_flag:
            return True
        now = time.monotonic()
        if now - self.last_cancel_check >= self.cancel_interval:
            self.last_cancel_check = now
            if self.storage.is_cancelled():
                self.cancel_flag = True
                logger.info("cancel signal observed for %s", self.task_id)
        return self.cancel_flag

    # -- state ---------------------------------------------------------------------------------
    def _stage_fraction(self):
        if self.stage == self.stage_order[-1] and self.stage == "done":
            return 1.0
        if self.fraction_override is not None:
            return max(0.0, min(self.fraction_override, 0.99))
        if self.total:
            frac = min(self.completed / self.total, 1.0)
            # Token stages rarely reach max_tokens; never claim the stage is finished early.
            if self.unit == "tokens":
                frac = min(frac, self.token_cap)
            return frac
        return 0.0

    def _overall(self):
        lo, hi = self.stage_ranges.get(self.stage, (0.0, 1.0))
        value = lo + (hi - lo) * self._stage_fraction()
        self.progress = max(self.progress, min(value, 1.0))  # monotonic
        return self.progress

    def doc(self, status="running", message=""):
        with self.lock:
            now = time.monotonic()
            stage_elapsed = now - self.stage_started
            tps = None
            if self.unit == "tokens" and stage_elapsed > 0:
                tps = round(self.completed / stage_elapsed, 2)
            return {
                "task_id": self.task_id,
                "model": self.model,
                "status": status,
                "stage": self.stage,
                "stage_label": self.stage_label,
                "progress": round(self._overall(), 4),
                "completed": int(self.completed),
                "total": self.total,
                "unit": self.unit,
                "tokens_per_second": tps,
                "elapsed": round(now - self.started, 2),
                "message": message,
                "updated_at": now_iso(),
            }

    def send(self, status="running", message="", force=False):
        with self.lock:
            now = time.monotonic()
            if not force and now - self.last_sent < self.interval:
                return
            self.last_sent = now
            doc = self.doc(status, message)
        self.storage.put_progress(doc)

    def set_stage(self, stage, label=None, total=None, unit=None, message=""):
        with self.lock:
            # Never move backwards in the overall pipeline.
            if self.stage_order.index(stage) < self.stage_order.index(self.stage):
                self.stage_label = label or self.stage_label
                return
            self.stage = stage
            self.stage_label = label or stage
            self.completed = 0
            self.total = total
            self.unit = unit
            self.fraction_override = None
            self.stage_started = time.monotonic()
        self.send(message=message or self.stage_label, force=True)

    def set_count(self, completed, total=None):
        with self.lock:
            if completed >= self.completed:
                self.completed = completed
            if total is not None:
                self.total = total
        self.send()

    def set_fraction(self, fraction, message=""):
        """Set the current stage's completion fraction directly (0..1)."""
        with self.lock:
            self.fraction_override = float(fraction)
        self.send(message=message)

    def finish(self, status, message=""):
        if status == "succeeded" and "done" in self.stage_ranges:
            self.set_stage("done", label="Done")
        self.send(status=status, message=message or status, force=True)


def failed_result(task_id, model, mode, error, storage=None, **extra):
    doc = {
        "task_id": task_id,
        "model": model,
        "mode": mode,
        "status": "failed",
        "error": error,
        "artifacts_prefix": storage.artifacts_prefix() if storage else None,
    }
    doc.update(extra)
    return doc


def ffprobe_meta(path):
    """{width, height, fps, seconds} of a video file via ffprobe ({} when ffprobe is missing or fails)."""
    meta = {}
    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        return meta
    try:
        # semgrep: argument list (no shell) to a fixed program; inputs are runtime-created temp paths / option values
        proc = subprocess.run(
            [ffprobe, "-v", "error", "-print_format", "json", "-show_streams", "-show_format", path],  # nosemgrep
            capture_output=True,
            timeout=60,
        )
        info = json.loads(proc.stdout or b"{}")
        for st in info.get("streams", []):
            if st.get("codec_type") == "video" and "width" not in meta:
                meta["width"], meta["height"] = st.get("width"), st.get("height")
                rate = st.get("avg_frame_rate") or st.get("r_frame_rate") or ""
                if "/" in rate:
                    n, d = rate.split("/")
                    if float(d):
                        meta["fps"] = round(float(n) / float(d), 3)
        dur = (info.get("format") or {}).get("duration")
        if dur:
            meta["seconds"] = round(float(dur), 3)
    except Exception as exc:
        logger.warning("ffprobe failed: %s", exc)
    return meta
