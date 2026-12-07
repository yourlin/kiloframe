#!/usr/bin/env python3
"""Deploy m-a-p/YuE2-3B to a SageMaker Asynchronous Inference endpoint (boto3 only).

Adapted from the aws-samples MusicGen deploy notebook:
  1. package code/ (inference.py, yue2_runner.py, requirements.txt, yue2 wheel) -> model.tar.gz
  2. upload to s3://<bucket>/music/model/model.tar.gz
  3. create Model (PyTorch inference DLC or --image-uri BYOC), EndpointConfig with AsyncInferenceConfig
     (+ optional SNS success/error topics), Endpoint; wait for InService
  4. print `MUSE_RESULT {json}` (last STDOUT line) consumed by the Kiloframe settings

This is the music deploy entry of the YuE2 extension (was sagemaker/deploy.py; same CLI). The endpoint is named
kiloframe-music-<timestamp> and uses the S3 prefix music/ (weights staged earlier under yue2/ are still readable).

Example:
  python extensions/yue2/deploy_yue2.py --region us-west-2 --role-arn arn:aws:iam::123456789012:role/SageMakerRole --sns

HF token resolution: env HF_TOKEN > ~/.cache/huggingface/token (never taken from the command line). It is passed to the
Model env as HF_TOKEN only if found, and is never printed.
NOTE: this creates billable resources (GPU instance). Clean up with cleanup.py.
"""

import argparse
import io
import sys
import tarfile
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]  # sagemaker/
sys.path.insert(0, str(ROOT / "common"))
import deploy_common as dc  # noqa: E402

CODE_DIR = HERE / "code"
COMMON_RUNTIME = ROOT / "common" / "studio_runtime.py"
WHEEL_NAME = "yue2_infer-0.1.5-py3-none-any.whl"
WHEEL_URL = f"https://huggingface.co/m-a-p/YuE2-3B/resolve/main/{WHEEL_NAME}"
S3_PREFIX = "music"
MODEL = "music"  # model / module id (endpoint name kiloframe-music-<ts>, deploy result "model")

# ---------------------------------------------------------------------------------------------
# Default container image: AWS Deep Learning Container for PyTorch inference (GPU, SageMaker).
# YuE2 pins torch==2.10.0; code/requirements.txt upgrades torch at container start if the DLC ships
# an older version. Override with --image-uri (e.g. a newer DLC tag, or the BYOC image from byoc/).
# Available tags: https://github.com/aws/deep-learning-containers/blob/master/available_images.md
# ---------------------------------------------------------------------------------------------
# DLC constants live in common/deploy_common.py (shared with image/deploy_image.py and infra/prepare.py).
DEFAULT_DLC_REPO = dc.DEFAULT_DLC_REPO
DEFAULT_DLC_TAG = dc.DEFAULT_DLC_TAG
DLC_ACCOUNTS = dc.DLC_ACCOUNTS
default_image_uri = dc.default_image_uri


TAG = "deploy-yue2"


def log(msg):
    dc.log(msg, TAG)


def ensure_wheel():
    wheel = CODE_DIR / WHEEL_NAME
    if not wheel.exists():
        log(f"downloading {WHEEL_URL}")
        if not WHEEL_URL.startswith("https://"):  # constant Hugging Face URL; refuse file:// or custom schemes
            raise ValueError(f"refusing non-https wheel URL: {WHEEL_URL}")
        urllib.request.urlretrieve(WHEEL_URL, wheel)  # nosec B310 - https checked just above  # nosemgrep: dynamic-urllib-use-detected
    return wheel


def code_files():
    """(path, arcname) pairs of the DLC code layout: code/inference.py, code/requirements.txt, wheel, runtime."""
    ensure_wheel()
    files = [
        (path, f"code/{path.name}")
        for path in sorted(CODE_DIR.iterdir())
        if not (path.name.startswith(".") or path.name == "__pycache__" or path.suffix == ".pyc")
    ]
    return files + [(COMMON_RUNTIME, "code/studio_runtime.py")]


