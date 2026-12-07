"""Muse Studio music (YuE2) SageMaker server: GET /ping, POST /invocations on :8080 (stdlib only).

The model loads in a background thread right after start, so the HTTP server answers immediately:
/ping returns 503 while loading (SageMaker keeps waiting up to ContainerStartupHealthCheckTimeoutInSeconds)
and 200 once the pipeline is ready. A load failure keeps /ping at 500 with the error, so the endpoint fails fast.

SageMaker requires 0.0.0.0:8080 inside the container's isolated network; no port is published.
"""

import json
import logging
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, "/opt/program/code")
import yue2_runner  # noqa: E402

logging.basicConfig(level=os.environ.get("YUE2_LOG_LEVEL", "INFO"))
log = logging.getLogger("serve")
STATE = {"pipe": None, "error": None}
LOCK = threading.Lock()  # one song at a time per instance
# Capabilities of this runtime (same field as the public runtimes' /ping). "score" = symbolic score planning
# (mode=plan → editable ABC); the studio routes the "plan score" node only to endpoints that provide it.
CAPABILITIES = ["generate", "score"]


def load():
    try:
        STATE["pipe"] = yue2_runner.load_pipeline()
        log.info("YuE2 pipeline ready")
    except Exception as exc:  # noqa: BLE001
        log.exception("model load failed")
        STATE["error"] = f"{type(exc).__name__}: {exc}"


class Handler(BaseHTTPRequestHandler):
    def _send(self, code, body):
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path != "/ping":
            return self._send(404, {"error": "not found"})
        if STATE["error"]:
            return self._send(500, {"ready": False, "error": STATE["error"], "capabilities": CAPABILITIES})
        self._send(
            200 if STATE["pipe"] is not None else 503,
            {"ready": STATE["pipe"] is not None, "capabilities": CAPABILITIES},
        )

    def do_POST(self):
        if self.path != "/invocations":
            return self._send(404, {"error": "not found"})
        if STATE["pipe"] is None:
            return self._send(503, {"status": "failed", "error": STATE["error"] or "model is still loading"})
        length = int(self.headers.get("Content-Length") or 0)
        try:
            payload = json.loads(self.rfile.read(length) or b"{}")
            storage = yue2_runner.S3Storage(payload)
        except Exception as exc:  # noqa: BLE001
            return self._send(400, {"status": "failed", "error": f"{type(exc).__name__}: {exc}"})
        with LOCK:
            result = yue2_runner.run_job(STATE["pipe"], payload, storage)
        self._send(200, result)

    def log_message(self, fmt, *args):
        if "/ping" not in (args[0] if args else ""):
            log.info("%s - %s", self.address_string(), fmt % args)


def main():
    threading.Thread(target=load, daemon=True).start()
    port = int(os.environ.get("SAGEMAKER_BIND_TO_PORT", "8080"))
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()  # nosec B104 - SageMaker sends /ping and /invocations to port 8080 inside its own container network; no host port is published


if __name__ == "__main__":
    main()
