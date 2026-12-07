"""SageMaker BYOC adapter for the public music image (ACE-Step 1.5).

GET /ping is 200 once the default engine (MUSIC_ENGINE, default ace-step) has loaded its staged weights; 503 while
loading, 500 with the error when loading failed. POST /invocations runs one job at a time; the payload may pick another
engine of this image ("engine": "<name>"), which is then loaded on first use.
Binds 0.0.0.0:8080 because SageMaker requires it inside the container's isolated network; no port is published.
"""

import json
import logging
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, "/opt/program")
sys.path.insert(0, "/opt/program/common")
import engines  # noqa: E402
import runner  # noqa: E402
import studio_runtime as rt  # noqa: E402

logging.basicConfig(level=os.environ.get("MUSIC_LOG_LEVEL", "INFO"))
log = logging.getLogger("music-serve")
LOCK = threading.Lock()  # one job (and one engine load) at a time per instance
CAPABILITIES = ["generate"]  # no "score": symbolic score planning is not part of this runtime
DEFAULT_ENGINE = os.environ.get("MUSIC_ENGINE", "ace-step").strip().lower()
STATE = {"engines": {}, "error": None, "ready": False}
FACTORIES = engines.ENGINES


def available():
    return sorted(FACTORIES)


def load_engine(name):
    """Loaded engine by name (cached). Raises ValueError for unknown names; load errors propagate."""
    if name not in FACTORIES:
        raise ValueError(f"unknown music engine {name!r}; this image provides: {', '.join(available())}")
    eng = STATE["engines"].get(name)
    if eng is None:
        eng = FACTORIES[name]()
        eng.load()
        STATE["engines"][name] = eng
    return eng


def engine_for(payload):
    """Engine requested by the payload (payload.engine / request.engine) or the image default."""
    req = payload.get("request") if isinstance(payload.get("request"), dict) else {}
    return str(payload.get("engine") or req.get("engine") or DEFAULT_ENGINE).strip().lower()


def warm_up():
    try:
        with LOCK:
            load_engine(DEFAULT_ENGINE)
        STATE["ready"] = True
        log.info("ready: %s", DEFAULT_ENGINE)
    except Exception as exc:  # surfaced on /ping and in job errors
        STATE["error"] = f"{type(exc).__name__}: {exc}"
        log.exception("warm-up failed")


def ping():
    """(status code, body) of GET /ping."""
    body = {
        "ready": STATE["ready"],
        "error": STATE["error"],
        "capabilities": CAPABILITIES,
        "engine": DEFAULT_ENGINE,
        "engines": available(),
    }
    return (500 if STATE["error"] else 200 if STATE["ready"] else 503), body


def invoke(payload, storage_factory=None):
    """Result document of POST /invocations (never raises)."""
    task_id = payload.get("task_id") if isinstance(payload, dict) else None
    try:
        if not isinstance(payload, dict):
            raise ValueError("payload must be a JSON object")
        storage = (storage_factory or (lambda p: rt.S3Storage(p, default_prefix="music")))(payload)
    except Exception as exc:  # noqa: BLE001
        return rt.failed_result(task_id, runner.MODEL, "generate", f"{type(exc).__name__}: {exc}", audio=None)
    name = engine_for(payload)
    with LOCK:
        try:
            eng = load_engine(name)
        except Exception as exc:  # noqa: BLE001
            log.exception("engine %s unavailable", name)
            result = rt.failed_result(
                task_id, runner.MODEL, "generate", f"{type(exc).__name__}: {exc}", storage, audio=None, engine=name
            )
            rt.ProgressReporter(str(task_id), storage, stage_ranges=runner.STAGE_RANGES, model=runner.MODEL).finish(
                "failed", result["error"]
            )
            return result
        return runner.run_job(eng, payload, storage)


class Handler(BaseHTTPRequestHandler):
    def _send(self, code, body):
        data = json.dumps(body, ensure_ascii=False, default=str).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/ping":
            return self._send(*ping())
        self._send(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/invocations":
            return self._send(404, {"error": "not found"})
        try:
            payload = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
        except Exception as exc:  # noqa: BLE001
            return self._send(
                200, rt.failed_result(None, runner.MODEL, "generate", f"{type(exc).__name__}: {exc}", audio=None)
            )
        result = invoke(payload)
        log.info("task %s -> %s (%s)", result.get("task_id"), result.get("status"), result.get("engine"))
        self._send(200, result)

    def log_message(self, fmt, *args):
        if "/ping" not in (args[0] if args else ""):
            log.info("%s - %s", self.address_string(), fmt % args)


def main():
    threading.Thread(target=warm_up, daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("SAGEMAKER_BIND_TO_PORT", "8080"))), Handler).serve_forever()  # nosec B104 - SageMaker sends /ping and /invocations to port 8080 inside its own container network; no host port is published


if __name__ == "__main__":
    main()