def build_model_tar():
    """model.tar.gz layout expected by the SageMaker PyTorch DLC: code/inference.py, code/requirements.txt."""
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for path, arcname in code_files():
            tar.add(path, arcname=arcname)
    return buf.getvalue()


def weights_env(weights_uri):
    """Runner env when weights are staged at /opt/ml/model (YuE2-3B/ + YuE2-Vae/): no Hugging Face access needed."""
    if not weights_uri:
        return {}
    return {"YUE2_MODEL_ID": "/opt/ml/model/YuE2-3B", "YUE2_VAE_ID": "/opt/ml/model/YuE2-Vae", "HF_HUB_OFFLINE": "1"}


def create_sns_topics(sns, endpoint_name):
    """Per-endpoint topics like the original sample (--sns). Prefer the shared topics from infra/prepare.py."""
    ts = time.time_ns()
    arns = []
    for kind in ("SuccessTopic", "ErrorTopic"):
        name = f"{endpoint_name}-{kind}-{ts}"[:256]
        arns.append(sns.create_topic(Name=name)["TopicArn"])
        log(f"created SNS topic {name}")
    return {"SuccessTopic": arns[0], "ErrorTopic": arns[1]}


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    dc.add_common_args(
        p,
        default_instance="ml.g7.2xlarge",
        default_prefix=S3_PREFIX,
        instance_help="24GB GPU + >=24GB host RAM. ml.g7.2xlarge (32GB GPU, 32GB RAM) or ml.g7e.2xlarge (96GB GPU)",
    )
    p.set_defaults(max_capacity=2)
    p.add_argument("--image-uri", default=None, help="override container image (newer DLC tag or BYOC image)")
    p.add_argument("--vae", default="m-a-p/YuE2-Vae", help="m-a-p/YuE2-Vae or m-a-p/YuE2-Vae-legacy")
    p.add_argument(
        "--quantization",
        default="none",
        choices=["none", "fp8"],
        help="fp8 = FP8 autoregressive stage (lower VRAM; needs compute capability >= 8.9, e.g. ml.g7* / ml.g7e*)",
    )
    p.add_argument("--memory-budget-gib", type=float, default=24.0, help="YuE2 GPU memory budget (GiB)")
    p.add_argument(
        "--sns",
        action="store_true",
        help="create per-endpoint SNS topics like the original sample (prefer --success/--error-topic-arn)",
    )
    args = p.parse_args(argv)

    session = dc.cli.session(args.profile, args.region)
    region = session.region_name
    account = session.client("sts").get_caller_identity()["Account"]
    bucket = args.bucket or f"sagemaker-{region}-{account}"
    role = dc.resolve_role(session.client("iam"), args.role_arn)
    name = args.endpoint_name or dc.default_endpoint_name(MODEL)
    image_uri = args.image_uri or default_image_uri(region)
    hf_token, token_source = dc.resolve_hf_token()
    fallbacks = dc.fallback_types(args)
    log(f"region={region} bucket={bucket} endpoint={name} instance={args.instance_type}")
    log(f"image={image_uri} role={role}")
    variant = {"quant": args.quantization, "model_id": "m-a-p/YuE2-3B", "memory_budget_gib": args.memory_budget_gib}
    if args.quantization == "fp8" and not args.instance_type.startswith(("ml.g6", "ml.g7", "ml.p5")):
        log(
            f"warning: fp8 needs compute capability >= 8.9; {args.instance_type} may not support it (use ml.g7*/ml.g7e*/ml.p5*)"
        )
    log(f"hf_token={'****** (from ' + token_source + ')' if hf_token else 'not set'}")
    autoscale = dc.resolve_autoscale(args, TAG)
    keep_warm = dc.keep_warm_opts(args)
    mds = dc.weights_model_data_source(args.weights_s3_uri)
    if args.dry_run:
        plan = [
            f"upload code to {args.weights_s3_uri.rstrip('/')}/code/ (ModelDataSource)"
            if mds
            else f"upload s3://{bucket}/{args.s3_prefix}/model/model.tar.gz (code + {WHEEL_NAME})",
            f"create model / endpoint config / async endpoint {name} on {args.instance_type}",
        ]
        if autoscale:
            plan.append(f"configure autoscale-to-zero (keep-warm={keep_warm['mode']})")
        for line in plan:
            log(f"[dry-run] {line}")
        return dc.result(
            MODEL,
            endpoint_name=name,
            bucket=bucket,
            region=region,
            s3_prefix=args.s3_prefix,
            instance_type=args.instance_type,
            instance_pools=[args.instance_type, *fallbacks],
            autoscale_to_zero=autoscale,
            dry_run=True,
            plan=plan,
            role_arn=role,
            image_uri=image_uri,
            variant=variant,
            keep_warm=keep_warm["mode"],
            weights_s3_uri=args.weights_s3_uri,
            env=weights_env(args.weights_s3_uri),
        )

    s3 = session.client("s3")
    dc.ensure_bucket(s3, bucket, region, TAG)
    if mds:
        dc.upload_code_files(s3, args.weights_s3_uri, code_files(), TAG)
        model_data = None
    else:
        model_key = f"{args.s3_prefix}/model/model.tar.gz"
        log("packaging model.tar.gz")
        s3.put_object(Bucket=bucket, Key=model_key, Body=build_model_tar())
        model_data = f"s3://{bucket}/{model_key}"
    env = {
        "TS_MAX_REQUEST_SIZE": "100000000",
        "TS_MAX_RESPONSE_SIZE": "100000000",
        "TS_DEFAULT_RESPONSE_TIMEOUT": "3600",
        "SAGEMAKER_PROGRAM": "inference.py",
        "SAGEMAKER_MODEL_SERVER_WORKERS": "1",
        "YUE2_MODEL_ID": "m-a-p/YuE2-3B",
        "YUE2_VAE_ID": args.vae,
        "YUE2_MEMORY_BUDGET_GIB": f"{args.memory_budget_gib:g}",
        "YUE2_QUANTIZATION": args.quantization,
        "YUE2_BACKEND": "torch",
        "HF_HOME": "/tmp/hf",  # nosec B108 - same HF_HOME as the image's Dockerfile ENV; the container's own cache dir, not a shared temp file
        **weights_env(args.weights_s3_uri),
    }
    endpoint_token = None if mds else dc.endpoint_hf_token(args, hf_token, TAG)
    if endpoint_token:
        env["HF_TOKEN"] = endpoint_token
    notification = dc.notification_config(args)
    if not notification and args.sns:
        notification = create_sns_topics(session.client("sns"), name)
    status, autoscaled = dc.create_async_endpoint(
        session,
        name=name,
        role=role,
        image_uri=image_uri,
        env=env,
        instance_type=args.instance_type,
        fallback_instance_types=fallbacks,
        provision_timeout=args.provision_timeout,
        instance_count=args.instance_count,
        bucket=bucket,
        prefix=args.s3_prefix,
        notification=notification,
        model_data=model_data,
        model_data_source=mds,
        wait=not args.no_wait,
        autoscale=autoscale,
        max_capacity=args.max_capacity,
        tag=TAG,
        model=MODEL,
        keep_warm=keep_warm,
    )
    out = dc.result(
        MODEL,
        endpoint_name=name,
        bucket=bucket,
        region=region,
        s3_prefix=args.s3_prefix,
        instance_type=args.instance_type,
        instance_pools=[args.instance_type, *fallbacks],
        autoscale_to_zero=autoscaled,
        status=status,
        image_uri=image_uri,
        model_data=model_data,
        notification=notification,
        hf_token=dc.mask(hf_token if not mds else None),
        variant=variant,
        keep_warm=keep_warm["mode"] if autoscaled else "none",
        weights_s3_uri=args.weights_s3_uri,
    )
    dc.print_summary(out)
    return out


if __name__ == "__main__":
    sys.exit(dc.cli.run(main))
