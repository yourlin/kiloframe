"""Shared helpers for the deploy scripts (image/deploy_image.py, video/deploy_video.py, extension deploy scripts).

boto3 only. Nothing here runs at import time; every AWS call happens inside the deploy scripts' main().
"""

from __future__ import annotations

import importlib.util
import json
import os
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cli_contract as cli  # noqa: E402

# Resource naming (one place). New resources use the "kiloframe" prefix; "muse" is the pre-rename prefix and is only
# recognised (adopting / cleaning up endpoints created before the rename), never used to create anything new.
PREFIX = "kiloframe"
LEGACY_PREFIXES = ("muse",)
ROLE_PREFIX = "Kiloframe"
TAG = "kiloframe"
SSM_PREFIX = "/kiloframe"
STUDIO_ROLE = f"{ROLE_PREFIX}SageMakerRole"
# looked up in this order when no --role-arn is given: pre-rename studio role, then the old SageMaker default
LEGACY_ROLES = ("MuseStudioSageMakerRole", "sagemaker_execution_role")
TAG_KEY = f"{TAG}:module"

# Modules = S3 prefixes = model ids in deploy results and endpoint names (kiloframe-<module>-YYYYMMDD-HHMMSS).
MODULES = ("image", "video", "music")
# Pre-rename S3 prefixes / model ids, only read (adopting endpoints, cleanup, reusing staged weights), never written.
LEGACY_MODULE_PREFIXES = {"h3": "video", "yue2": "music"}
PREFIX_TO_MODULE = {**{m: m for m in MODULES}, **LEGACY_MODULE_PREFIXES}
ALL_PREFIXES = tuple(PREFIX_TO_MODULE)  # every S3 prefix the studio may read: new + legacy
MODULE_OF = PREFIX_TO_MODULE  # model id (new or legacy) -> module
ENDPOINT_NAME_RE = re.compile(
    rf"^(?:{'|'.join((PREFIX, *LEGACY_PREFIXES))})-({'|'.join(PREFIX_TO_MODULE)})-(\d{{8}}-\d{{6}})$"
)


def legacy_prefixes(module):
    """Pre-rename S3 prefixes of a module (from LEGACY_MODULE_PREFIXES)."""
    return tuple(p for p, m in LEGACY_MODULE_PREFIXES.items() if m == module)


def module_of_endpoint(name):
    """Module of a studio endpoint name (kiloframe-/muse- + module or legacy model id + timestamp), else None."""
    m = ENDPOINT_NAME_RE.match(str(name or ""))
    return PREFIX_TO_MODULE[m.group(1)] if m else None


# ---- AWS Deep Learning Containers (PyTorch inference DLC used by the DLC-based deploy scripts) ----
# Available tags: https://github.com/aws/deep-learning-containers/blob/master/available_images.md
DLC_DEFAULT_ACCOUNT = "763104351884"
DEFAULT_DLC_REPO = "pytorch-inference"
DEFAULT_DLC_TAG = "2.6.0-gpu-py312-cu124-ubuntu22.04-sagemaker"
DLC_ACCOUNTS = {  # regions whose DLC registry is not 763104351884
    "af-south-1": "626614931356",
    "ap-east-1": "871362719292",
    "ap-south-2": "772153158452",
    "ap-southeast-3": "907027046896",
    "ap-southeast-4": "457447274322",
    "ca-west-1": "204538143572",
    "eu-central-2": "380420809688",
    "eu-south-1": "692866216735",
    "eu-south-2": "503227376785",
    "il-central-1": "780543022126",
    "me-central-1": "914824155844",
    "me-south-1": "217643126080",
    "cn-north-1": "727897471807",
    "cn-northwest-1": "727897471807",
}


def dlc_account(region):
    return DLC_ACCOUNTS.get(region, DLC_DEFAULT_ACCOUNT)


def default_image_uri(region):
    suffix = "amazonaws.com.cn" if region.startswith("cn-") else "amazonaws.com"
    return f"{dlc_account(region)}.dkr.ecr.{region}.{suffix}/{DEFAULT_DLC_REPO}:{DEFAULT_DLC_TAG}"


# ---- extensions (sagemaker/extensions/<name>/, left out of the public export) ----
EXTENSIONS_DIR = Path(__file__).resolve().parent.parent / "extensions"


