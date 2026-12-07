"""MiniMax-H3 (text/frames/reference -> video + audio) job runner, talking to an SGLang server.

SGLang serves MiniMax-H3 with an OpenAI-style video API:
  POST /v1/videos                 {"task","prompt","conditions":[...],"target":{...},"seed"} -> {"id"}
  GET  /v1/videos/{id}            -> {"status": queued|in_progress|completed|failed, "progress"?: ...}
  GET  /v1/videos/{id}/content    -> mp4 (24 fps, 32 kHz stereo audio, 768p short edge)
Variant fl2va handles t2va + fl2va; ref2va needs its own server (--model-variant ref2va).

Used by extensions/h3/byoc/serve.py (SageMaker, S3Storage) and extensions/h3/local_worker.py (LocalStorage).
Contract: see extensions/h3/README.md.
"""

from __future__ import annotations

import json
import logging
import os
import shutil
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

try:
    import studio_runtime as rt
except ImportError:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "common"))
    import studio_runtime as rt

logger = logging.getLogger("h3_runner")

STAGE_RANGES = {
    "loading": (0.0, 0.02),
    "encoding": (0.02, 0.10),
    "denoising": (0.10, 0.92),
    "decoding": (0.92, 0.97),
    "uploading": (0.97, 1.0),
    "done": (1.0, 1.0),
}
TASKS = {"t2va", "fl2va", "ref2va"}
COND_TYPES = {"image", "video", "audio"}
COND_ROLES = {"keyframe", "reference"}


def _env_float(name, default):
    try:
        return float(os.environ.get(name, default))
    except ValueError:
        return float(default)


def server_urls():
    return {
        "fl2va": os.environ.get("H3_SGLANG_URL", "http://127.0.0.1:30010").rstrip("/"),
        "ref2va": os.environ.get("H3_SGLANG_REF2VA_URL", "http://127.0.0.1:30011").rstrip("/"),
    }


def url_for_task(task, urls=None):
    urls = urls or server_urls()
    variant = "ref2va" if task == "ref2va" else "fl2va"
    if variant not in urls:
        raise ValueError(
            f"task {task} needs an SGLang server with --model-variant {variant} (enable it via H3_VARIANTS)"
        )
    return urls[variant]


# --------------------------------------------------------------------------------------------
# HTTP helpers (stdlib only)
# --------------------------------------------------------------------------------------------
def _http_only(url):
    """The SGLang servers are plain http(s) URLs; refuse file:// and custom schemes before urllib sees them."""
    if urllib.parse.urlsplit(url).scheme not in ("http", "https"):
        raise ValueError(f"refusing non-http(s) URL: {url}")
    return url


