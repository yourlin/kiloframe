"""Unit tests for the H3 extension's SGLang runner (fake SGLang HTTP server) and its BYOC adapter.
No GPU, network or AWS needed.

  cd /tmp && python3 -I /path/to/sagemaker/extensions/h3/tests/test_h3_runner.py
"""

import json
import os
import shutil
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXT = HERE.parent  # sagemaker/extensions/h3
ROOT = HERE.parents[2]  # sagemaker/
for p in (ROOT / "common", EXT, EXT / "byoc"):
    sys.path.insert(0, str(p))

os.environ.update({"STUDIO_PROGRESS_INTERVAL": "0", "STUDIO_CANCEL_INTERVAL": "0"})
import studio_runtime as rt  # noqa: E402

rt.PROGRESS_INTERVAL = 0
rt.CANCEL_INTERVAL = 0
import h3_runner  # noqa: E402


# ------------------------------------------------------------------ fake SGLang ------------------
class FakeSGLang:
    def __init__(self, statuses=None, fail=False):
        self.statuses = statuses or [
            {"status": "queued"},
            {"status": "in_progress", "progress": 0.5},
            {"status": "completed"},
        ]
        self.fail = fail
        self.requests, self.deleted = [], []
        self.polls = 0
        outer = self

        class H(BaseHTTPRequestHandler):
            def _json(self, code, doc):
                data = json.dumps(doc).encode()
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_GET(self):
                if self.path == "/health":
                    return self._json(200, {"ok": True})
                if self.path.endswith("/content"):
                    data = b"\x00\x00\x00\x18ftypmp42fake-mp4"
                    self.send_response(200)
                    self.send_header("Content-Type", "video/mp4")
                    self.send_header("Content-Length", str(len(data)))
                    self.end_headers()
                    return self.wfile.write(data)
                if self.path.startswith("/v1/videos/"):
                    if outer.fail:
                        return self._json(200, {"status": "failed", "error": {"message": "CUDA OOM"}})
                    doc = outer.statuses[min(outer.polls, len(outer.statuses) - 1)]
                    outer.polls += 1
                    return self._json(200, doc)
                self._json(404, {})

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
                outer.requests.append(body)
                self._json(200, {"id": "vid_1"})

            def do_DELETE(self):
                outer.deleted.append(self.path)
                self._json(200, {"cancelled": True})

            def log_message(self, *a):
                pass

        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.url = f"http://127.0.0.1:{self.httpd.server_address[1]}"
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def close(self):
        self.httpd.shutdown()
        self.httpd.server_close()


def local_storage(tmp, events, cancel=None):
    return rt.LocalStorage(tmp, emit=events.append, cancel_event=cancel)


def h3_payload(**req):
    base = {
        "prompt": "integrated_multimodal_description: [Shot 1] a cat.",
        "target": {"short_edge": 768, "aspect_ratio": "16:9", "duration_seconds": 5},
        "seed": 1,
    }
    base.update(req)
    return {"task_id": "t-h3", "model": "h3", "request": base}