def load_extensions(module_name, root=None):
    """Import <root>/<ext>/<module_name>.py for every extension directory that has one (sorted by name).
    Returns [] when sagemaker/extensions/ does not exist, so public builds behave as if no extension was ever there."""
    root = Path(root) if root else EXTENSIONS_DIR
    mods = []
    if not root.is_dir():
        return mods
    for d in sorted(root.iterdir()):
        f = d / f"{module_name}.py"
        if d.is_dir() and f.is_file():
            spec = importlib.util.spec_from_file_location(f"kiloframe_ext_{d.name}_{module_name}", f)
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            mod.EXTENSION_NAME = d.name
            mod.EXTENSION_DIR = d
            mods.append(mod)
    return mods


def is_studio_name(name):
    """True for endpoints / configs / models created by this studio (current or pre-rename prefix)."""
    return any(str(name).startswith(f"{p}-") for p in (PREFIX, *LEGACY_PREFIXES))


def service_trust(service, account=None):
    """Trust policy for an AWS service principal; with an account, only on behalf of that account (confused-deputy protection)."""
    stmt = {"Effect": "Allow", "Principal": {"Service": service}, "Action": "sts:AssumeRole"}
    if account:
        stmt["Condition"] = {"StringEquals": {"aws:SourceAccount": str(account)}}
    return {"Version": "2012-10-17", "Statement": [stmt]}


def ensure_trust(iam, role, trust):
    """Update an existing role's trust policy when it differs (e.g. to add aws:SourceAccount). Returns True if updated.
    Without iam:UpdateAssumeRolePolicy (the EC2 instance role deliberately lacks it) it logs a hint and keeps the old trust."""
    current = role.get("AssumeRolePolicyDocument")
    if isinstance(current, str):
        import urllib.parse

        current = json.loads(urllib.parse.unquote(current))
    if current == trust:
        return False
    try:
        iam.update_assume_role_policy(RoleName=role["RoleName"], PolicyDocument=json.dumps(trust))
    except Exception as e:  # noqa: BLE001
        if cli.error_code(e) not in ("AccessDenied", "AccessDeniedException"):
            raise
        cli.log(
            f"IAM role {role['RoleName']}: no permission to add the aws:SourceAccount condition to its trust policy; "
            "run the script once with administrator credentials to tighten it"
        )
        return False
    cli.log(f"IAM role {role['RoleName']} trust policy updated (aws:SourceAccount condition)")
    return True


def role_boundary_kwargs():
    """Extra iam.create_role kwargs: when the studio runs with a restricted identity (the EC2 CloudFormation stack),
    every role it creates must carry the stack's permissions boundary (KILOFRAME_ROLE_PERMISSIONS_BOUNDARY = policy ARN; MUSE_* still accepted),
    otherwise IAM denies CreateRole. Locally (env unset) nothing changes."""
    arn = (
        os.environ.get("KILOFRAME_ROLE_PERMISSIONS_BOUNDARY") or os.environ.get("MUSE_ROLE_PERMISSIONS_BOUNDARY") or ""
    ).strip()
    return {"PermissionsBoundary": arn} if arn else {}


def log(msg, tag="deploy"):
    cli.log(f"{tag}: {msg}")


def resolve_hf_token(_unused=None):
    """env HF_TOKEN > $HF_HOME/token (~/.cache/huggingface/token). Returns (value, source).

    Never taken from argv (would leak into process listings / shell history)."""
    if os.environ.get("HF_TOKEN"):
        return os.environ["HF_TOKEN"], "env HF_TOKEN"
    token_file = Path(os.environ.get("HF_HOME", Path.home() / ".cache" / "huggingface")) / "token"
    if token_file.is_file():
        value = token_file.read_text(encoding="utf-8").strip()
        if value:
            return value, str(token_file)
    return None, None


def endpoint_hf_token(args, hf_token, tag="deploy"):
    """The HF token to put into the SageMaker Model environment, or None.

    The Model environment is readable by anyone allowed to call DescribeModel, so the token is only passed when the
    endpoint really downloads from the Hugging Face Hub at run time: no --weights-s3-uri (weights not staged on S3), or
    an explicit --pass-hf-token (e.g. gated models requested at run time). Runtime extras (SeedVR2, lip-sync, speech,
    cutout) download public repos and need no token."""
    if not hf_token:
        return None
    if getattr(args, "pass_hf_token", False) or not getattr(args, "weights_s3_uri", None):
        log("HF token is passed to the endpoint environment (readable via DescribeModel)", tag)
        return hf_token
    log("HF token not passed to the endpoint: weights are staged on S3 (--pass-hf-token to override)", tag)
    return None


