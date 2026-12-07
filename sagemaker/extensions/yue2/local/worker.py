"""Local YuE2 worker (for a local Linux + 24GB CUDA GPU machine).

Usage:
    python local/worker.py --payload job.json --out-dir ./out/<task_id>

Writes audio/score/artifacts into --out-dir and prints JSON lines to stdout:
    {"type": "progress", ...PROGRESS...}
    {"type": "result", ...RESULT...}       (always the last line)
Logs go to stderr. Cancel by creating <out-dir>/CANCEL or sending SIGTERM/SIGINT.
The payload's "output"/"progress"/"cancel" S3 fields are ignored.
"""

import argparse
import json
import logging
import os
import signal
import sys
import threading

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "code"))
sys.path.insert(0, os.path.join(HERE, "..", "..", "..", "common"))

import yue2_runner  # noqa: E402

_stdout_lock = threading.Lock()


def emit(doc):
    with _stdout_lock:
        sys.stdout.write(json.dumps(doc, ensure_ascii=False, default=str) + "\n")
        sys.stdout.flush()


def main(argv=None, pipe=None):
    parser = argparse.ArgumentParser(description="Run one YuE2 job locally")
    parser.add_argument("--payload", required=True, help="payload JSON file ('-' for stdin)")
    parser.add_argument("--out-dir", required=True)
    args = parser.parse_args(argv)
    logging.basicConfig(
        level=os.environ.get("YUE2_LOG_LEVEL", "INFO"),
        stream=sys.stderr,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )

    payload = json.load(sys.stdin) if args.payload == "-" else json.load(open(args.payload, encoding="utf-8"))
    cancel_event = threading.Event()

    def _on_signal(signum, frame):
        logging.getLogger("worker").info("signal %s: cancelling", signum)
        cancel_event.set()

    signal.signal(signal.SIGTERM, _on_signal)
    signal.signal(signal.SIGINT, _on_signal)

    storage = yue2_runner.LocalStorage(args.out_dir, emit=emit, cancel_event=cancel_event)
    reporter = yue2_runner.ProgressReporter(str(payload.get("task_id") or "unknown"), storage, cancel_interval=0.5)
    try:
        reporter.set_stage("loading", label="Loading model")
        if pipe is None:
            pipe = yue2_runner.load_pipeline()
    except Exception as exc:
        logging.getLogger("worker").exception("model load failed")
        result = {
            "task_id": payload.get("task_id"),
            "mode": payload.get("mode", "generate"),
            "status": "failed",
            "audio": None,
            "abc": None,
            "artifacts_prefix": storage.artifacts_prefix(),
            "timing": {},
            "truncated": {},
            "error": f"{type(exc).__name__}: {exc}",
        }
        reporter.send(status="failed", message=result["error"], force=True)
        emit({"type": "result", **result})
        return 1
    result = yue2_runner.run_job(pipe, payload, storage, reporter)
    emit({"type": "result", **result})
    return 0 if result["status"] == "succeeded" else (2 if result["status"] == "cancelled" else 1)


if __name__ == "__main__":
    sys.exit(main())
