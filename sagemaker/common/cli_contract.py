"""CLI output contract shared by every one-click deploy script (consumed by the Studio GUI).

* progress / human-readable lines -> STDERR, prefixed with "[kiloframe] "
* exactly ONE final line on STDOUT:
    success:  MUSE_RESULT {json}                  (exit code 0)
    failure:  MUSE_ERROR {"error": "...", "hint": "..."}   (exit code 1)

Nothing else is ever written to STDOUT, so the Studio can parse the last line reliably.
boto3 is imported lazily (through SESSION_FACTORY) so the scripts stay importable in unit tests.
"""

from __future__ import annotations

import json
import sys
import time

PREFIX = "[kiloframe] "


def log(msg: str) -> None:
    print(f"{PREFIX}{msg}", file=sys.stderr, flush=True)


def emit_result(data: dict) -> None:
    print("MUSE_RESULT " + json.dumps(data, ensure_ascii=False, default=str), flush=True)


def emit_error(error: str, hint: str | None = None) -> None:
    print("MUSE_ERROR " + json.dumps({"error": error, "hint": hint}, ensure_ascii=False), flush=True)


def _default_session(profile=None, region=None):
    import boto3

    return boto3.Session(profile_name=profile or None, region_name=region or None)


# Tests replace this with a factory returning a fake session.
SESSION_FACTORY = _default_session
# Tests replace this to avoid real waiting (IAM propagation, polling).
SLEEP = time.sleep


def session(profile=None, region=None):
    s = SESSION_FACTORY(profile, region)
    if not getattr(s, "region_name", None):
        raise UsageError("region is not set: pass --region or configure a default region for the profile")
    return s


def partition(region: str) -> str:
    if region.startswith("cn-"):
        return "aws-cn"
    if region.startswith("us-gov-"):
        return "aws-us-gov"
    return "aws"


class UsageError(Exception):
    """Invalid arguments / configuration (reported as MUSE_ERROR)."""


def error_code(exc) -> str:
    resp = getattr(exc, "response", None) or {}
    return (resp.get("Error") or {}).get("Code", "") or type(exc).__name__


def hint_for(exc) -> str | None:
    code = error_code(exc)
    text = f"{code} {exc}"
    if "ExpiredToken" in text or "Token has expired" in text or "SSO" in text and "expired" in text.lower():
        return "Local AWS credentials have expired. SSO users: run aws sso login (or aws sso login --profile <name>) and retry."
    if (
        "NoCredentials" in text
        or "Unable to locate credentials" in text
        or "could not be found" in text
        and "profile" in text
    ):
        return "No AWS credentials found. Configure ~/.aws/credentials, set AWS_PROFILE, or use an IAM role on EC2/ECS."
    if "AccessDenied" in text or "UnauthorizedOperation" in text or "not authorized" in text:
        return "The current credentials lack required permissions. One-click deploy creates S3/IAM/SNS/SQS/SageMaker resources (video also needs ECR/CodeBuild); use a profile with those permissions."
    if code == "NoSuchEntity" and "role" in text.lower():
        return "SageMaker execution role not found. Run infra/prepare.py first ('Prepare base resources' in Studio)."
    if code == "ResourceLimitExceeded" or "account-level service limit" in text:
        return "Instance quota exceeded. Request an 'endpoint usage' quota increase for this instance type in Service Quotas, or choose another instance type."
    if code in ("ValidationException",) and "already existing" in text:
        return "A resource with the same name already exists. Use a different --endpoint-name or clean up the old resources first."
    return None


def run(main, argv=None) -> int:
    """Run main(argv) -> dict, enforcing the output contract. Returns the process exit code."""
    try:
        result = main(argv)
    except SystemExit as e:  # argparse errors / --help
        if e.code in (0, None):
            raise
        emit_error("invalid arguments (see stderr)", "Check the script arguments, or run with --help for usage.")
        return 1
    except UsageError as e:
        emit_error(str(e), None)
        return 1
    except Exception as e:  # noqa: BLE001 - every failure must end with MUSE_ERROR
        log(f"ERROR {type(e).__name__}: {e}")
        emit_error(
            f"{error_code(e)}: {e}" if error_code(e) != type(e).__name__ else str(e),
            getattr(e, "hint", None) or hint_for(e),
        )
        return 1
    emit_result(result)
    return 0