def mask(value):
    return "******" if value else None


def resolve_role(iam, role_arn):
    """--role-arn > role KiloframeSageMakerRole (infra/prepare.py) > pre-rename MuseStudioSageMakerRole > sagemaker_execution_role."""
    if role_arn:
        return role_arn
    last = None
    for name in (STUDIO_ROLE, *LEGACY_ROLES):
        try:
            return iam.get_role(RoleName=name)["Role"]["Arn"]
        except Exception as e:  # NoSuchEntity -> try the next one
            if cli.error_code(e) != "NoSuchEntity":
                raise
            last = e
    raise last


def default_endpoint_name(model):
    return f"{PREFIX}-{model}-{timestamp()}"


def module_tags(model):
    return [{"Key": TAG_KEY, "Value": MODULE_OF[model]}]


def ensure_bucket(s3, bucket, region, tag="deploy"):
    """Create the bucket if missing, always private (all four Block Public Access settings on)."""
    try:
        s3.head_bucket(Bucket=bucket)
        return False
    except Exception:
        pass
    log(f"creating bucket {bucket}", tag)
    kwargs = {"Bucket": bucket}
    if region != "us-east-1":
        kwargs["CreateBucketConfiguration"] = {"LocationConstraint": region}
    s3.create_bucket(**kwargs)
    s3.put_public_access_block(
        Bucket=bucket,
        PublicAccessBlockConfiguration={
            "BlockPublicAcls": True,
            "IgnorePublicAcls": True,
            "BlockPublicPolicy": True,
            "RestrictPublicBuckets": True,
        },
    )
    s3.put_bucket_encryption(
        Bucket=bucket,
        ServerSideEncryptionConfiguration={
            "Rules": [{"ApplyServerSideEncryptionByDefault": {"SSEAlgorithm": "AES256"}}]
        },
    )
    return True


def add_common_args(p, *, default_instance, default_prefix, instance_help=""):
    p.add_argument("--region", default=os.environ.get("AWS_REGION") or os.environ.get("AWS_DEFAULT_REGION"))
    p.add_argument("--profile", default=None)
    p.add_argument(
        "--role-arn",
        default=None,
        help="SageMaker execution role (default: KiloframeSageMakerRole from infra/prepare.py, then pre-rename roles)",
    )
    p.add_argument("--bucket", default=None, help="default: sagemaker-<region>-<account>")
    p.add_argument("--instance-type", default=default_instance, help=instance_help)
    p.add_argument(
        "--fallback-instance-types",
        default="",
        help="comma-separated fallback instance types, in priority order after --instance-type (SageMaker instance "
        "pools, max 4): when the primary type has no capacity, the endpoint provisions the next one, also on "
        "scale-out from zero",
    )
    p.add_argument(
        "--provision-timeout",
        type=int,
        default=1800,
        help="seconds SageMaker keeps trying the instance pools before failing (300-3600; with fallbacks only)",
    )
    p.add_argument("--instance-count", type=int, default=1)
    p.add_argument("--endpoint-name", default=None)
    p.add_argument("--s3-prefix", default=default_prefix)
    p.add_argument(
        "--success-topic-arn",
        default=None,
        help="SNS topic for async success notifications (from infra/setup_notifications.py)",
    )
    p.add_argument("--error-topic-arn", default=None, help="SNS topic for async error notifications")
    p.add_argument(
        "--include-inference-response",
        action="store_true",
        help="embed the inference response in SNS notifications (IncludeInferenceResponseIn)",
    )
    p.add_argument("--autoscale-to-zero", action="store_true", help="scale to 0 instances when idle (recommended)")
    p.add_argument("--max-capacity", type=int, default=1)
    p.add_argument("--no-wait", action="store_true")
    p.add_argument("--dry-run", action="store_true", help="print the plan; only read-only API calls")
    p.add_argument(
        "--weights-s3-uri",
        default=None,
        help="s3://bucket/<prefix>/weights/<key>/ staged by infra/stage_weights.py; mounted read-only at "
        "/opt/ml/model via ModelDataSource (no Hugging Face download at cold start)",
    )
    p.add_argument(
        "--pass-hf-token",
        action="store_true",
        help="put the HF token into the endpoint environment even when weights are staged on S3 (only for "
        "gated models downloaded at run time; the Model environment is visible via DescribeModel)",
    )
    add_keep_warm_args(p)
    # HF token: env HF_TOKEN or ~/.cache/huggingface/token only (never on the command line)
    return p


