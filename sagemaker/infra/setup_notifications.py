#!/usr/bin/env python3
"""Create the shared async-inference notification plumbing used by all three endpoints (idempotent).

  SNS <prefix>-success ─┐
                        ├─(RawMessageDelivery)─▶ SQS <prefix>-notifications ◀── Studio long-polls (outbound only)
  SNS <prefix>-error   ─┘
  (+ optional e-mail subscription on both topics)

The queue policy only lets these two topic ARNs send (aws:SourceArn condition); no public principal grant
is unconditioned. SQS uses SSE (SqsManagedSseEnabled). Re-running is safe: create_topic / create_queue are
idempotent for identical attributes, and existing subscriptions are reused.

  python infra/setup_notifications.py --region us-west-2 [--name-prefix kiloframe] [--email you@example.com]
Last STDOUT line: MUSE_RESULT {success_topic_arn, error_topic_arn, queue_url, queue_arn, region, name_prefix, created, reused}
Pass the topic ARNs to the deploy scripts (--success-topic-arn/--error-topic-arn) and the queue URL to the
Studio settings. Teardown: python cleanup.py --notifications-prefix kiloframe --yes
"""

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "common"))
import cli_contract as cli  # noqa: E402


def queue_policy(queue_arn, topic_arns):
    return json.dumps(
        {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Sid": "AllowStudioTopics",
                    "Effect": "Allow",
                    "Principal": {"Service": "sns.amazonaws.com"},
                    "Action": "sqs:SendMessage",
                    "Resource": queue_arn,
                    "Condition": {"ArnEquals": {"aws:SourceArn": list(topic_arns)}},
                }
            ],
        }
    )


def ensure_subscription(sns, topic_arn, protocol, endpoint, attributes=None):
    token = None
    while True:
        page = sns.list_subscriptions_by_topic(TopicArn=topic_arn, **({"NextToken": token} if token else {}))
        for sub in page.get("Subscriptions", []):
            if sub["Protocol"] == protocol and sub["Endpoint"] == endpoint:
                arn = sub["SubscriptionArn"]
                if attributes and arn.startswith("arn:"):
                    for k, v in attributes.items():
                        sns.set_subscription_attributes(SubscriptionArn=arn, AttributeName=k, AttributeValue=v)
                return arn
        token = page.get("NextToken")
        if not token:
            break
    resp = sns.subscribe(
        TopicArn=topic_arn,
        Protocol=protocol,
        Endpoint=endpoint,
        Attributes=attributes or {},
        ReturnSubscriptionArn=True,
    )
    return resp["SubscriptionArn"]


def topic_arn(session, account, prefix, kind):
    return f"arn:{cli.partition(session.region_name)}:sns:{session.region_name}:{account}:{prefix}-{kind}"


def inspect(session, prefix, account):
    """Read-only: which of the notification resources already exist."""
    sns = session.client("sns")
    sqs = session.client("sqs")
    found = {}
    for kind in ("success", "error"):
        arn = topic_arn(session, account, prefix, kind)
        try:
            sns.get_topic_attributes(TopicArn=arn)
            found[f"sns-topic:{prefix}-{kind}"] = arn
        except Exception as e:
            if cli.error_code(e) not in ("NotFound", "NotFoundException"):
                raise
    try:
        found[f"sqs-queue:{prefix}-notifications"] = sqs.get_queue_url(QueueName=f"{prefix}-notifications")["QueueUrl"]
    except Exception as e:
        if "NonExistentQueue" not in cli.error_code(e) and "QueueDoesNotExist" not in cli.error_code(e):
            raise
    return found


def setup(session, prefix, email=None, account=None):
    sns = session.client("sns")
    sqs = session.client("sqs")
    account = account or session.client("sts").get_caller_identity()["Account"]
    existing = inspect(session, prefix, account)
    wanted = [f"sns-topic:{prefix}-success", f"sns-topic:{prefix}-error", f"sqs-queue:{prefix}-notifications"]
    success = sns.create_topic(Name=f"{prefix}-success")["TopicArn"]
    error = sns.create_topic(Name=f"{prefix}-error")["TopicArn"]
    queue_url = sqs.create_queue(
        QueueName=f"{prefix}-notifications",
        Attributes={
            "MessageRetentionPeriod": str(4 * 24 * 3600),
            "ReceiveMessageWaitTimeSeconds": "20",
            "VisibilityTimeout": "60",
            "SqsManagedSseEnabled": "true",
        },
    )["QueueUrl"]
    queue_arn = sqs.get_queue_attributes(QueueUrl=queue_url, AttributeNames=["QueueArn"])["Attributes"]["QueueArn"]
    sqs.set_queue_attributes(QueueUrl=queue_url, Attributes={"Policy": queue_policy(queue_arn, [success, error])})
    subs = {}
    for name, topic in (("success", success), ("error", error)):
        subs[name] = ensure_subscription(sns, topic, "sqs", queue_arn, {"RawMessageDelivery": "true"})
        if email:
            ensure_subscription(sns, topic, "email", email)
    for w in wanted:
        cli.log(("reused " if w in existing else "created ") + w)
    return {
        "success_topic_arn": success,
        "error_topic_arn": error,
        "queue_url": queue_url,
        "queue_arn": queue_arn,
        "region": session.region_name,
        "name_prefix": prefix,
        "email": email,
        "email_note": "confirm the subscription e-mails AWS sends" if email else None,
        "created": [w for w in wanted if w not in existing],
        "reused": [w for w in wanted if w in existing],
    }


def teardown(session, prefix, yes=False):
    """Delete <prefix>-success/-error topics and <prefix>-notifications queue. Returns (plan, deleted)."""
    account = session.client("sts").get_caller_identity()["Account"]
    found = inspect(session, prefix, account)
    plan = [f"{k} ({v})" for k, v in found.items()]
    for line in plan:
        cli.log(("delete " if yes else "[plan] ") + line)
    if not yes:
        return plan, []
    deleted = []
    for key, value in found.items():
        if key.startswith("sns-topic:"):
            session.client("sns").delete_topic(TopicArn=value)
        else:
            session.client("sqs").delete_queue(QueueUrl=value)
        deleted.append(key)
        cli.log(f"deleted {key}")
    return plan, deleted


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--region", default=None)
    p.add_argument("--profile", default=None)
    p.add_argument("--name-prefix", default="kiloframe")
    p.add_argument("--email", default=None, help="optional e-mail subscription for both topics")
    p.add_argument("--dry-run", action="store_true", help="only report what exists / would be created")
    args = p.parse_args(argv)
    session = cli.session(args.profile, args.region)
    if args.dry_run:
        account = session.client("sts").get_caller_identity()["Account"]
        found = inspect(session, args.name_prefix, account)
        return {"dry_run": True, "region": session.region_name, "name_prefix": args.name_prefix, "existing": found}
    return setup(session, args.name_prefix, args.email)


if __name__ == "__main__":
    sys.exit(cli.run(main))
