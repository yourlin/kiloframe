#!/usr/bin/env python3
"""Deploy the video module to a SageMaker Async Inference endpoint (BYOC image from infra/build_image.py).

Runtimes (--runtime):
  sdcpp   stable-diffusion.cpp image (flavor video / video-plus). --video-model wan22 (default): Wan2.2 A14B GGUF
          (Apache-2.0), text-to-video and image-to-video, weights from infra/stage_weights.py --key wan22-a14b-q8
          mounted at /opt/ml/model. Default instance ml.g7.4xlarge (1x RTX PRO 4500 32GB, 64GB RAM).
  avatar  digital human (InfiniteTalk, Apache-2.0; flavor avatar). --video-model infinitetalk selects it too.
          Default instance ml.g7e.4xlarge (InfiniteTalk needs 128 GB host RAM).

More runtimes / video models can come from extensions: every sagemaker/extensions/<ext>/deploy_ext.py is loaded when
present and may add runtimes, video models, flags, defaults and container env (see the extension's README). Asking for
a runtime or video model that no installed extension provides fails with a clear error.

Example:
  python video/deploy_video.py --region us-west-2 --runtime sdcpp --video-model wan22 --gguf-quant Q8_0 \\
      --image-uri <acct>.dkr.ecr.us-west-2.amazonaws.com/kiloframe-video-plus:<tag> \\
      --weights-s3-uri s3://<bucket>/video/weights/wan22-a14b-q8/ \\
      --success-topic-arn <arn> --error-topic-arn <arn> --autoscale-to-zero
GPU instances are billed while InService — use --autoscale-to-zero and clean up with ../cleanup.py.
"""

import argparse
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "common"))
import deploy_common as dc  # noqa: E402

TAG = "deploy-video"
MODEL = "video"  # model / module id (endpoint name kiloframe-video-<ts>, deploy result "model")
QUANT_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$")
PUBLIC_RUNTIMES = ("sdcpp", "avatar")
PUBLIC_VIDEO_MODELS = ("wan22", "infinitetalk")
DEFAULTS = {"runtime": "sdcpp", "video_model": "wan22", "gguf_quant": "Q8_0"}
DEFAULT_INSTANCE = {"sdcpp": "ml.g7.4xlarge", "avatar": "ml.g7e.4xlarge"}
SDCPP_DEFAULT_INSTANCE = DEFAULT_INSTANCE["sdcpp"]
NVME_ONLY_PREFIXES = ("ml.p4d.", "ml.p4de.", "ml.p5.", "ml.p5e.", "ml.p5en.", "ml.g6e.", "ml.g5.", "ml.g7.", "ml.g7e.")
EXTENSIONS = dc.load_extensions("deploy_ext")


def runtimes():
    return [*PUBLIC_RUNTIMES, *(r for e in EXTENSIONS for r in getattr(e, "RUNTIMES", ()))]


def video_models():
    return [*PUBLIC_VIDEO_MODELS, *(m for e in EXTENSIONS for m in getattr(e, "VIDEO_MODELS", ()))]


def defaults():
    """Public defaults, overridden by the first extension that declares DEFAULTS (keeps its previous CLI behaviour)."""
    out = dict(DEFAULTS)
    for e in EXTENSIONS:
        if getattr(e, "DEFAULTS", None):
            out.update(e.DEFAULTS)
            break
    return out


def extension_for(args):
    """The extension that serves this deployment — its own runtime, or one of its video models on the sdcpp runtime —
    or None for the public runtimes / models."""
    runtime, model = getattr(args, "runtime", None), getattr(args, "video_model", None)
    for e in EXTENSIONS:
        if runtime in getattr(e, "RUNTIMES", ()) or (runtime == "sdcpp" and model in getattr(e, "VIDEO_MODELS", ())):
            return e
    return None


def extension_for_model(video_model):
    return next((e for e in EXTENSIONS if video_model in getattr(e, "VIDEO_MODELS", ())), None)


def _unavailable(kind, value, public):
    return dc.cli.UsageError(
        f"{kind} {value!r} is not available in this checkout (public: {', '.join(public)}); "
        f"extension {kind}s are registered by sagemaker/extensions/<ext>/deploy_ext.py, which is not present"
    )


