"""SageMaker BYOC adapter for the digital-human image (InfiniteTalk).

GET /ping is 200 once the staged weights are present; POST /invocations runs one job at a time.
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
import runner  # noqa: E402
import studio_runtime as rt  # noqa: E402

logging.basicConfig(level=os.environ.get("AVATAR_LOG_LEVEL", "INFO"))
log = logging.getLogger("avatar-serve")
LOCK = threading.Lock()
STATE = {"weights": None, "error": None}
CAPABILITIES = ["avatar"]


def warm_up():
    try:
        STATE["weights"] = runner.weights()
        log.info("ready: %s", STATE["weights"])
    except Exception as exc:  # surfaced on /ping and in job errors
        STATE["error"] = f"{type(exc).__name__}: {exc}"
        log.exception("warm-up failed")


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
            ok = STATE["weights"] is not None
            return self._send(200 if ok else 503, {"ready": ok, "error": STATE["error"], "capabilities": CAPABILITIES})
        self._send(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/invocations":
            return self._send(404, {"error": "not found"})
        payload = {}
        try:
            payload = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
            storage = rt.S3Storage(payload, default_prefix="video")
        except Exception as exc:
            return self._send(
                200,
                rt.failed_result(
                    payload.get("task_id") if isinstance(payload, dict) else None,
                    "video",
                    "avatar",
                    f"{type(exc).__name__}: {exc}",
                    video=None,
                ),
            )
        with LOCK:
            result = runner.run_job(payload, storage)
        log.info("task %s -> %s", result.get("task_id"), result.get("status"))
        self._send(200, result)

    def log_message(self, fmt, *args):
        if "/ping" not in (args[0] if args else ""):
            log.info("%s - %s", self.address_string(), fmt % args)


def main():
    threading.Thread(target=warm_up, daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("SAGEMAKER_BIND_TO_PORT", "8080"))), Handler).serve_forever()  # nosec B104 - SageMaker sends /ping and /invocations to port 8080 inside its own container network; no host port is published


if __name__ == "__main__":
    main()
