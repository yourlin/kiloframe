"""SageMaker BYOC adapter for MiniMax-H3: GET /ping, POST /invocations on :8080 (stdlib only).

SGLang servers are started by entrypoint.sh and listen on 127.0.0.1 only. This adapter binds
0.0.0.0:8080 because SageMaker requires it inside the container's isolated network; no port is
published. One job at a time per instance (MaxConcurrentInvocationsPerInstance=1).
"""

import json
import logging
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, "/opt/program")
sys.path.insert(0, "/opt/program/common")
import h3_runner  # noqa: E402
import studio_runtime as rt  # noqa: E402

logging.basicConfig(level=os.environ.get("H3_LOG_LEVEL", "INFO"))
log = logging.getLogger("h3-serve")
LOCK = threading.Lock()


def configured_urls():
    """Only the variants this container launched (H3_VARIANTS=fl2va | fl2va,ref2va | ref2va)."""
    variants = [v.strip() for v in os.environ.get("H3_VARIANTS", "fl2va").split(",") if v.strip()]
    all_urls = h3_runner.server_urls()
    return {v: all_urls[v] for v in variants if v in all_urls}


def ready():
    urls = configured_urls()
    return bool(urls) and all(h3_runner.healthy(u, timeout=2) for u in urls.values())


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
            ok = ready()
            return self._send(200 if ok else 503, {"ready": ok, "variants": list(configured_urls())})
        self._send(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/invocations":
            return self._send(404, {"error": "not found"})
        length = int(self.headers.get("Content-Length") or 0)
        payload = {}
        try:
            payload = json.loads(self.rfile.read(length) or b"{}")
            storage = rt.S3Storage(payload, default_prefix="video")
        except Exception as exc:
            task_id = payload.get("task_id") if isinstance(payload, dict) else None
            return self._send(200, rt.failed_result(task_id, "h3", None, f"{type(exc).__name__}: {exc}", video=None))
        with LOCK:
            result = h3_runner.run_job(payload, storage, urls=configured_urls())
        log.info("task %s -> %s", result.get("task_id"), result.get("status"))
        self._send(200, result)

    def log_message(self, fmt, *args):
        if "/ping" not in (args[0] if args else ""):
            log.info("%s - %s", self.address_string(), fmt % args)


def main():
    port = int(os.environ.get("SAGEMAKER_BIND_TO_PORT", "8080"))
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()  # nosec B104 - SageMaker sends /ping and /invocations to port 8080 inside its own container network; no host port is published


if __name__ == "__main__":
    main()
