"""Notebook helpers for invoking the YuE2 async endpoint (adapted from the MusicGen sample)."""

import json
import os
import random
import time
import urllib.parse
import uuid

import boto3
from botocore.exceptions import ClientError

ICONS = ["🪘", "🪇", "🎷", "🎸", "🎺", "🎻", "🥁", "🪗", "🪕"]


def build_payload(
    bucket,
    style,
    lyrics,
    *,
    mode="generate",
    cot="full",
    seed=831001,
    abc=None,
    cfg_scale=None,
    output_format="flac",
    abc_sampling=None,
    semantic_sampling=None,
    prefix="music",
):
    task_id = str(uuid.uuid4())
    return {
        "task_id": task_id,
        "mode": mode,
        "request": {"style": style, "lyrics": lyrics, "cot": cot, "seed": seed, "abc": abc, "cfg_scale": cfg_scale},
        "abc_sampling": abc_sampling,
        "semantic_sampling": semantic_sampling,
        "output_format": output_format,
        "output": {"bucket": bucket, "prefix": f"{prefix}/outputs/{task_id}"},
        "progress": {"bucket": bucket, "key": f"{prefix}/progress/{task_id}.json"},
        "cancel": {"bucket": bucket, "key": f"{prefix}/cancel/{task_id}"},
    }


def upload_payload(payload, bucket, prefix="music"):
    key = f"{prefix}/input/{payload['task_id']}.json"
    boto3.client("s3").put_object(
        Bucket=bucket,
        Key=key,
        ContentType="application/json",
        Body=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
    )
    return f"s3://{bucket}/{key}"


def _split(uri):
    u = urllib.parse.urlparse(uri)
    return u.netloc, u.path.lstrip("/")


def read_progress(payload):
    p = payload.get("progress")
    if not p:
        return None
    try:
        body = boto3.client("s3").get_object(Bucket=p["bucket"], Key=p["key"])["Body"].read()
        return json.loads(body)
    except ClientError:
        return None


def wait_for_output(output_location, failure_location=None, payload=None, poll=5):
    """Poll the async output (and failure) location, printing progress if available."""
    s3 = boto3.client("s3")
    ob, ok = _split(output_location)
    fb, fk = _split(failure_location) if failure_location else (None, None)
    last = None
    while True:
        for bucket, key, failed in ((ob, ok, False), (fb, fk, True)):
            if not bucket:
                continue
            try:
                body = s3.get_object(Bucket=bucket, Key=key)["Body"].read()
                print("\nfailed ❌" if failed else "\nMusic is ready! 🎉")
                try:
                    return json.loads(body)
                except ValueError:
                    return {"status": "failed", "error": body.decode(errors="ignore")}
            except ClientError as e:
                if e.response["Error"]["Code"] not in ("NoSuchKey", "404"):
                    raise
        prog = read_progress(payload) if payload else None
        if prog and prog.get("updated_at") != last:
            last = prog.get("updated_at")
            print(
                f"\n[{prog['progress'] * 100:5.1f}%] {prog['stage_label']} {prog.get('completed')}/{prog.get('total')}",
                end="",
            )
        else:
            print(random.choice(ICONS), end="")
        time.sleep(poll)


def request_cancel(payload):
    c = payload["cancel"]
    boto3.client("s3").put_object(Bucket=c["bucket"], Key=c["key"], Body=b"cancel")


def download_from_s3(uri, dest_dir="."):
    bucket, key = _split(uri)
    filename = os.path.join(dest_dir, f"{key.split('/')[-2]}-{key.split('/')[-1]}")
    boto3.client("s3").download_file(bucket, key, filename)
    return filename


def play_output_audio(filename, text=""):
    from IPython.display import Audio, display

    print(f"{text}\n{filename}")
    display(Audio(filename=filename))