class H3RunnerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        os.environ["STUDIO_ALLOW_LOCAL_INPUTS"] = "1"  # these tests pass local keyframe files (development mode)
        self.addCleanup(os.environ.pop, "STUDIO_ALLOW_LOCAL_INPUTS", None)
        self.events = []
        os.environ["H3_CONDITION_MODE"] = "path"

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_t2va_success(self):
        srv = FakeSGLang()
        try:
            res = h3_runner.run_job(
                h3_payload(), local_storage(self.tmp, self.events), urls={"fl2va": srv.url}, poll_interval=0.01
            )
        finally:
            srv.close()
        self.assertEqual(res["status"], "succeeded", res["error"])
        self.assertEqual(res["mode"], "t2va")
        self.assertTrue(Path(res["video"]["path"]).is_file())
        self.assertEqual(res["video"]["format"], "mp4")
        self.assertEqual(srv.requests[0]["task"], "t2va")
        self.assertEqual(srv.requests[0]["target"]["duration_seconds"], 5)
        progress = [e["progress"] for e in self.events if e["type"] == "progress"]
        self.assertEqual(progress, sorted(progress))
        self.assertEqual(self.events[-1]["stage"], "done")
        self.assertEqual(self.events[-1]["model"], "h3")

    def test_auto_fl2va_with_keyframe(self):
        img = Path(self.tmp) / "first.png"
        img.write_bytes(b"png")
        srv = FakeSGLang()
        try:
            res = h3_runner.run_job(
                h3_payload(task="auto", conditions=[{"type": "image", "uri": img.as_uri(), "frame_index": 0}]),
                local_storage(self.tmp + "/out", self.events),
                urls={"fl2va": srv.url},
                poll_interval=0.01,
            )
        finally:
            srv.close()
        self.assertEqual(res["status"], "succeeded", res["error"])
        self.assertEqual(res["mode"], "fl2va")
        cond = srv.requests[0]["conditions"][0]
        self.assertEqual(cond["role"], "keyframe")
        self.assertTrue(os.path.isfile(cond["uri"]))

    def test_ref2va_without_server_fails(self):
        res = h3_runner.run_job(
            h3_payload(task="ref2va", conditions=[{"type": "audio", "uri": "https://x/a.mp3", "role": "reference"}]),
            local_storage(self.tmp, self.events),
            urls={"fl2va": "http://127.0.0.1:9"},
            poll_interval=0.01,
        )
        self.assertEqual(res["status"], "failed")
        self.assertIn("ref2va", res["error"])

    def test_invalid_duration(self):
        res = h3_runner.run_job(
            h3_payload(target={"duration_seconds": 20}),
            local_storage(self.tmp, self.events),
            urls={"fl2va": "http://127.0.0.1:9"},
        )
        self.assertEqual(res["status"], "failed")
        self.assertIn("duration", res["error"])

    def test_server_failure(self):
        srv = FakeSGLang(fail=True)
        try:
            res = h3_runner.run_job(
                h3_payload(), local_storage(self.tmp, self.events), urls={"fl2va": srv.url}, poll_interval=0.01
            )
        finally:
            srv.close()
        self.assertEqual(res["status"], "failed")
        self.assertIn("CUDA OOM", res["error"])

    def test_cancel_during_generation(self):
        srv = FakeSGLang(statuses=[{"status": "in_progress", "progress": 0.1}])
        cancel = threading.Event()
        storage = local_storage(self.tmp, self.events, cancel)
        orig = storage.put_progress

        def put(doc):
            orig(doc)
            if doc.get("stage") == "denoising":
                cancel.set()

        storage.put_progress = put
        try:
            res = h3_runner.run_job(h3_payload(), storage, urls={"fl2va": srv.url}, poll_interval=0.01)
        finally:
            srv.close()
        self.assertEqual(res["status"], "cancelled")
        self.assertEqual(srv.deleted, ["/v1/videos/vid_1"])

    def test_progress_estimate_without_numeric(self):
        stage, frac = h3_runner.map_generation_progress(0.5)
        self.assertEqual(stage, "denoising")
        self.assertTrue(0 < frac < 1)
        self.assertEqual(h3_runner._numeric_progress({"progress": 50}), 0.5)
        self.assertEqual(h3_runner._numeric_progress({"step": 3, "total_steps": 4}), 0.75)


class H3AdapterTests(unittest.TestCase):
    def test_ping_and_bad_payload(self):
        os.environ["H3_VARIANTS"] = "fl2va"
        os.environ["H3_SGLANG_URL"] = "http://127.0.0.1:9"
        import serve as h3_serve

        httpd = ThreadingHTTPServer(("127.0.0.1", 0), h3_serve.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{httpd.server_address[1]}"
        try:
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(base + "/ping", timeout=5)  # nosec B310 - test server on http://127.0.0.1 started above
            self.assertEqual(ctx.exception.code, 503)
            req = urllib.request.Request(
                base + "/invocations",
                data=json.dumps({"task_id": "x"}).encode(),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            doc = json.loads(urllib.request.urlopen(req, timeout=5).read())  # nosec B310 - test server on http://127.0.0.1 started above
            self.assertEqual(doc["status"], "failed")
            self.assertEqual(doc["task_id"], "x")
            self.assertIn("bucket", doc["error"])
        finally:
            httpd.shutdown()
            httpd.server_close()
            del os.environ["H3_SGLANG_URL"]


if __name__ == "__main__":
    unittest.main(verbosity=1)