# Instance types with local NVMe instance storage only: they reject VolumeSizeInGB
NVME_ONLY_PREFIXES = ("ml.p4d.", "ml.p4de.", "ml.p5.", "ml.p5e.", "ml.p5en.", "ml.g6e.", "ml.g5.", "ml.g7.", "ml.g7e.")
MAX_INSTANCE_POOLS = 5  # SageMaker limit per production variant


def fallback_types(args):
    """--fallback-instance-types as a list: de-duplicated, without the primary, at most 4 (5 pools in total)."""
    out = []
    for t in (getattr(args, "fallback_instance_types", "") or "").split(","):
        t = t.strip()
        if t and t != args.instance_type and t not in out:
            if not re.fullmatch(r"ml\.[a-z0-9]+\.[a-z0-9]+", t):
                raise ValueError(f"invalid instance type {t!r} in --fallback-instance-types")
            out.append(t)
    if len(out) > MAX_INSTANCE_POOLS - 1:
        raise ValueError(
            f"at most {MAX_INSTANCE_POOLS - 1} fallback instance types (SageMaker allows {MAX_INSTANCE_POOLS} pools)"
        )
    return out


def instance_variant(instance_type, fallbacks=(), provision_timeout=1800):
    """ProductionVariant fields selecting the instance(s): InstanceType alone, or InstancePools (priority 1 = the primary)
    plus VariantInstanceProvisionTimeoutInSeconds when there are fallbacks."""
    if not fallbacks:
        return {"InstanceType": instance_type}
    pools = [{"InstanceType": t, "Priority": i + 1} for i, t in enumerate([instance_type, *fallbacks])]
    return {
        "InstancePools": pools,
        "VariantInstanceProvisionTimeoutInSeconds": max(300, min(3600, int(provision_timeout))),
    }


def notification_config(args):
    """NotificationConfig for AsyncInferenceConfig.OutputConfig, or None."""
    cfg = {}
    if args.success_topic_arn:
        cfg["SuccessTopic"] = args.success_topic_arn
    if args.error_topic_arn:
        cfg["ErrorTopic"] = args.error_topic_arn
    if cfg and args.include_inference_response:
        cfg["IncludeInferenceResponseIn"] = [
            k
            for k, v in (
                ("SUCCESS_NOTIFICATION_TOPIC", args.success_topic_arn),
                ("ERROR_NOTIFICATION_TOPIC", args.error_topic_arn),
            )
            if v
        ]
    return cfg or None


def async_output_config(bucket, prefix, notification=None):
    out = {
        "S3OutputPath": f"s3://{bucket}/{prefix}/async/output",
        "S3FailurePath": f"s3://{bucket}/{prefix}/async/failure",
    }
    if notification:
        out["NotificationConfig"] = notification
    return out


def weights_model_data_source(uri):
    """Uncompressed S3 prefix copied by SageMaker to /opt/ml/model before the container starts."""
    if not uri:
        return None
    if not uri.startswith("s3://"):
        raise cli.UsageError("--weights-s3-uri must be an s3:// prefix")
    uri = uri if uri.endswith("/") else uri + "/"
    return {"S3DataSource": {"S3Uri": uri, "S3DataType": "S3Prefix", "CompressionType": "None"}}


def upload_code_files(s3, weights_uri, files, tag="deploy"):
    """With ModelDataSource the DLC reads /opt/ml/model/code/*; put the code files (uncompressed) under <weights>/code/."""
    bucket, prefix = split_s3_uri(weights_uri)
    for path, arcname in files:
        s3.put_object(Bucket=bucket, Key=f"{prefix.rstrip('/')}/{arcname}", Body=Path(path).read_bytes())
    log(f"uploaded {len(files)} code files to {weights_uri.rstrip('/')}/code/", tag)


def split_s3_uri(uri):
    rest = uri[len("s3://") :]
    bucket, _, key = rest.partition("/")
    return bucket, key


# ---- keep-warm (6) ----------------------------------------------------------------------------
KEEP_WARM = ("none", "workhours", "always")