def http_json(method, url, body=None, timeout=60):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(
        _http_only(url),
        data=data,
        method=method,
        headers={"Content-Type": "application/json", "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 # nosec B310 - local sglang, scheme checked by _http_only  # nosemgrep: dynamic-urllib-use-detected
        raw = resp.read()
        return json.loads(raw) if raw else {}


def http_download(url, dest, timeout=600):
    with urllib.request.urlopen(_http_only(url), timeout=timeout) as resp, open(dest, "wb") as fh:  # noqa: S310 # nosec B310 - scheme checked by _http_only  # nosemgrep: dynamic-urllib-use-detected
        shutil.copyfileobj(resp, fh)
    return dest


def healthy(base_url, timeout=5):
    try:
        with urllib.request.urlopen(_http_only(f"{base_url}/health"), timeout=timeout) as resp:  # noqa: S310 # nosec B310 - scheme checked by _http_only  # nosemgrep: dynamic-urllib-use-detected
            return 200 <= resp.status < 300
    except Exception:
        return False


# --------------------------------------------------------------------------------------------
# Request preparation
# --------------------------------------------------------------------------------------------
def resolve_task(task, conditions):
    task = (task or "auto").lower()
    if task != "auto":
        if task not in TASKS:
            raise ValueError("request.task must be auto, t2va, fl2va or ref2va")
        return task
    if not conditions:
        return "t2va"
    if all(c.get("type") == "image" and (c.get("role") or "keyframe") == "keyframe" for c in conditions):
        return "fl2va"
    return "ref2va"


def validate(payload):
    if not isinstance(payload, dict) or not payload.get("task_id"):
        raise ValueError("task_id is required")
    req = payload.get("request") or {}
    if not isinstance(req.get("prompt"), str) or not req["prompt"].strip():
        raise ValueError("request.prompt is required")
    conditions = req.get("conditions") or []
    if not isinstance(conditions, list):
        raise ValueError("request.conditions must be a list")
    for c in conditions:
        if c.get("type") not in COND_TYPES:
            raise ValueError("condition.type must be image, video or audio")
        if not c.get("uri"):
            raise ValueError("condition.uri is required")
        if c.get("role") and c["role"] not in COND_ROLES:
            raise ValueError("condition.role must be keyframe or reference")
    target = dict(req.get("target") or {})
    if "duration_seconds" in target and target["duration_seconds"] is not None:
        d = float(target["duration_seconds"])
        if not 4 <= d <= 15:
            raise ValueError("target.duration_seconds must be within 4..15")
    task = resolve_task(req.get("task"), conditions)
    if task == "t2va" and conditions:
        raise ValueError("t2va does not take conditions")
    return task, req, conditions, target


def prepare_condition(cond, index, workdir, mode, s3_client=None):
    """Turn a payload condition into the URI SGLang receives, per H3_CONDITION_MODE.

    path      download to a local file and pass the absolute path (SGLang must share the filesystem)
    presigned s3:// -> presigned https URL; https passes through; file/data fall back to path
    dataurl   inline base64 data URL (simple, but large videos make big requests)
    NOTE: which URI forms SGLang's MiniMax-H3 endpoint accepts is not fully documented; `path`
    is the safest when SGLang runs on the same host (the BYOC image and local worker both do).
    """
    uri = cond["uri"]
    scheme = urllib.parse.urlparse(uri).scheme.lower()
    out = {k: v for k, v in cond.items() if k in {"type", "role", "frame_index"} and v is not None}
    out.setdefault("role", "keyframe" if cond["type"] == "image" else "reference")
    name = f"cond{index}_{cond['type']}"
    if mode == "presigned":
        if scheme == "s3":
            out["uri"] = rt.presign_s3(uri, s3_client)
        elif scheme in {"http", "https"}:
            out["uri"] = uri
        else:
            out["uri"] = rt.fetch_uri(uri, workdir, s3_client, name)
    elif mode == "dataurl":
        out["uri"] = uri if scheme == "data" else rt.to_data_url(rt.fetch_uri(uri, workdir, s3_client, name))
    elif mode == "path":
        out["uri"] = rt.fetch_uri(uri, workdir, s3_client, name)
    else:
        raise ValueError("H3_CONDITION_MODE must be path, presigned or dataurl")
    return out


# --------------------------------------------------------------------------------------------
# Progress mapping
# --------------------------------------------------------------------------------------------
def _numeric_progress(status_doc):
    """Return 0..1 from SGLang status if present (accepts 0..1 or 0..100, or step counts)."""
    for key in ("progress", "percent", "percentage"):
        v = status_doc.get(key)
        if isinstance(v, dict):
            done, total = v.get("current") or v.get("step") or v.get("completed"), v.get("total")
            if isinstance(done, (int, float)) and isinstance(total, (int, float)) and total > 0:
                return max(0.0, min(done / total, 1.0))
            v = v.get("value") or v.get("progress")
        if isinstance(v, (int, float)):
            return max(0.0, min(v / 100.0 if v > 1 else float(v), 1.0))
    step, total = status_doc.get("step") or status_doc.get("current_step"), status_doc.get("total_steps")
    if isinstance(step, (int, float)) and isinstance(total, (int, float)) and total > 0:
        return max(0.0, min(step / total, 1.0))
    return None


def map_generation_progress(p):
    """Map an SGLang 0..1 fraction onto encoding/denoising/decoding stages -> (stage, stage_fraction)."""
    lo, hi = STAGE_RANGES["encoding"][0], STAGE_RANGES["decoding"][1]
    overall = lo + (hi - lo) * max(0.0, min(p, 1.0))
    for stage in ("encoding", "denoising", "decoding"):
        a, b = STAGE_RANGES[stage]
        if overall < b or stage == "decoding":
            return stage, (overall - a) / (b - a) if b > a else 1.0
    return "decoding", 1.0


def _error_text(doc):
    err = doc.get("error") or doc.get("message") or doc.get("detail")
    if isinstance(err, dict):
        err = err.get("message") or json.dumps(err)
    return str(err) if err else "SGLang reported failure"


ffprobe_meta = rt.ffprobe_meta  # shared with the public video runners


def try_cancel(base_url, video_id):
    for method, path in (("DELETE", f"/v1/videos/{video_id}"), ("POST", f"/v1/videos/{video_id}/cancel")):
        try:
            http_json(method, base_url + path, {} if method == "POST" else None, timeout=10)
            logger.info("sglang cancel via %s %s succeeded", method, path)
            return True
        except Exception as exc:
            logger.info("sglang cancel via %s %s not available: %s", method, path, exc)
    return False


# --------------------------------------------------------------------------------------------
# Job execution
# --------------------------------------------------------------------------------------------
def run_job(
    payload: dict,
    storage: rt.Storage,
    reporter: rt.ProgressReporter | None = None,
    urls: dict | None = None,
    poll_interval: float | None = None,
) -> dict:
    """Run one H3 job against SGLang. Never raises; returns the RESULT document."""
    task_id = str(payload.get("task_id") or "unknown")
    reporter = reporter or rt.ProgressReporter(task_id, storage, stage_ranges=STAGE_RANGES, model="h3")
    poll = _env_float("H3_POLL_INTERVAL", 2) if poll_interval is None else poll_interval
    expected = _env_float("H3_EXPECTED_SECONDS", 600)
    timeout = _env_float("H3_TIMEOUT_SECONDS", 3600)
    health_timeout = _env_float("H3_HEALTH_TIMEOUT", 60)
    mode_env = os.environ.get("H3_CONDITION_MODE", "presigned").lower()
    result = {
        "task_id": task_id,
        "model": "h3",
        "mode": None,
        "status": "failed",
        "video": None,
        "artifacts_prefix": None,
        "sglang_id": None,
        "timing": {},
        "error": None,
    }
    start = time.perf_counter()
    workdir = tempfile.mkdtemp(prefix="h3-")
    base_url, video_id = None, None
    try:
        task, req, conditions, target = validate(payload)
        result["mode"] = task
        base_url = url_for_task(task, urls)
        reporter.set_stage("loading", label="Waiting for SGLang")
        deadline = time.monotonic() + health_timeout
        while not healthy(base_url):
            if reporter.cancelled():
                raise InterruptedError("Cancelled before submit")
            if time.monotonic() > deadline:
                raise RuntimeError(f"SGLang server for {task} not healthy at {base_url}")
            time.sleep(min(poll, 2))

        reporter.set_stage("encoding", label="Preparing conditions")
        prepared = [prepare_condition(c, i, workdir, mode_env, storage.s3_client()) for i, c in enumerate(conditions)]
        body = {"task": task, "prompt": req["prompt"], "conditions": prepared}
        if target:
            body["target"] = target
        if req.get("seed") is not None:
            body["seed"] = int(req["seed"])
        submitted = http_json("POST", f"{base_url}/v1/videos", body)
        video_id = submitted.get("id")
        if not video_id:
            raise RuntimeError(f"SGLang did not return a video id: {submitted}")
        result["sglang_id"] = video_id
        reporter.set_stage("encoding", label="Queued")
        gen_start = time.monotonic()

        while True:
            if reporter.cancelled():
                try_cancel(base_url, video_id)
                raise InterruptedError("Cancelled during generation")
            if time.monotonic() - gen_start > timeout:
                try_cancel(base_url, video_id)
                raise TimeoutError(f"generation exceeded {timeout:.0f}s")
            try:
                doc = http_json("GET", f"{base_url}/v1/videos/{video_id}")
            except urllib.error.URLError as exc:
                logger.warning("status poll failed: %s", exc)
                time.sleep(poll)
                continue
            status = str(doc.get("status") or "").lower()
            if status in {"completed", "succeeded", "success"}:
                break
            if status in {"failed", "error", "cancelled", "canceled"}:
                raise RuntimeError(_error_text(doc))
            p = _numeric_progress(doc)
            if p is None:
                elapsed = time.monotonic() - gen_start
                p = 0.0 if status == "queued" else min(elapsed / expected, 0.97) if expected > 0 else 0.0
            stage, frac = map_generation_progress(p)
            label = {
                "encoding": "Encoding conditions" if status != "queued" else "Queued",
                "denoising": "Generating video + audio",
                "decoding": "Decoding video",
            }[stage]
            if stage != reporter.stage:
                reporter.set_stage(stage, label=label)
            reporter.set_fraction(frac, message=status)
            time.sleep(poll)

        reporter.set_stage("uploading", label="Downloading video")
        local_mp4 = os.path.join(workdir, "video.mp4")
        http_download(f"{base_url}/v1/videos/{video_id}/content", local_mp4)
        meta = ffprobe_meta(local_mp4)
        uri = storage.write_file("video.mp4", local_mp4, "video/mp4")
        reporter.set_fraction(0.6)
        storage.write_bytes(
            "request.json",
            json.dumps(
                {
                    "payload_request": req,
                    "sglang_request": {
                        **body,
                        "conditions": [
                            {k: (v if k != "uri" or len(str(v)) < 2048 else "<inline>") for k, v in c.items()}
                            for c in body["conditions"]
                        ],
                    },
                },
                ensure_ascii=False,
                indent=2,
            ).encode(),
            "application/json",
        )
        result["video"] = {
            **storage.ref(uri),
            "format": "mp4",
            "seconds": meta.get("seconds"),
            "width": meta.get("width"),
            "height": meta.get("height"),
            "fps": meta.get("fps", 24),
        }
        result["status"] = "succeeded"
    except InterruptedError as exc:
        result["status"] = "cancelled"
        result["error"] = str(exc) or "cancelled"
    except Exception as exc:
        logger.exception("H3 job %s failed", task_id)
        result["status"] = "failed"
        result["error"] = f"{type(exc).__name__}: {exc}"
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
    result["timing"]["e2e_seconds"] = round(time.perf_counter() - start, 3)
    result["artifacts_prefix"] = storage.artifacts_prefix()
    if result["status"] == "succeeded":
        try:
            storage.write_bytes(
                "result.json", json.dumps(result, ensure_ascii=False, indent=2).encode(), "application/json"
            )
        except Exception as exc:
            logger.warning("could not write result.json: %s", exc)
    reporter.finish(result["status"], result["error"] or "done")
    return result