def check_quant(video_model, quant):
    """Wan2.2 files come from the staged weights (built-in or the user's model config), so any well-formed quant name
    is allowed — wan_runner fails with a clear message if those files are missing. Extensions may restrict theirs."""
    ext = extension_for_model(video_model)
    if ext is not None and hasattr(ext, "check_quant"):
        ext.check_quant(quant)
    if not QUANT_RE.match(quant or ""):
        raise dc.cli.UsageError("--gguf-quant must be letters, digits, '_', '.', '-' (e.g. Q8_0, Q4_K_M)")


def build_env(args, hf_token):
    runtime = getattr(args, "runtime", "sdcpp")
    ext = extension_for(args)
    if ext is not None:
        return ext.build_env(args, hf_token)
    if runtime == "avatar":  # digital-human image (InfiniteTalk): weights mounted from S3
        env = {"AVATAR_WEIGHTS_DIR": "/opt/ml/model", "HF_HOME": "/tmp/hf", "AVATAR_MAX_SECONDS": "60"}  # nosec B108 - same HF_HOME as the image's Dockerfile ENV; the container's own cache dir, not a shared temp file
    elif runtime == "sdcpp":
        env = {
            "MUSE_VIDEO_MODEL": getattr(args, "video_model", "wan22"),  # serve.py → wan_runner
            "WAN_GGUF_QUANT": args.gguf_quant,
            "WAN_STEPS": str(getattr(args, "wan_steps", 20)),
            "VIDEO_TIMEOUT_SECONDS": "3500",
            "HF_HOME": "/tmp/hf",  # nosec B108 - same HF_HOME as the image's Dockerfile ENV; the container's own cache dir, not a shared temp file
        }
        if getattr(args, "model_s3_uri", None):
            env["VIDEO_WEIGHTS_DIR"] = "/opt/ml/model"
    else:
        raise _unavailable("runtime", runtime, PUBLIC_RUNTIMES)
    if hf_token:
        env["HF_TOKEN"] = hf_token
    return env


def parse_args(argv=None):
    d = defaults()
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    dc.add_common_args(
        p,
        default_instance=None,
        default_prefix=MODEL,
        instance_help=f"default per runtime: {', '.join(f'{k} {v}' for k, v in DEFAULT_INSTANCE.items())}",
    )
    p.add_argument(
        "--image-uri", required=True, help="BYOC image from infra/build_image.py (flavor video / video-plus / avatar)"
    )
    p.add_argument("--model-s3-uri", default=None, help="alias of --weights-s3-uri")
    p.add_argument("--volume-size-gb", type=int, default=500, help="EBS size; ignored on NVMe-instance-store types")
    p.add_argument("--runtime", default=d["runtime"], help=f"{' | '.join(runtimes())} (default {d['runtime']})")
    p.add_argument(
        "--video-model", default=d["video_model"], help=f"{' | '.join(video_models())} (default {d['video_model']})"
    )
    p.add_argument(
        "--gguf-quant",
        default=None,
        help=f"--runtime sdcpp: denoiser quantization (default {d['gguf_quant']}); Wan: any "
        "GGUF quant whose files are in the staged weights, e.g. Q8_0 / Q4_K_M",
    )
    p.add_argument("--wan-steps", type=int, default=20)
    for e in EXTENSIONS:
        if hasattr(e, "add_args"):
            e.add_args(p)
    args = p.parse_args(argv)
    if args.runtime not in runtimes():
        raise _unavailable("runtime", args.runtime, PUBLIC_RUNTIMES)
    if args.video_model not in video_models():
        raise _unavailable("video model", args.video_model, PUBLIC_VIDEO_MODELS)
    if args.video_model == "infinitetalk":
        args.runtime = "avatar"
    ext = extension_for(args)
    # an extension's default quant applies only to its own models (Wan keeps the public default even when one is installed)
    args.gguf_quant = (
        args.gguf_quant
        or getattr(extension_for_model(args.video_model), "DEFAULT_QUANT", None)
        or DEFAULTS["gguf_quant"]
    )
    check_quant(args.video_model, args.gguf_quant)
    # --weights-s3-uri (infra/stage_weights.py) is the common name; --model-s3-uri kept as an alias
    args.model_s3_uri = args.model_s3_uri or args.weights_s3_uri
    if not args.instance_type:
        args.instance_type = (
            (getattr(ext, "DEFAULT_INSTANCE", {}) or {}).get(args.runtime)
            or DEFAULT_INSTANCE.get(args.runtime)
            or SDCPP_DEFAULT_INSTANCE
        )
    if ext is not None and hasattr(ext, "validate"):
        ext.validate(args)
    return args, ext