def add_keep_warm_args(p):
    p.add_argument(
        "--keep-warm",
        choices=KEEP_WARM,
        default="none",
        help="none: scale to 0 when idle; workhours: keep 1 instance during --work-hours; always: keep >=1",
    )
    p.add_argument("--timezone", default="Asia/Shanghai", help="IANA timezone for --keep-warm workhours")
    p.add_argument("--work-hours", default="9-19", help="H-H, e.g. 9-19 (start inclusive, stop at the end hour)")
    p.add_argument("--work-days", default="MON-FRI", help="cron day-of-week field, e.g. MON-FRI or MON-SAT")


def resolve_autoscale(args, tag="deploy"):
    """keep-warm policies live on the Application Auto Scaling target, so they imply --autoscale-to-zero."""
    if getattr(args, "keep_warm", "none") != "none" and not args.autoscale_to_zero:
        log(f"--keep-warm {args.keep_warm} implies --autoscale-to-zero", tag)
        return True
    return bool(args.autoscale_to_zero)


def keep_warm_opts(args):
    return {
        "mode": getattr(args, "keep_warm", "none") or "none",
        "timezone": getattr(args, "timezone", "Asia/Shanghai"),
        "work_hours": getattr(args, "work_hours", "9-19"),
        "work_days": getattr(args, "work_days", "MON-FRI"),
    }


def _parse_hours(text):
    try:
        a, b = (int(x) for x in str(text).split("-"))
    except ValueError as e:
        raise cli.UsageError("--work-hours must look like 9-19") from e
    if not (0 <= a < 24 and 0 < b <= 24 and a < b):
        raise cli.UsageError("--work-hours must be within 0-24 and start < end")
    return a, b % 24


def warm_action_names(endpoint_name):
    return f"{PREFIX}-{endpoint_name}-warm-start", f"{PREFIX}-{endpoint_name}-warm-stop"


def apply_keep_warm(session, endpoint_name, opts, max_capacity, tag="deploy"):
    """Requires the scalable target from setup_autoscale_to_zero. always → MinCapacity 1; workhours → two scheduled actions."""
    mode = (opts or {}).get("mode", "none")
    if mode not in KEEP_WARM:
        raise cli.UsageError(f"--keep-warm must be one of {', '.join(KEEP_WARM)}")
    if mode == "none":
        return mode
    aas = session.client("application-autoscaling")
    resource_id = f"endpoint/{endpoint_name}/variant/AllTraffic"
    dim = "sagemaker:variant:DesiredInstanceCount"
    if mode == "always":
        aas.register_scalable_target(
            ServiceNamespace="sagemaker",
            ResourceId=resource_id,
            ScalableDimension=dim,
            MinCapacity=1,
            MaxCapacity=max(1, max_capacity),
        )
        log("keep-warm=always: at least 1 instance stays running (billed continuously)", tag)
        return mode
    start_h, stop_h = _parse_hours(opts.get("work_hours", "9-19"))
    days = opts.get("work_days", "MON-FRI")
    tz = opts.get("timezone", "Asia/Shanghai")
    start_name, stop_name = warm_action_names(endpoint_name)
    for name, hour, min_cap in ((start_name, start_h, 1), (stop_name, stop_h, 0)):
        aas.put_scheduled_action(
            ServiceNamespace="sagemaker",
            ScheduledActionName=name,
            ResourceId=resource_id,
            ScalableDimension=dim,
            Schedule=f"cron(0 {hour} ? * {days} *)",
            Timezone=tz,
            ScalableTargetAction={"MinCapacity": min_cap, "MaxCapacity": max(1, max_capacity)},
        )
    log(f"keep-warm=workhours: 1 instance {start_h}:00-{stop_h}:00 {days} ({tz}), scale to 0 otherwise", tag)
    return mode


