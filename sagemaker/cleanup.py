#!/usr/bin/env python3
"""Delete ONE async endpoint (any module, current or pre-rename name) and only the resources that belong to it:
endpoint, its endpoint config, its model(s), its autoscaling target/policies/alarm, keep-warm scheduled actions
(current and pre-rename name prefix) and per-endpoint SNS topics if any. Optionally tear down the shared
notification topics + SQS queue.

Plan only by default (MUSE_RESULT {"plan": [...]}); pass --yes to delete (MUSE_RESULT {"deleted": [...]}).
S3 data (model.tar.gz, inputs, outputs) and the IAM role / bucket from infra/prepare.py are never deleted.

  python cleanup.py --region us-west-2 --endpoint-name kiloframe-image-20261102-120000          # plan
  python cleanup.py --region us-west-2 --endpoint-name kiloframe-image-20261102-120000 --yes    # delete
  python cleanup.py --region us-west-2 --notifications-prefix kiloframe --yes             # shared SNS + SQS
"""

import argparse
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "common"))
sys.path.insert(0, str(HERE / "infra"))
import cli_contract as cli  # noqa: E402
import deploy_common as dc  # noqa: E402

DIM = "sagemaker:variant:DesiredInstanceCount"


def endpoint_resources(session, endpoint_name, keep_sns=False):
    sm = session.client("sagemaker")
    endpoint = sm.describe_endpoint(EndpointName=endpoint_name)
    config_name = endpoint["EndpointConfigName"]
    config = sm.describe_endpoint_config(EndpointConfigName=config_name)
    models = [v["ModelName"] for v in config["ProductionVariants"]]
    notification = config.get("AsyncInferenceConfig", {}).get("OutputConfig", {}).get("NotificationConfig") or {}
    # Only per-endpoint topics (named after the endpoint) are removed; shared studio topics serve all endpoints.
    topics = (
        []
        if keep_sns
        else [
            v
            for k, v in notification.items()
            if k in ("SuccessTopic", "ErrorTopic") and v and v.rsplit(":", 1)[-1].startswith(endpoint_name)
        ]
    )
    return {
        "status": endpoint["EndpointStatus"],
        "config": config_name,
        "models": models,
        "topics": topics,
        "resource_id": f"endpoint/{endpoint_name}/variant/AllTraffic",
    }


def cleanup_endpoint(session, name, yes, keep_sns=False):
    r = endpoint_resources(session, name, keep_sns)
    plan = [
        f"endpoint:{name} ({r['status']})",
        f"endpoint-config:{r['config']}",
        *[f"model:{m}" for m in r["models"]],
        f"autoscaling:{r['resource_id']} (policies {name}-backlog-target, {name}-scale-from-zero, if registered)",
        f"alarm:{name}-has-backlog-without-capacity (if present)",
        f"scheduled-actions:<prefix>-{name}-warm-start/-warm-stop (if present)",
        *[f"sns-topic:{t}" for t in r["topics"]],
    ]
    for line in plan:
        cli.log(("delete " if yes else "[plan] ") + line)
    if not yes:
        return plan, []
    deleted = []
    aas = session.client("application-autoscaling")
    for policy in (f"{name}-backlog-target", f"{name}-scale-from-zero"):
        try:
            aas.delete_scaling_policy(
                PolicyName=policy, ServiceNamespace="sagemaker", ResourceId=r["resource_id"], ScalableDimension=DIM
            )
            deleted.append(f"scaling-policy:{policy}")
        except Exception as e:
            if cli.error_code(e) not in ("ObjectNotFoundException", "ValidationException"):
                raise
    # keep-warm scheduled actions (deploy --keep-warm workhours)
    for action in [f"{p}-{name}-warm-{k}" for p in (dc.PREFIX, *dc.LEGACY_PREFIXES) for k in ("start", "stop")]:
        try:
            aas.delete_scheduled_action(
                ServiceNamespace="sagemaker",
                ScheduledActionName=action,
                ResourceId=r["resource_id"],
                ScalableDimension=DIM,
            )
            deleted.append(f"scheduled-action:{action}")
        except Exception as e:
            if cli.error_code(e) not in ("ObjectNotFoundException", "ValidationException"):
                raise
    try:
        aas.deregister_scalable_target(ServiceNamespace="sagemaker", ResourceId=r["resource_id"], ScalableDimension=DIM)
        deleted.append(f"autoscaling:{r['resource_id']}")
    except Exception as e:
        if cli.error_code(e) not in ("ObjectNotFoundException", "ValidationException"):
            raise
    alarm = f"{name}-has-backlog-without-capacity"
    cw = session.client("cloudwatch")
    if cw.describe_alarms(AlarmNames=[alarm]).get("MetricAlarms"):
        cw.delete_alarms(AlarmNames=[alarm])
        deleted.append(f"alarm:{alarm}")
    sm = session.client("sagemaker")
    sm.delete_endpoint(EndpointName=name)
    deleted.append(f"endpoint:{name}")
    sm.delete_endpoint_config(EndpointConfigName=r["config"])
    deleted.append(f"endpoint-config:{r['config']}")
    for m in r["models"]:
        sm.delete_model(ModelName=m)
        deleted.append(f"model:{m}")
    sns = session.client("sns")
    for t in r["topics"]:
        sns.delete_topic(TopicArn=t)
        deleted.append(f"sns-topic:{t}")
    for line in deleted:
        cli.log(f"deleted {line}")
    if r["status"] == "Failed":  # Failed endpoint: keep its logs for 3 days for troubleshooting
        dc.retain_failed_logs(session, name, tag="cleanup")
    return plan, deleted


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--region", default=None)
    p.add_argument("--profile", default=None)
    p.add_argument("--endpoint-name", default=None)
    p.add_argument(
        "--notifications-prefix",
        default=None,
        help="also tear down <prefix>-success/-error topics and <prefix>-notifications queue",
    )
    p.add_argument("--keep-sns", action="store_true")
    p.add_argument("--yes", action="store_true", help="actually delete (otherwise only print the plan)")
    p.add_argument("--dry-run", action="store_true", help="same as omitting --yes")
    args = p.parse_args(argv)
    if not args.endpoint_name and not args.notifications_prefix:
        raise cli.UsageError("pass --endpoint-name and/or --notifications-prefix")
    yes = args.yes and not args.dry_run
    session = cli.session(args.profile, args.region)
    plan, deleted = [], []
    if args.endpoint_name:
        pl, de = cleanup_endpoint(session, args.endpoint_name, yes, args.keep_sns)
        plan += pl
        deleted += de
    if args.notifications_prefix:
        import setup_notifications

        pl, de = setup_notifications.teardown(session, args.notifications_prefix, yes=yes)
        plan += pl
        deleted += de
    return {"deleted": deleted} if yes else {"plan": plan}


if __name__ == "__main__":
    sys.exit(cli.run(main))
