"""Regenerates the two notebooks (nbformat 4). Run: python extensions/yue2/notebooks/_make_notebooks.py"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent


def nb(cells):
    out = []
    for kind, src in cells:
        c = {"cell_type": kind, "metadata": {}, "source": src.strip("\n").splitlines(keepends=True)}
        if kind == "code":
            c.update(execution_count=None, outputs=[])
        out.append(c)
    return {"cells": out, "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
                                       "language_info": {"name": "python"}}, "nbformat": 4, "nbformat_minor": 5}


deploy = [
    ("markdown", """
# Deploy YuE2-3B on SageMaker Async Inference Endpoint

Adapted from the MusicGen sample. We deploy [m-a-p/YuE2-3B](https://huggingface.co/m-a-p/YuE2-3B) to a SageMaker
**Asynchronous Inference** endpoint. The input payload (style + lyrics + generation parameters) is uploaded to S3,
the endpoint writes audio, the ABC score, a live **progress object** and the final result back to S3.

Suggested environment: SageMaker Studio, Python 3 kernel, ml.t3.medium. Requires: 24GB NVIDIA GPU + >=24GB host RAM
(default `ml.g7.2xlarge`; `ml.g7e.2xlarge` has more VRAM).

> Model weights are licensed **CC BY-NC 4.0** (non-commercial).
"""),
    ("code", "!pip install -Uq boto3"),
    ("markdown", """
## Inference scripts

`../code/` holds the serving logic:
- `inference.py` – `model_fn` / `input_fn` / `predict_fn` / `output_fn` for the PyTorch DLC (same layout as the MusicGen sample)
- `yue2_runner.py` – shared runner: stage-by-stage generation (`plan → generate_semantic → synthesize → decode`), progress, cancel
- `requirements.txt` – installs the `yue2_infer` wheel (downloaded from the HF repo) and its pinned dependencies
"""),
    ("code", "!cat ../code/requirements.txt"),
    ("markdown", "## Session details (role, region, bucket)"),
    ("code", """
import sys, os, boto3
sys.path.insert(0, os.path.abspath(".."))
import deploy_yue2 as deploy

session = boto3.Session()
region = session.region_name
account = session.client("sts").get_caller_identity()["Account"]
bucket = f"sagemaker-{region}-{account}"
try:
    import sagemaker
    role = sagemaker.get_execution_role()
except Exception:
    role = boto3.client("iam").get_role(RoleName="sagemaker_execution_role")["Role"]["Arn"]
print(region, bucket, role)
"""),
    ("markdown", """
## Deploy

`deploy_yue2.py` packages `code/` into `model.tar.gz`, uploads it to `s3://<bucket>/music/model/`, creates the Model,
an EndpointConfig with `AsyncInferenceConfig` (output `s3://<bucket>/music/async/output`, failures
`s3://<bucket>/music/async/failure`, optional SNS success/error topics), and the Endpoint, then waits for `InService`.

The Hugging Face token (optional) is resolved from env `HF_TOKEN` or `~/.cache/huggingface/token` (never from argv).
Run `python infra/prepare.py` first to create the bucket, the `KiloframeSageMakerRole` execution role and the notification topics.
"""),
    ("code", """
instance_type = "ml.g7.2xlarge"
argv = ["--region", region, "--role-arn", role, "--bucket", bucket, "--instance-type", instance_type, "--sns"]
# argv += ["--image-uri", "<BYOC image from ../byoc>"]   # faster cold start
# argv += ["--autoscale-to-zero"]                        # scale to 0 when idle
result = deploy.main(argv)   # dict, same payload as the MUSE_RESULT line
result
"""),
    ("markdown", "Copy the printed `endpoint_name`, `bucket` and `region` into **Kiloframe → Settings → SageMaker**."),
    ("code", """
sm = boto3.client("sagemaker")
endpoint_name = sorted(e["EndpointName"] for e in sm.list_endpoints(NameContains="-music-")["Endpoints"])[-1]
sagemaker_session_bucket = bucket
%store endpoint_name sagemaker_session_bucket
endpoint_name
"""),
]

infer = [
    ("markdown", """
# Inference YuE2-3B on SageMaker Async Inference Endpoint

Prepare a payload (style + sectioned lyrics), upload it to S3, invoke the async endpoint, follow live progress,
and play the generated 48 kHz stereo song.
"""),
    ("code", """
%store -r endpoint_name sagemaker_session_bucket
endpoint_name, sagemaker_session_bucket
"""),
    ("code", """
import sys, os, json, boto3
sys.path.insert(0, os.path.abspath(".."))
from utils.inference_utils import build_payload, upload_payload, wait_for_output, request_cancel, download_from_s3, play_output_audio
"""),
    ("markdown", """
## Payload

- `style`: comma-separated descriptors (genre, vocal, instruments, mood)
- `lyrics`: sections like `[Verse]`, `[Pre-Chorus]`, `[Chorus]`, `[Bridge]`, `[Intro]`, `[Outro]`
- `cot`: `full` (melody+chords plan, default) · `melody` (recommended for covers with your own ABC) · `off`
- `cfg_scale`: optional text guidance (e.g. `1.2`); `seed`: reproducibility
- `mode`: `generate` (audio) or `plan` (only the editable ABC score)
"""),
    ("code", """
style = "City Pop, upbeat, danceable, groovy bass, electric guitar, synth, energetic, joyful, neon city night"
lyrics = '''[Intro]

[Verse]
路灯眨着眼睛 偷看谁的身影
街道哼着小调 节奏多轻盈

[Chorus]
今晚不眠 快乐无限
城市在狂欢 我们在中间

[Outro]
Yeah'''
payload = build_payload(sagemaker_session_bucket, style, lyrics, cot="full", seed=12300, output_format="flac")
input_location = upload_payload(payload, sagemaker_session_bucket)
input_location
"""),
    ("markdown", "## Invoke the async endpoint (InvocationTimeoutSeconds up to 3600)"),
    ("code", """
smr = boto3.client("sagemaker-runtime")
response = smr.invoke_endpoint_async(EndpointName=endpoint_name, InputLocation=input_location,
                                     ContentType="application/json", InvocationTimeoutSeconds=3600)
response
"""),
    ("code", """
%%time
result = wait_for_output(response["OutputLocation"], response.get("FailureLocation"), payload=payload)
result
"""),
    ("markdown", "To cancel a running job: `request_cancel(payload)` (writes the cancel object the runner polls)."),
    ("code", """
if result.get("status") == "succeeded":
    print(result["abc"][:500] if result.get("abc") else "")
    audio_file = download_from_s3(result["audio"]["s3_uri"])
    play_output_audio(audio_file, style)
"""),
    ("markdown", "## Cleanup\n\nSet `cleanup = True` to delete endpoint, config, model and SNS topics (S3 data is kept)."),
    ("code", """
cleanup = False
argv = ["--endpoint-name", endpoint_name] + (["--yes"] if cleanup else [])
sys.path.insert(0, os.path.abspath("../../.."))  # sagemaker/
import cleanup as cleanup_script
cleanup_script.main(argv)
"""),
]

(HERE / "deploy-yue2.ipynb").write_text(json.dumps(nb(deploy), ensure_ascii=False, indent=1), encoding="utf-8")
(HERE / "infer-async.ipynb").write_text(json.dumps(nb(infer), ensure_ascii=False, indent=1), encoding="utf-8")
print("ok")