def setup_autoscale_to_zero(session, endpoint_name, max_capacity, tag="deploy"):
    """Min 0 instances; target-track backlog per instance; step policy scales out from 0 on backlog."""
    aas = session.client("application-autoscaling")
    cw = session.client("cloudwatch")
    resource_id = f"endpoint/{endpoint_name}/variant/AllTraffic"
    dim = "sagemaker:variant:DesiredInstanceCount"
    aas.register_scalable_target(
        ServiceNamespace="sagemaker",
        ResourceId=resource_id,
        ScalableDimension=dim,
        MinCapacity=0,
        MaxCapacity=max_capacity,
    )
    aas.put_scaling_policy(
        PolicyName=f"{endpoint_name}-backlog-target",
        ServiceNamespace="sagemaker",
        ResourceId=resource_id,
        ScalableDimension=dim,
        PolicyType="TargetTrackingScaling",
        TargetTrackingScalingPolicyConfiguration={
            "TargetValue": 2.0,
            "CustomizedMetricSpecification": {
                "MetricName": "ApproximateBacklogSizePerInstance",
                "Namespace": "AWS/SageMaker",
                "Dimensions": [{"Name": "EndpointName", "Value": endpoint_name}],
                "Statistic": "Average",
            },
            "ScaleInCooldown": 600,
            "ScaleOutCooldown": 120,
        },
    )
    step = aas.put_scaling_policy(
        PolicyName=f"{endpoint_name}-scale-from-zero",
        ServiceNamespace="sagemaker",
        ResourceId=resource_id,
        ScalableDimension=dim,
        PolicyType="StepScaling",
        StepScalingPolicyConfiguration={
            "AdjustmentType": "ChangeInCapacity",
            "MetricAggregationType": "Average",
            "Cooldown": 120,
            "StepAdjustments": [{"MetricIntervalLowerBound": 0, "ScalingAdjustment": 1}],
        },
    )
    cw.put_metric_alarm(
        AlarmName=f"{endpoint_name}-has-backlog-without-capacity",
        MetricName="HasBacklogWithoutCapacity",
        Namespace="AWS/SageMaker",
        Statistic="Average",
        EvaluationPeriods=1,
        DatapointsToAlarm=1,
        Threshold=1,
        ComparisonOperator="GreaterThanOrEqualToThreshold",
        TreatMissingData="missing",
        Period=60,
        Dimensions=[{"Name": "EndpointName", "Value": endpoint_name}],
        AlarmActions=[step["PolicyARN"]],
    )
    log("autoscale-to-zero configured (min 0, scale out on backlog)", tag)


def create_async_endpoint(
    session,
    *,
    name,
    role,
    image_uri,
    env,
    instance_type,
    instance_count,
    bucket,
    prefix,
    notification,
    model_data=None,
    model_data_source=None,
    startup_timeout=1800,
    download_timeout=1800,
    volume_size_gb=None,
    wait=True,
    autoscale=False,
    max_capacity=1,
    tag="deploy",
    model="music",
    keep_warm=None,
    fallback_instance_types=(),
    provision_timeout=1800,
):
    """Create Model + EndpointConfig + Endpoint (tagged with the Studio module). Returns (status, autoscaled)."""
    sm = session.client("sagemaker")
    tags = module_tags(model)
    container = {"Image": image_uri, "Environment": env}
    if model_data:
        container["ModelDataUrl"] = model_data
    if model_data_source:  # e.g. uncompressed S3 prefix mounted at /opt/ml/model
        container["ModelDataSource"] = model_data_source
    created = []  # resources created by this run (rolled back in reverse order on failure)

    def rollback(reason):
        if "1" in (os.environ.get("KILOFRAME_KEEP_FAILED"), os.environ.get("MUSE_KEEP_FAILED")):
            log(f"keeping failed resources for debugging (KILOFRAME_KEEP_FAILED=1): {created}", tag)
            return
        for kind in reversed(created):
            try:
                if kind == "endpoint":
                    sm.delete_endpoint(EndpointName=name)
                elif kind == "config":
                    sm.delete_endpoint_config(EndpointConfigName=name)
                elif kind == "model":
                    sm.delete_model(ModelName=name)
                log(f"rolled back {kind} {name} ({reason})", tag)
            except Exception as e:  # noqa: BLE001 - best effort, never mask the original error
                log(f"rollback of {kind} {name} failed: {e}", tag)
        retain_failed_logs(session, name, tag=tag)

    try:
        sm.create_model(ModelName=name, ExecutionRoleArn=role, PrimaryContainer=container, Tags=tags)
        created.append("model")
        log(f"created model {name}", tag)
        return _create_config_and_endpoint(
            session,
            sm,
            name=name,
            tags=tags,
            instance_type=instance_type,
            instance_count=instance_count,
            fallbacks=list(fallback_instance_types or ()),
            provision_timeout=provision_timeout,
            startup_timeout=startup_timeout,
            download_timeout=download_timeout,
            volume_size_gb=volume_size_gb,
            has_model_data=bool(model_data or model_data_source),
            bucket=bucket,
            prefix=prefix,
            notification=notification,
            wait=wait,
            autoscale=autoscale,
            max_capacity=max_capacity,
            tag=tag,
            created=created,
            keep_warm=keep_warm,
        )
    except TimeoutError:
        raise  # still creating: keep it; adopt it in Studio or delete it manually
    except _ReadyButNotAutoscaled:
        raise  # endpoint is usable, only autoscaling setup failed: keep it; adopting retries it
    except Exception as e:  # noqa: BLE001
        if not _is_network_error(e):
            rollback(type(e).__name__)
        raise