def main(argv=None):
    args, ext = parse_args(argv)
    variant = {"runtime": args.runtime, "quant": args.gguf_quant if args.runtime == "sdcpp" else "bf16"}
    extra = ext.result_extra(args) if ext is not None and hasattr(ext, "result_extra") else {}

    session = dc.cli.session(args.profile, args.region)
    region = session.region_name
    account = session.client("sts").get_caller_identity()["Account"]
    bucket = args.bucket or f"sagemaker-{region}-{account}"
    role = dc.resolve_role(session.client("iam"), args.role_arn)
    name = args.endpoint_name or dc.default_endpoint_name(MODEL)
    hf_token, source = dc.resolve_hf_token()
    fallbacks = dc.fallback_types(args)
    dc.log(
        f"region={region} bucket={bucket} endpoint={name} instance={args.instance_type} runtime={args.runtime} "
        f"video_model={args.video_model}",
        TAG,
    )
    dc.log(f"role={role}", TAG)
    dc.log(f"hf_token={'****** (from ' + source + ')' if hf_token else 'not set'}", TAG)
    if args.runtime == "sdcpp":
        dc.log(f"runtime=sdcpp quant={args.gguf_quant}", TAG)
    if ext is not None and hasattr(ext, "log_notes"):
        for line in ext.log_notes(args):
            dc.log(line, TAG)
    autoscale = dc.resolve_autoscale(args, TAG)
    keep_warm = dc.keep_warm_opts(args)
    if args.dry_run:
        plan = [f"create model / endpoint config / async endpoint {name} on {args.instance_type} with {args.image_uri}"]
        if args.model_s3_uri:
            plan.append(f"ModelDataSource {args.model_s3_uri} -> /opt/ml/model")
        if autoscale:
            plan.append(f"configure autoscale-to-zero (keep-warm={keep_warm['mode']})")
        for line in plan:
            dc.log(f"[dry-run] {line}", TAG)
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
            image_uri=args.image_uri,
            **extra,
            variant=variant,
            keep_warm=keep_warm["mode"],
            weights_s3_uri=args.model_s3_uri,
            env=build_env(args, None),
        )
    dc.ensure_bucket(session.client("s3"), bucket, region, TAG)

    model_data_source = dc.weights_model_data_source(args.model_s3_uri)
    small = args.runtime in ("sdcpp", "avatar") or getattr(ext, "SMALL_VOLUME", False)
    volume_gb = 200 if small and args.volume_size_gb == 500 else args.volume_size_gb
    volume = None if args.instance_type.startswith(NVME_ONLY_PREFIXES) else volume_gb
    status, autoscaled = dc.create_async_endpoint(
        session,
        name=name,
        role=role,
        image_uri=args.image_uri,
        env=build_env(args, dc.endpoint_hf_token(args, hf_token, TAG)),
        instance_type=args.instance_type,
        fallback_instance_types=fallbacks,
        provision_timeout=args.provision_timeout,
        instance_count=args.instance_count,
        bucket=bucket,
        prefix=args.s3_prefix,
        notification=dc.notification_config(args),
        model_data_source=model_data_source,
        startup_timeout=3600,
        download_timeout=3600,
        volume_size_gb=volume,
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
        image_uri=args.image_uri,
        **extra,
        notification=dc.notification_config(args),
        hf_token=dc.mask(hf_token),
        variant=variant,
        keep_warm=keep_warm["mode"] if autoscaled else "none",
        weights_s3_uri=args.model_s3_uri,
    )
    dc.print_summary(out)
    return out


if __name__ == "__main__":
    sys.exit(dc.cli.run(main))
