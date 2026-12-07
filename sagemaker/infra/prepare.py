#!/usr/bin/env python3
"""One-click base resources for the Kiloframe endpoints (idempotent; safe to re-run).

Creates or reuses:
  * S3 bucket (default sagemaker-<region>-<account>): private (all 4 Block Public Access settings),
    default encryption SSE-S3 when the bucket has none, and an S3 Intelligent-Tiering lifecycle rule for the
    Studio prefixes (image/ video/ music/, plus the pre-rename prefixes still read) merged with any existing rules.
  * IAM execution role KiloframeSageMakerRole (trust: sagemaker.amazonaws.com) with a least-privilege
    inline policy: S3 objects under the studio prefixes of that bucket only, ECR pull, CloudWatch Logs for
    /aws/sagemaker/*, PutMetricData, sns:Publish to the two studio topics.
  * Notifications: SNS <prefix>-success / <prefix>-error -> SQS <prefix>-notifications (setup_notifications.py).

  python infra/prepare.py --region us-west-2 [--profile p] [--bucket b] [--role-name r] [--name-prefix kiloframe]
  python infra/prepare.py --region us-west-2 --dry-run      # read-only: report what exists / would be created

Last STDOUT line: MUSE_RESULT {"region","account","bucket","role_arn","success_topic_arn","error_topic_arn",
"queue_url","created":[...],"reused":[...]}   (or MUSE_ERROR {"error","hint"} with exit code 1)
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "common"))
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))
import cli_contract as cli  # noqa: E402
import deploy_common as dc  # noqa: E402
import setup_notifications as sn  # noqa: E402

DEFAULT_ROLE = dc.STUDIO_ROLE
POLICY_NAME = f"{dc.ROLE_PREFIX}SageMakerAccess"
POLICY_VERSION = 4  # role policy version: bump when permissions change; Studio uses it to update the policy before deploying (3: prefixes image/ video/ music/ + legacy; 4: ECR pull scoped to studio repos, trust aws:SourceAccount, TLS-only bucket)
# new prefixes first, then the pre-rename ones (existing staged weights / outputs stay readable)
PREFIXES = dc.ALL_PREFIXES
# AWS Deep Learning Container registries (DLC-based endpoints pull the PyTorch inference DLC).
DLC_DEFAULT_ACCOUNT = dc.DLC_DEFAULT_ACCOUNT
dlc_account = dc.dlc_account


def trust_policy(account=None):
    """SageMaker may assume the role only on behalf of this account (confused-deputy protection)."""
    return dc.service_trust("sagemaker.amazonaws.com", account)


def execution_policy(*, bucket, region, account, topic_arns, part="aws"):
    """Least-privilege inline policy for the SageMaker execution role."""
    s3_objects = [f"arn:{part}:s3:::{bucket}/{p}/*" for p in PREFIXES]
    # Studio runtime images (kiloframe-*, and muse-* built before the rename) plus the AWS Deep Learning Containers account
    ecr_repos = sorted(
        {
            f"arn:{part}:ecr:{region}:{account}:repository/{dc.PREFIX}-*",
            *(f"arn:{part}:ecr:{region}:{account}:repository/{p}-*" for p in dc.LEGACY_PREFIXES),
            f"arn:{part}:ecr:{region}:{dlc_account(region)}:repository/*",
        }
    )
    return {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Sid": "StudioObjects",
                "Effect": "Allow",
                "Action": ["s3:GetObject", "s3:PutObject", "s3:AbortMultipartUpload", "s3:ListMultipartUploadParts"],
                "Resource": s3_objects,
            },
            # SageMaker validates the execution role with an unprefixed ListBucket on CreateEndpoint, so no s3:prefix condition here;
            # it is still limited to this one bucket, and object read/write stays limited to the Studio prefixes.
            {
                "Sid": "StudioList",
                "Effect": "Allow",
                "Action": "s3:ListBucket",
                "Resource": f"arn:{part}:s3:::{bucket}",
            },
            {
                "Sid": "BucketLocation",
                "Effect": "Allow",
                "Action": "s3:GetBucketLocation",
                "Resource": f"arn:{part}:s3:::{bucket}",
            },
            {"Sid": "EcrAuth", "Effect": "Allow", "Action": "ecr:GetAuthorizationToken", "Resource": "*"},
            {
                "Sid": "EcrPull",
                "Effect": "Allow",
                "Action": ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:BatchCheckLayerAvailability"],
                "Resource": ecr_repos,
            },
            {
                "Sid": "Logs",
                "Effect": "Allow",
                "Action": [
                    "logs:CreateLogGroup",
                    "logs:CreateLogStream",
                    "logs:PutLogEvents",
                    "logs:DescribeLogStreams",
                ],
                # the trailing * also covers the groups' log streams (IAM Access Analyzer flags a separate :log-stream:* ARN as redundant)
                "Resource": [f"arn:{part}:logs:{region}:{account}:log-group:/aws/sagemaker/*"],
            },
            {"Sid": "Metrics", "Effect": "Allow", "Action": "cloudwatch:PutMetricData", "Resource": "*"},
            {"Sid": "Notify", "Effect": "Allow", "Action": "sns:Publish", "Resource": list(topic_arns)},
        ],
    }


def bucket_state(s3, bucket):
    """'exists' | 'missing' (raises on 403: bucket owned by someone else / no access)."""
    try:
        s3.head_bucket(Bucket=bucket)
        return "exists"
    except Exception as e:
        code = cli.error_code(e)
        if code in ("404", "NoSuchBucket", "NotFound"):
            return "missing"
        if code in ("403", "Forbidden", "AccessDenied"):
            raise RuntimeError(
                f"bucket {bucket} exists but is not accessible with these credentials "
                f"(owned by another account?) — pass --bucket with a bucket you own"
            ) from e
        raise


def ensure_bucket(s3, bucket, region, created, reused):
    if bucket_state(s3, bucket) == "missing":
        kwargs = {"Bucket": bucket}
        if region != "us-east-1":
            kwargs["CreateBucketConfiguration"] = {"LocationConstraint": region}
        s3.create_bucket(**kwargs)
        created.append(f"s3-bucket:{bucket}")
        cli.log(f"created bucket {bucket}")
    else:
        reused.append(f"s3-bucket:{bucket}")
        cli.log(f"reused bucket {bucket}")
    # Always private; tightening an existing bucket is safe and idempotent.
    s3.put_public_access_block(
        Bucket=bucket,
        PublicAccessBlockConfiguration={
            "BlockPublicAcls": True,
            "IgnorePublicAcls": True,
            "BlockPublicPolicy": True,
            "RestrictPublicBuckets": True,
        },
    )
    try:
        s3.get_bucket_encryption(Bucket=bucket)  # keep an existing (possibly KMS) configuration untouched
    except Exception as e:
        if cli.error_code(e) != "ServerSideEncryptionConfigurationNotFoundError":
            raise
        s3.put_bucket_encryption(
            Bucket=bucket,
            ServerSideEncryptionConfiguration={
                "Rules": [{"ApplyServerSideEncryptionByDefault": {"SSEAlgorithm": "AES256"}}]
            },
        )
        cli.log("enabled default encryption SSE-S3")
    ensure_tls_only(s3, bucket, cli.partition(region))
    ensure_intelligent_tiering(s3, bucket)


TLS_SID = f"{dc.ROLE_PREFIX}DenyInsecureTransport"


def tls_only_statement(bucket, part="aws"):
    return {
        "Sid": TLS_SID,
        "Effect": "Deny",
        "Principal": "*",
        "Action": "s3:*",
        "Resource": [f"arn:{part}:s3:::{bucket}", f"arn:{part}:s3:::{bucket}/*"],
        "Condition": {"Bool": {"aws:SecureTransport": "false"}},
    }


def ensure_tls_only(s3, bucket, part="aws"):
    """Append a deny-non-TLS statement to the bucket policy (other statements are kept as they are)."""
    try:
        policy = json.loads(s3.get_bucket_policy(Bucket=bucket)["Policy"])
    except Exception as e:  # noqa: BLE001
        if cli.error_code(e) != "NoSuchBucketPolicy":
            cli.log(f"could not read the bucket policy of {bucket} ({cli.error_code(e)}); TLS-only statement not added")
            return False
        policy = {"Version": "2012-10-17", "Statement": []}
    statements = policy.get("Statement") or []
    if isinstance(statements, dict):
        statements = [statements]
    if any(st.get("Sid") == TLS_SID for st in statements):
        return False
    policy["Statement"] = [*statements, tls_only_statement(bucket, part)]
    try:
        s3.put_bucket_policy(Bucket=bucket, Policy=json.dumps(policy))
    except Exception as e:  # noqa: BLE001
        if cli.error_code(e) not in ("AccessDenied", "AccessDeniedException"):
            raise
        cli.log(f"bucket {bucket}: no permission to add the TLS-only policy statement (s3:PutBucketPolicy)")
        return False
    cli.log(f"bucket {bucket}: added a policy statement that denies requests without TLS")
    return True


TIERING_RULE_PREFIX = f"{dc.TAG}-intelligent-tiering"


def tiering_rules():
    """Move objects under the Studio prefixes to S3 Intelligent-Tiering right away: rarely used weights / old outputs drop to
    the infrequent tier and return on access, with no retrieval fee. Applies only to the Studio prefixes (PREFIXES), not other bucket data."""
    return [
        {
            "ID": f"{TIERING_RULE_PREFIX}-{p}",
            "Status": "Enabled",
            "Filter": {"Prefix": f"{p}/"},
            "Transitions": [{"Days": 0, "StorageClass": "INTELLIGENT_TIERING"}],
        }
        for p in PREFIXES
    ]


def ensure_intelligent_tiering(s3, bucket):
    """Merge into the existing lifecycle configuration (keeping the bucket's other rules); write only on change. Returns True if updated."""
    try:
        existing = s3.get_bucket_lifecycle_configuration(Bucket=bucket).get("Rules", [])
    except Exception as e:
        if cli.error_code(e) != "NoSuchLifecycleConfiguration":
            raise
        existing = []
    others = [r for r in existing if not str(r.get("ID", "")).startswith(TIERING_RULE_PREFIX)]
    ours = [r for r in existing if str(r.get("ID", "")).startswith(TIERING_RULE_PREFIX)]
    wanted = tiering_rules()

    def norm(rules):
        return sorted(
            ({k: r.get(k) for k in ("ID", "Status", "Filter", "Transitions")} for r in rules),
            key=lambda r: r["ID"],
        )

    if norm(ours) == norm(wanted):
        cli.log("S3 Intelligent-Tiering lifecycle rules already in place")
        return False
    s3.put_bucket_lifecycle_configuration(Bucket=bucket, LifecycleConfiguration={"Rules": others + wanted})
    cli.log(
        f"enabled S3 Intelligent-Tiering for {', '.join(p + '/' for p in PREFIXES)} (kept {len(others)} existing rule(s))"
    )
    return True


def get_role(iam, name):
    try:
        return iam.get_role(RoleName=name)["Role"]
    except Exception as e:
        if cli.error_code(e) == "NoSuchEntity":
            return None
        raise


def _current_inline_policy(iam, name):
    try:
        doc = iam.get_role_policy(RoleName=name, PolicyName=POLICY_NAME)["PolicyDocument"]
        return json.loads(doc) if isinstance(doc, str) else doc
    except Exception:  # NoSuchEntity etc.: treat as no policy
        return None


def ensure_role(iam, name, policy, created, reused, propagation_seconds=30, account=None):
    role = get_role(iam, name)
    fresh = role is None
    trust = trust_policy(account)
    if fresh:
        role = iam.create_role(
            **dc.role_boundary_kwargs(),
            RoleName=name,
            AssumeRolePolicyDocument=json.dumps(trust),
            Description="Kiloframe SageMaker async endpoints (least privilege)",
            Tags=[{"Key": dc.TAG, "Value": "execution-role"}],
        )["Role"]
        created.append(f"iam-role:{name}")
        cli.log(f"created IAM role {name}")
    else:
        reused.append(f"iam-role:{name}")
        dc.ensure_trust(iam, {"RoleName": name, **role}, trust)
    # write only when the policy changed; then wait for IAM propagation, otherwise the following CreateEndpoint validates against the old policy and fails
    changed = fresh or _current_inline_policy(iam, name) != policy
    if changed:
        iam.put_role_policy(RoleName=name, PolicyName=POLICY_NAME, PolicyDocument=json.dumps(policy))
        cli.log(
            f"IAM role {name} policy {'created' if fresh else 'updated'}; waiting {propagation_seconds}s for IAM propagation"
        )
        cli.SLEEP(propagation_seconds)
    else:
        cli.log(f"reused IAM role {name} (policy unchanged)")
    return role["Arn"]


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--region", default=None)
    p.add_argument("--profile", default=None)
    p.add_argument("--bucket", default=None, help="default: sagemaker-<region>-<account>")
    p.add_argument("--role-name", default=DEFAULT_ROLE)
    p.add_argument("--name-prefix", default=dc.PREFIX, help="SNS/SQS name prefix (setup_notifications.py)")
    p.add_argument("--email", default=None, help="optional e-mail subscription for both topics")
    p.add_argument("--dry-run", action="store_true", help="read-only: report what exists / would be created")
    args = p.parse_args(argv)

    session = cli.session(args.profile, args.region)
    region = session.region_name
    part = cli.partition(region)
    account = session.client("sts").get_caller_identity()["Account"]
    bucket = args.bucket or f"sagemaker-{region}-{account}"
    cli.log(f"account={account} region={region} bucket={bucket} role={args.role_name}")
    s3, iam = session.client("s3"), session.client("iam")

    if args.dry_run:
        notif = sn.inspect(session, args.name_prefix, account)
        role = get_role(iam, args.role_name)
        state = {
            f"s3-bucket:{bucket}": bucket_state(s3, bucket) == "exists",
            f"iam-role:{args.role_name}": role is not None,
            **{
                k: (k in notif)
                for k in (
                    f"sns-topic:{args.name_prefix}-success",
                    f"sns-topic:{args.name_prefix}-error",
                    f"sqs-queue:{args.name_prefix}-notifications",
                )
            },
        }
        for k, exists in state.items():
            cli.log(f"[dry-run] {'reuse' if exists else 'create'} {k}")
        return {
            "dry_run": True,
            "region": region,
            "account": account,
            "bucket": bucket,
            "role_arn": role["Arn"] if role else None,
            "success_topic_arn": notif.get(f"sns-topic:{args.name_prefix}-success"),
            "error_topic_arn": notif.get(f"sns-topic:{args.name_prefix}-error"),
            "queue_url": notif.get(f"sqs-queue:{args.name_prefix}-notifications"),
            "created": [k for k, v in state.items() if not v],
            "reused": [k for k, v in state.items() if v],
        }

    created, reused = [], []
    ensure_bucket(s3, bucket, region, created, reused)
    notif = sn.setup(session, args.name_prefix, args.email, account=account)
    created += notif["created"]
    reused += notif["reused"]
    policy = execution_policy(
        bucket=bucket,
        region=region,
        account=account,
        part=part,
        topic_arns=[notif["success_topic_arn"], notif["error_topic_arn"]],
    )
    role_arn = ensure_role(iam, args.role_name, policy, created, reused, account=account)
    return {
        "region": region,
        "account": account,
        "bucket": bucket,
        "role_arn": role_arn,
        "policy_version": POLICY_VERSION,
        "success_topic_arn": notif["success_topic_arn"],
        "error_topic_arn": notif["error_topic_arn"],
        "queue_url": notif["queue_url"],
        "created": created,
        "reused": reused,
    }


if __name__ == "__main__":
    sys.exit(cli.run(main))