FAILED_LOG_RETENTION_DAYS = 3


def retain_failed_logs(session, name, *, days=FAILED_LOG_RETENTION_DAYS, tag="deploy"):
    """Keep a failed endpoint's CloudWatch logs for troubleshooting: set a retention period (default 3 days) instead of deleting them."""
    group = f"/aws/sagemaker/Endpoints/{name}"
    try:
        logs = session.client("logs")
        if not logs.describe_log_groups(logGroupNamePrefix=group).get("logGroups"):
            return False
        logs.put_retention_policy(logGroupName=group, retentionInDays=days)
        log(f"kept CloudWatch logs {group} for {days} days", tag)
        return True
    except Exception as e:  # noqa: BLE001 - best effort
        log(f"could not set retention on {group}: {e}", tag)
        return False


class _ReadyButNotAutoscaled(RuntimeError):
    pass


def _create_config_and_endpoint(
    session,
    sm,
    *,
    name,
    tags,
    instance_type,
    instance_count,
    startup_timeout,
    download_timeout,
    volume_size_gb,
    has_model_data,
    bucket,
    prefix,
    notification,
    wait,
    autoscale,
    max_capacity,
    tag,
    created,
    keep_warm=None,
    fallbacks=(),
    provision_timeout=1800,
):
    variant = {
        "VariantName": "AllTraffic",
        "ModelName": name,
        **instance_variant(instance_type, fallbacks, provision_timeout),
        "InitialInstanceCount": instance_count,
        "ContainerStartupHealthCheckTimeoutInSeconds": startup_timeout,
    }
    if fallbacks:
        log(
            f"instance pools: {' > '.join([instance_type, *fallbacks])} (fallback on insufficient capacity, "
            f"{variant['VariantInstanceProvisionTimeoutInSeconds']} s)",
            tag,
        )
    if has_model_data:
        variant["ModelDataDownloadTimeoutInSeconds"] = download_timeout
    if volume_size_gb and fallbacks and any(t.startswith(NVME_ONLY_PREFIXES) for t in [instance_type, *fallbacks]):
        log(
            "instance pools include NVMe-only types: not setting VolumeSizeInGB (EBS-backed types get the default volume)",
            tag,
        )
        volume_size_gb = None
    if volume_size_gb:
        variant["VolumeSizeInGB"] = volume_size_gb  # only valid for instance types with EBS (not NVMe-only)
    config = dict(
        EndpointConfigName=name,
        ProductionVariants=[variant],
        AsyncInferenceConfig={
            "OutputConfig": async_output_config(bucket, prefix, notification),
            "ClientConfig": {"MaxConcurrentInvocationsPerInstance": 1},
        },
        Tags=tags,
    )
    try:
        sm.create_endpoint_config(**config)
    except Exception as e:  # noqa: BLE001
        # Instance types with local NVMe only (g5/g6e/g7/g7e/p4/p5, ...) reject an EBS volume size: drop it and retry once
        if "VolumeSizeInGB" in variant and "VolumeSize parameter is not allowed" in str(e):
            log(
                f"{variant.get('InstanceType') or 'an instance pool type'} does not accept VolumeSizeInGB (instance-store only); retrying without it",
                tag,
            )
            variant.pop("VolumeSizeInGB")
            sm.create_endpoint_config(**config)
        else:
            raise
    created.append("config")
    log(f"created endpoint config {name}", tag)
    sm.create_endpoint(EndpointName=name, EndpointConfigName=name, Tags=tags)
    created.append("endpoint")
    log(f"creating endpoint {name} (10-30+ minutes for large models)", tag)
    status = "Creating"
    autoscaled = False
    if wait:
        status = wait_in_service(sm, name, tag=tag)
        if autoscale:
            try:
                setup_autoscale_to_zero(session, name, max_capacity, tag)
                apply_keep_warm(session, name, keep_warm, max_capacity, tag)
            except Exception as e:  # noqa: BLE001
                raise _ReadyButNotAutoscaled(
                    f"endpoint {name} is InService but autoscale-to-zero setup failed: {e}"
                ) from e
            autoscaled = True
    elif autoscale:
        log("--autoscale-to-zero skipped because of --no-wait; re-run setup once InService", tag)
    return status, autoscaled


