#!/usr/bin/env python3
"""Deploy an open-source text-to-image model (diffusers) to a SageMaker Async Inference endpoint.

Packages image/code/inference.py + image_runner.py + studio_runtime.py + requirements.txt into
model.tar.gz, served by the AWS PyTorch inference DLC (constants in common/deploy_common.py).
One endpoint serves any diffusers model id per request (one model resident at a time); --default-model
is pre-loaded at startup.

  python image/deploy_image.py --region us-west-2 --role-arn arn:aws:iam::<acct>:role/<Role> \\
      --default-model Tongyi-MAI/Z-Image-Turbo --success-topic-arn <arn> --error-topic-arn <arn> --autoscale-to-zero

Sizing: a 24GB GPU is enough for Tongyi-MAI/Z-Image-Turbo or FLUX.2-klein-4B; larger models need 48GB or
--cpu-offload. Licenses: Z-Image-Turbo and FLUX.2-klein-4B are Apache-2.0; check the licence of any other model.
"""

import argparse
import io
import sys
import tarfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "common"))
sys.path.insert(0, str(HERE.parent))
import deploy_common as dc  # noqa: E402

TAG = "deploy-image"
PRESET_MODELS = ["Tongyi-MAI/Z-Image-Turbo", "black-forest-labs/FLUX.2-klein-4B"]


def default_image_uri(region):
    return dc.default_image_uri(region)


def code_files():
    files = [
        (path, f"code/{path.name}")
        for path in sorted((HERE / "code").iterdir())
        if not (path.name.startswith(".") or path.name == "__pycache__" or path.suffix == ".pyc")
    ]
    return files + [
        (HERE / "image_runner.py", "code/image_runner.py"),
        (HERE / "upscale.py", "code/upscale.py"),
        (HERE / "seedvr2.py", "code/seedvr2.py"),  # SeedVR2 itself needs the BYOC image; the DLC path reports that
        (HERE.parent / "common" / "studio_runtime.py", "code/studio_runtime.py"),
    ]


def build_model_tar():
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for path, arcname in code_files():
            tar.add(path, arcname=arcname)
    return buf.getvalue()


