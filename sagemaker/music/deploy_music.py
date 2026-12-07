#!/usr/bin/env python3
"""Deploy the music module to a SageMaker Async Inference endpoint (stable path for the studio).

Runtimes (--runtime):
  ace-step  public music image (flavor music, infra/build_image.py): ACE-Step 1.5 (MIT code + weights), lyrics + style
            tags → full song with vocals, Chinese lyrics supported. Weights from infra/stage_weights.py --key ace-step-15
            (or ace-step-15-xl) mounted read-only at /opt/ml/model; nothing is downloaded at cold start.
            Default ml.g7.2xlarge (32 GB) for turbo + 1.7B LM; ml.g7e.2xlarge (96 GB) for --dit-model acestep-v15-xl-sft.

More music runtimes can come from extensions: a sagemaker/extensions/<ext>/deploy_ext.py defining music_main(argv)
(and MUSIC_RUNTIMES) receives the whole command line minus --runtime. An extension may declare MUSIC_DEFAULT_RUNTIME,
which then becomes the default --runtime (keeps model configs written before this script had a public runtime working).
Asking for a runtime that no installed extension provides fails with a clear error.

Example:
  python music/deploy_music.py --region us-west-2 --runtime ace-step \\
      --image-uri <acct>.dkr.ecr.us-west-2.amazonaws.com/kiloframe-music:<tag> \\
      --weights-s3-uri s3://<bucket>/music/weights/ace-step-15/ \\
      --success-topic-arn <arn> --error-topic-arn <arn> --autoscale-to-zero --keep-warm none
GPU instances are billed while InService — use --autoscale-to-zero and clean up with ../cleanup.py.

Last STDOUT line: MUSE_RESULT {...} (or MUSE_ERROR, exit 1).
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "common"))
import deploy_common as dc  # noqa: E402

TAG = "deploy-music"
MODEL = "music"  # model / module id (endpoint name kiloframe-music-<ts>, deploy result "model")
PUBLIC_RUNTIMES = ("ace-step",)
ENGINES = ("ace-step",)  # engines of the music image (music/engines.py)
# DiT checkpoints of ACE-Step 1.5 (sub-directories of the staged weights). turbo: 8 steps, fits 24 GB;
# xl-sft: 4B XL DiT, best quality, 50 steps, needs ≥ 40 GB with the 4B LM (see docs/models.md, music section).
DIT_MODELS = ("acestep-v15-turbo", "acestep-v15-sft", "acestep-v15-base", "acestep-v15-xl-turbo", "acestep-v15-xl-sft")
LM_MODELS = ("none", "acestep-5Hz-lm-0.6B", "acestep-5Hz-lm-1.7B", "acestep-5Hz-lm-4B")
DEFAULTS = {
    "runtime": "ace-step",
    "engine": "ace-step",
    "dit_model": "acestep-v15-turbo",
    "lm_model": "acestep-5Hz-lm-1.7B",
}
DEFAULT_INSTANCE = "ml.g7.2xlarge"  # 1x RTX PRO 4500 32 GB Blackwell — turbo + 1.7B LM fit without offload
NVME_ONLY_PREFIXES = ("ml.p4d.", "ml.p4de.", "ml.p5.", "ml.p5e.", "ml.p5en.", "ml.g6e.", "ml.g5.", "ml.g7.", "ml.g7e.")
EXTENSIONS = [e for e in dc.load_extensions("deploy_ext") if hasattr(e, "music_main")]


def ext_runtimes(e):
    """Runtimes served by an extension (MUSIC_RUNTIMES; older extensions without it: the extension's directory name)."""
    return tuple(getattr(e, "MUSIC_RUNTIMES", None) or (e.EXTENSION_NAME,))


def runtimes():
    return [*PUBLIC_RUNTIMES, *(r for e in EXTENSIONS for r in ext_runtimes(e))]


def default_runtime():
    return next(
        (e.MUSIC_DEFAULT_RUNTIME for e in EXTENSIONS if getattr(e, "MUSIC_DEFAULT_RUNTIME", None)), DEFAULTS["runtime"]
    )


def extension_for(runtime):
    return next((e for e in EXTENSIONS if runtime in ext_runtimes(e)), None)


def split_runtime(argv):
    """(--runtime value or None, argv without --runtime) — the extension's own parser does not know the flag."""
    pre = argparse.ArgumentParser(add_help=False)
    pre.add_argument("--runtime", default=None)
    known, _ = pre.parse_known_args(argv)
    rest, skip = [], False
    for a in argv:
        if skip:
            skip = False
            continue
        if a == "--runtime":
            skip = True
            continue
        if a.startswith("--runtime="):
            continue
        rest.append(a)
    return known.runtime, rest


def build_env(args):
    """Container env of the public music image (music/serve.py, music/runner.py)."""
    env = {
        "MUSIC_ENGINE": args.engine,
        "MUSIC_WEIGHTS_DIR": "/opt/ml/model",
        "ACESTEP_DIT_MODEL": args.dit_model,
        "ACESTEP_LM_MODEL": args.lm_model,
        "MUSIC_MAX_SECONDS": str(args.max_seconds),
        "MUSIC_MEMORY": args.memory,
        # weights come from /opt/ml/model only: never reach out to Hugging Face / ModelScope at run time
        "HF_HUB_OFFLINE": "1",
        "TRANSFORMERS_OFFLINE": "1",
        "HF_HOME": "/tmp/hf",  # nosec B108 - same HF_HOME as the image's Dockerfile ENV; the container's own cache dir, not a shared temp file
    }
    return env


def parse_args(argv):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    dc.add_common_args(
        p,
        default_instance=DEFAULT_INSTANCE,
        default_prefix=MODEL,
        instance_help=f"default {DEFAULT_INSTANCE} (32 GB); ml.g7e.2xlarge (96 GB) for --dit-model acestep-v15-xl-sft "
        "with the 4B LM. g6 / g5 are not validated",
    )
    p.add_argument("--runtime", default=DEFAULTS["runtime"], help=f"{' | '.join(runtimes())}")
    p.add_argument("--image-uri", required=True, help="BYOC image from infra/build_image.py --flavor music")
    p.add_argument(
        "--engine",
        default=DEFAULTS["engine"],
        choices=ENGINES,
        help="default engine of the endpoint (a request may still pick the other one if its weights are staged)",
    )
    p.add_argument("--dit-model", default=DEFAULTS["dit_model"], choices=DIT_MODELS)
    p.add_argument(
        "--lm-model",
        default=DEFAULTS["lm_model"],
        choices=LM_MODELS,
        help="ACE-Step 5Hz LM planner (song structure / metadata / captions); none = DiT only (lowest VRAM)",
    )
    p.add_argument(
        "--max-seconds", type=int, default=600, help="upper bound for duration_seconds (ACE-Step supports 10–600)"
    )
    p.add_argument(
        "--memory",
        default="auto",
        choices=["auto", "full", "offload"],
        help="auto: CPU-offload the idle models on GPUs under 40 GB; full: everything resident",
    )
    p.add_argument("--volume-size-gb", type=int, default=100, help="EBS size; ignored on NVMe-instance-store types")
    args = p.parse_args(argv)
    if args.runtime not in PUBLIC_RUNTIMES:
        raise dc.cli.UsageError(
            f"runtime {args.runtime!r} is not available in this checkout (public: {', '.join(PUBLIC_RUNTIMES)})"
        )
    if not args.weights_s3_uri and not args.dry_run:
        raise dc.cli.UsageError(
            "--weights-s3-uri is required: stage the weights first with "
            "python infra/stage_weights.py --key ace-step-15 (the image never downloads them at start)"
        )
    return args


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    runtime, rest = split_runtime(argv)
    runtime = runtime or default_runtime()
    ext = extension_for(runtime)
    if ext is not None:
        return ext.music_main(rest)
    if runtime not in PUBLIC_RUNTIMES:
        raise dc.cli.UsageError(
            f"music runtime {runtime!r} is not available in this checkout (public: {', '.join(PUBLIC_RUNTIMES)}); "
            "extension runtimes are registered by sagemaker/extensions/<ext>/deploy_ext.py, which is not present"
        )
    args = parse_args([*rest, "--runtime", runtime])
    variant = {
        "runtime": runtime,
        "engine": args.engine,
        "dit_model": args.dit_model,
        "lm_model": args.lm_model,
        "quant": "bf16",
    }

    session = dc.cli.session(args.profile, args.region)
    region = session.region_name
    account = session.client("sts").get_caller_identity()["Account"]
    bucket = args.bucket or f"sagemaker-{region}-{account}"
    role = dc.resolve_role(session.client("iam"), args.role_arn)
    name = args.endpoint_name or dc.default_endpoint_name(MODEL)
    fallbacks = dc.fallback_types(args)
    dc.log(
        f"region={region} bucket={bucket} endpoint={name} instance={args.instance_type} runtime={runtime} "
        f"engine={args.engine} dit={args.dit_model} lm={args.lm_model}",
        TAG,
    )
    dc.log(f"role={role}", TAG)
    autoscale = dc.resolve_autoscale(args, TAG)
    keep_warm = dc.keep_warm_opts(args)
    env = build_env(args)
    if args.dry_run:
        plan = [f"create model / endpoint config / async endpoint {name} on {args.instance_type} with {args.image_uri}"]
        if args.weights_s3_uri:
            plan.append(f"ModelDataSource {args.weights_s3_uri} -> /opt/ml/model")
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
            variant=variant,
            keep_warm=keep_warm["mode"],
            weights_s3_uri=args.weights_s3_uri,
            env=env,
        )
    dc.ensure_bucket(session.client("s3"), bucket, region, TAG)
    volume = None if args.instance_type.startswith(NVME_ONLY_PREFIXES) else args.volume_size_gb
    status, autoscaled = dc.create_async_endpoint(
        session,
        name=name,
        role=role,
        image_uri=args.image_uri,
        env=env,
        instance_type=args.instance_type,
        fallback_instance_types=fallbacks,
        provision_timeout=args.provision_timeout,
        instance_count=args.instance_count,
        bucket=bucket,
        prefix=args.s3_prefix,
        notification=dc.notification_config(args),
        model_data_source=dc.weights_model_data_source(args.weights_s3_uri),
        startup_timeout=1800,
        download_timeout=1800,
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
        notification=dc.notification_config(args),
        variant=variant,
        keep_warm=keep_warm["mode"] if autoscaled else "none",
        weights_s3_uri=args.weights_s3_uri,
    )
    dc.print_summary(out)
    return out


if __name__ == "__main__":
    sys.exit(dc.cli.run(main))
