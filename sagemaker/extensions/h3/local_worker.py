#!/usr/bin/env python3
"""Run one MiniMax-H3 job against a user-run SGLang server (optional; the Studio uses SageMaker by default).

  python extensions/h3/local_worker.py --payload payload.json --out-dir out/ [--sglang-url http://127.0.0.1:30010]
                            [--sglang-ref2va-url http://127.0.0.1:30011]
Conditions may use file:///abs/path URIs. stdout: JSON lines {"type":"progress",...} then {"type":"result",...}.
Exit 0 ok, 2 cancelled, 1 failed. Cancel: create <out-dir>/CANCEL or send SIGTERM.
"""

import argparse
import json
import logging
import os
import signal
import sys
import threading
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "common"))
import h3_runner  # noqa: E402
import studio_runtime as rt  # noqa: E402


def emit(doc):
    sys.stdout.write(json.dumps(doc, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def main(argv=None):
    p = argparse.ArgumentParser()
    p.add_argument("--payload", required=True, help="payload JSON file or - for stdin")
    p.add_argument("--out-dir", required=True)
    p.add_argument("--sglang-url", default=os.environ.get("H3_SGLANG_URL", "http://127.0.0.1:30010"))
    p.add_argument("--sglang-ref2va-url", default=os.environ.get("H3_SGLANG_REF2VA_URL", "http://127.0.0.1:30011"))
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, stream=sys.stderr)
    payload = json.load(sys.stdin if args.payload == "-" else open(args.payload, encoding="utf-8"))
    cancel = threading.Event()
    signal.signal(signal.SIGTERM, lambda *_: cancel.set())
    storage = rt.LocalStorage(args.out_dir, emit=emit, cancel_event=cancel)
    urls = {"fl2va": args.sglang_url.rstrip("/"), "ref2va": args.sglang_ref2va_url.rstrip("/")}
    result = h3_runner.run_job(payload, storage, urls=urls)
    emit({"type": "result", **result})
    return {"succeeded": 0, "cancelled": 2}.get(result["status"], 1)


if __name__ == "__main__":
    sys.exit(main())
