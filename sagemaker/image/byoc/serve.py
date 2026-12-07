"""Muse Studio image-module SageMaker server: GET /ping, POST /invocations on :8080 (stdlib only).

Same semantics as image/code/inference.py (model_fn / predict_fn), without the DLC:
  * IMAGE_DEFAULT_MODEL + IMAGE_QUANT are preloaded in a background thread at start (IMAGE_PRELOAD=0 skips it);
  * /ping is 503 while loading, 200 when ready, 500 (with the error) if the preload failed;
  * /invocations runs image_runner.run_job with S3Storage (requests for another model_id/quant swap the pipeline).

SageMaker requires 0.0.0.0:8080 inside the container's isolated network; no port is published.
"""

import json
import logging
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, "/opt/program/code")
import image_runner  # noqa: E402
import studio_runtime as rt  # noqa: E402

logging.basicConfig(level=os.environ.get("IMAGE_LOG_LEVEL", "INFO"))
log = logging.getLogger("serve")
STATE = {"ready": False, "error": None}
LOCK = threading.Lock()  # one job at a time per instance (MaxConcurrentInvocationsPerInstance=1)


def preload():
    try:
        if os.environ.get("IMAGE_PRELOAD", "1") == "1":
            model_id = image_runner.DEFAULT_MODEL
            preset = image_runner.default_preset()
            image_runner.load_pipeline(model_id, preset, image_runner.DEFAULT_QUANT)
            log.info("preloaded %s (%s)", model_id, image_runner.DEFAULT_QUANT)
        STATE["ready"] = True
    except Exception as exc:  # noqa: BLE001
        log.exception("preload failed")
        STATE["error"] = f"{type(exc).__name__}: {exc}"
        # Fail fast by default: exit the container so SageMaker marks the endpoint Failed right away (instead of waiting 30+ min on health checks)
        if os.environ.get("IMAGE_EXIT_ON_PRELOAD_FAILURE", "1") == "1":
            log.error("exiting so SageMaker fails the deployment fast: %s", STATE["error"])
            # semgrep: deliberate pause so the error reaches CloudWatch before the process exits
            time.sleep(5)  # let logs flush to CloudWatch first  # nosemgrep
            os._exit(1)


def predict(payload):
    task_id = str(payload.get("task_id") or "unknown")
    try:
        storage = rt.S3Storage(payload, default_prefix="image")
    except Exception as exc:  # noqa: BLE001
        return rt.failed_result(task_id, "image", "generate", f"{type(exc).__name__}: {exc}", images=[])
    with LOCK:
        return image_runner.run_job(payload, storage)


class Handler(BaseHTTPRequestHandler):
    def _send(self, code, body):
        data = json.dumps(body, ensure_ascii=False, default=str).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path != "/ping":
            return self._send(404, {"error": "not found"})
        if STATE["error"]:
            return self._send(500, {"ready": False, "error": STATE["error"]})
        self._send(200 if STATE["ready"] else 503, {"ready": STATE["ready"]})

    def do_POST(self):
        if self.path != "/invocations":
            return self._send(404, {"error": "not found"})
        if not STATE["ready"]:
            return self._send(503, {"status": "failed", "error": STATE["error"] or "model is still loading"})
        length = int(self.headers.get("Content-Length") or 0)
        try:
            payload = json.loads(self.rfile.read(length) or b"{}")
        except Exception as exc:  # noqa: BLE001
            return self._send(400, {"status": "failed", "error": f"invalid JSON: {exc}"})
        result = predict(payload)
        log.info("task %s: %s", result.get("task_id"), result.get("status"))
        self._send(200, result)

    def log_message(self, fmt, *args):
        if "/ping" not in (args[0] if args else ""):
            log.info("%s - %s", self.address_string(), fmt % args)


def main():
    threading.Thread(target=preload, daemon=True).start()
    if os.environ.get("SEEDVR2_PREFETCH", "1") == "1":
        import seedvr2

        if seedvr2.available():
            seedvr2.prefetch()  # SeedVR2 3B + VAE (~7.5 GB) in the background; other upscale models work meanwhile
    port = int(os.environ.get("SAGEMAKER_BIND_TO_PORT", "8080"))
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()  # nosec B104 - SageMaker sends /ping and /invocations to port 8080 inside its own container network; no host port is published


if __name__ == "__main__":
    main()