def weights_env(weights_uri, model_id):
    """Staged weights at /opt/ml/model serve requests for model_id locally; other model_ids still use Hugging Face."""
    if not weights_uri:
        return {}
    return {"IMAGE_LOCAL_MODEL_DIR": "/opt/ml/model", "IMAGE_LOCAL_MODEL_ID": model_id}


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    dc.add_common_args(
        p,
        default_instance="ml.g7.2xlarge",
        default_prefix="image",
        instance_help="ml.g7.2xlarge (RTX PRO 4500 32GB, default) or ml.g7e.2xlarge (RTX PRO 6000 96GB, larger models)",
    )
    p.add_argument("--image-uri", default=None, help="override container (default: AWS PyTorch inference DLC)")
    p.add_argument(
        "--default-model",
        default="Tongyi-MAI/Z-Image-Turbo",
        help=f"model preloaded at start; built-in presets: {', '.join(PRESET_MODELS)} (any diffusers model works)",
    )
    p.add_argument(
        "--pipeline",
        default=None,
        help="diffusers pipeline class of --default-model when it has no built-in preset, e.g. ModularPipeline",
    )
    p.add_argument("--cpu-offload", action="store_true", help="enable_model_cpu_offload() (slower, less VRAM)")
    p.add_argument(
        "--quant",
        default="bf16",
        choices=["bf16", "fp8", "int8", "nf4"],
        help="weight quantization of transformer + text_encoder (fp8 needs L4/L40S/H100: ml.g6*/ml.g6e*/ml.p5*)",
    )
    args = p.parse_args(argv)

    session = dc.cli.session(args.profile, args.region)
    region = session.region_name
    account = session.client("sts").get_caller_identity()["Account"]
    bucket = args.bucket or f"sagemaker-{region}-{account}"
    role = dc.resolve_role(session.client("iam"), args.role_arn)
    name = args.endpoint_name or dc.default_endpoint_name("image")
    image_uri = args.image_uri or default_image_uri(region)
    hf_token, source = dc.resolve_hf_token()
    fallbacks = dc.fallback_types(args)
    dc.log(
        f"region={region} bucket={bucket} endpoint={name} instance={args.instance_type} model={args.default_model}", TAG
    )
    dc.log(f"role={role} quant={args.quant}", TAG)
    variant = {"quant": args.quant, "model_id": args.default_model}
    if args.quant == "fp8" and not args.instance_type.startswith(("ml.g6", "ml.g7", "ml.p5")):
        dc.log(f"warning: fp8 needs compute capability >= 8.9; {args.instance_type} may not support it", TAG)
    dc.log(f"hf_token={'****** (from ' + source + ')' if hf_token else 'not set'}", TAG)
    autoscale = dc.resolve_autoscale(args, TAG)
    keep_warm = dc.keep_warm_opts(args)
    mds = dc.weights_model_data_source(args.weights_s3_uri)
    if args.dry_run:
        plan = [
            f"upload code to {args.weights_s3_uri.rstrip('/')}/code/ (ModelDataSource)"
            if mds
            else f"upload s3://{bucket}/{args.s3_prefix}/model/model.tar.gz",
            f"create model / endpoint config / async endpoint {name} on {args.instance_type}",
        ]
        if autoscale:
            plan.append(f"configure autoscale-to-zero (keep-warm={keep_warm['mode']})")
        for line in plan:
            dc.log(f"[dry-run] {line}", TAG)
        return dc.result(
            "image",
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
            env=weights_env(args.weights_s3_uri, args.default_model),
        )

    s3 = session.client("s3")
    dc.ensure_bucket(s3, bucket, region, TAG)
    if mds:
        dc.upload_code_files(s3, args.weights_s3_uri, code_files(), TAG)
        model_data = None
    else:
        model_key = f"{args.s3_prefix}/model/model.tar.gz"
        s3.put_object(Bucket=bucket, Key=model_key, Body=build_model_tar())
        model_data = f"s3://{bucket}/{model_key}"
    env = {
        "TS_MAX_REQUEST_SIZE": "100000000",
        "TS_MAX_RESPONSE_SIZE": "100000000",
        "TS_DEFAULT_RESPONSE_TIMEOUT": "3600",
        "SAGEMAKER_PROGRAM": "inference.py",
        "SAGEMAKER_MODEL_SERVER_WORKERS": "1",
        "IMAGE_DEFAULT_MODEL": args.default_model,
        **({"IMAGE_DEFAULT_PIPELINE": args.pipeline} if args.pipeline else {}),
        "IMAGE_QUANT": args.quant,
        "IMAGE_PRELOAD": "1",
        "HF_HOME": "/tmp/hf",  # nosec B108 - same HF_HOME as the image's Dockerfile ENV; the container's own cache dir, not a shared temp file
        **weights_env(args.weights_s3_uri, args.default_model),
    }
    if args.cpu_offload:
        env["IMAGE_CPU_OFFLOAD"] = "1"
    endpoint_token = dc.endpoint_hf_token(args, hf_token, TAG)
    if endpoint_token:
        env["HF_TOKEN"] = endpoint_token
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
        notification=dc.notification_config(args),
        model_data=model_data,
        model_data_source=mds,
        wait=not args.no_wait,
        autoscale=autoscale,
        max_capacity=args.max_capacity,
        tag=TAG,
        model="image",
        keep_warm=keep_warm,
    )
    out = dc.result(
        "image",
        endpoint_name=name,
        bucket=bucket,
        region=region,
        s3_prefix=args.s3_prefix,
        instance_type=args.instance_type,
        instance_pools=[args.instance_type, *fallbacks],
        autoscale_to_zero=autoscaled,
        status=status,
        image_uri=image_uri,
        default_model=args.default_model,
        model_data=model_data,
        notification=dc.notification_config(args),
        hf_token=dc.mask(hf_token),
        variant=variant,
        keep_warm=keep_warm["mode"] if autoscaled else "none",
        weights_s3_uri=args.weights_s3_uri,
    )
    dc.print_summary(out)
    return out


if __name__ == "__main__":
    sys.exit(dc.cli.run(main))