def _is_network_error(e):
    """botocore connection/timeout errors (network loss, DNS failure, connection reset after sleep, ...)."""
    names = {
        "EndpointConnectionError",
        "ConnectTimeoutError",
        "ReadTimeoutError",
        "ConnectionClosedError",
        "ConnectionError",
        "ProxyConnectionError",
        "SSLError",
        "HTTPClientError",
    }
    return type(e).__name__ in names or any(type(c).__name__ in names for c in (e.__cause__, e.__context__) if c)


def call_retrying_offline(fn, *, what, sleep, log, max_offline_min=30):
    """Run a read-only AWS call; while this machine is offline keep retrying (the cloud job keeps running) for up to
    max_offline_min minutes, then give up. Non-network errors are raised immediately."""
    offline_since = None
    while True:
        try:
            out = fn()
            if offline_since is not None:
                log(f"network is back; resumed polling {what}")
            return out
        except Exception as e:  # noqa: BLE001
            if not _is_network_error(e):
                raise
            now = time.monotonic()
            if offline_since is None:
                offline_since = now
                log(f"network unavailable ({type(e).__name__}); {what} continues in the cloud, will resume polling")
            elif now - offline_since > max_offline_min * 60:
                raise
            sleep(20)


def wait_in_service(sm, name, *, tag="deploy", delay=30, timeout_min=120):
    """Poll DescribeEndpoint, logging progress for the GUI; raise on Failed / timeout."""
    started = time.monotonic()
    last = None
    offline_since = None
    while True:
        try:
            d = sm.describe_endpoint(EndpointName=name)
        except Exception as e:  # noqa: BLE001
            # Local network loss / sleep does not stop the endpoint being created in the cloud: log and wait for the network instead of failing
            if not _is_network_error(e):
                raise
            if offline_since is None:
                offline_since = time.monotonic()
                log(
                    f"network unavailable ({type(e).__name__}); endpoint creation continues in the cloud, will resume polling",
                    tag,
                )
            if (time.monotonic() - started) / 60 > timeout_min:
                raise TimeoutError(f"lost contact with AWS for too long while waiting for {name}") from e
            cli.SLEEP(min(delay, 15))
            continue
        if offline_since is not None:
            log(f"network back after {(time.monotonic() - offline_since) / 60:.1f} min, resuming", tag)
            offline_since = None
        status = d["EndpointStatus"]
        minutes = (time.monotonic() - started) / 60
        if status != last or int(minutes) % 5 == 0:
            log(f"endpoint {name}: {status} ({minutes:.0f} min)", tag)
        last = status
        if status == "InService":
            return status
        if status in ("Failed", "OutOfService", "Deleting"):
            raise RuntimeError(
                f"endpoint {name} is {status}: {d.get('FailureReason', 'see CloudWatch logs /aws/sagemaker/Endpoints/' + name)}"
            )
        if minutes > timeout_min:
            raise TimeoutError(f"endpoint {name} not InService after {timeout_min} min (still {status})")
        cli.SLEEP(delay)


def print_summary(summary):
    """Human-readable summary on STDERR (STDOUT is reserved for the MUSE_RESULT line)."""
    print(json.dumps(summary, indent=2, ensure_ascii=False), file=sys.stderr)


def result(model, *, endpoint_name, bucket, region, s3_prefix, instance_type, autoscale_to_zero, **extra):
    """MUSE_RESULT payload shared by the deploy scripts."""
    return {
        "model": model,
        "module": MODULE_OF[model],
        "endpoint_name": endpoint_name,
        "bucket": bucket,
        "region": region,
        "s3_prefix": s3_prefix,
        "instance_type": instance_type,
        "autoscale_to_zero": autoscale_to_zero,
        **extra,
    }


def timestamp():
    return time.strftime("%Y%m%d-%H%M%S")
