"""One-click deploy scripts (prepare / build_image / deploy / cleanup) against fake boto3 clients.

No AWS, network or GPU: every client is an in-memory fake injected through cli_contract.SESSION_FACTORY.
"""

import contextlib
import io
import json
import os
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
for p in (ROOT / "common", ROOT / "infra", ROOT / "video", ROOT / "image", ROOT):
    sys.path.insert(0, str(p))

import build_image  # noqa: E402
import cli_contract as cli  # noqa: E402
import deploy_image  # noqa: E402
import prepare  # noqa: E402

import cleanup  # noqa: E402

ACCOUNT = "123456789012"
REGION = "us-west-2"


class ClientError(Exception):
    def __init__(self, code, msg=""):
        super().__init__(msg or code)
        self.response = {"Error": {"Code": code, "Message": msg or code}}


class World:
    """Shared fake AWS state across clients."""

    def __init__(self):
        self.buckets, self.roles, self.policies = set(), {}, {}
        self.topics, self.queues, self.subs = set(), {}, []
        self.repos, self.images = set(), set()
        self.calls = []
        self.endpoints, self.configs, self.models = {}, {}, {}
        self.describe_sequence = ["Creating", "InService"]
        self.builds = []
        self.alarms = set()
        self.deny = set()  # "service.method" names that raise AccessDenied

    def call(self, _op, **kw):
        self.calls.append((_op, kw))
        if _op in self.deny:
            raise ClientError("AccessDenied", f"User is not authorized to perform {_op}")


class Client:
    def __init__(self, world, service):
        self.w, self.svc = world, service

    def __getattr__(self, method):
        impl = getattr(self, f"_{method}", None)
        if impl is None:
            raise AttributeError(f"{self.svc}.{method} not faked")

        def wrapper(**kw):
            self.w.call(f"{self.svc}.{method}", **kw)
            return impl(**kw)

        return wrapper

    # ---- sts
    def _get_caller_identity(self):
        return {"Account": ACCOUNT, "Arn": f"arn:aws:iam::{ACCOUNT}:user/test"}

    # ---- s3
    def _head_bucket(self, Bucket):
        if Bucket not in self.w.buckets:
            raise ClientError("404")
        return {}

    def _create_bucket(self, Bucket, **kw):
        self.w.buckets.add(Bucket)

    def _put_public_access_block(self, **kw):
        return {}

    def _get_bucket_encryption(self, Bucket):
        raise ClientError("ServerSideEncryptionConfigurationNotFoundError")

    def _put_bucket_encryption(self, **kw):
        return {}

    def _get_bucket_lifecycle_configuration(self, Bucket):
        if not getattr(self.w, "lifecycle", None):
            raise ClientError("NoSuchLifecycleConfiguration")
        return {"Rules": self.w.lifecycle}

    def _put_bucket_lifecycle_configuration(self, Bucket, LifecycleConfiguration):
        self.w.lifecycle = LifecycleConfiguration["Rules"]
        return {}

    def _put_object(self, **kw):
        return {}

    def _get_bucket_policy(self, Bucket):
        pol = getattr(self.w, "bucket_policies", {}).get(Bucket)
        if pol is None:
            raise ClientError("NoSuchBucketPolicy")
        return {"Policy": pol}

    def _put_bucket_policy(self, Bucket, Policy):
        if not hasattr(self.w, "bucket_policies"):
            self.w.bucket_policies = {}
        self.w.bucket_policies[Bucket] = Policy
        return {}

    # ---- iam
    def _get_role(self, RoleName):
        if RoleName not in self.w.roles:
            raise ClientError("NoSuchEntity", f"The role with name {RoleName} cannot be found.")
        return {"Role": self.w.roles[RoleName]}

    def _create_role(self, RoleName, AssumeRolePolicyDocument, **kw):
        role = {
            "RoleName": RoleName,
            "Arn": f"arn:aws:iam::{ACCOUNT}:role/{RoleName}",
            "AssumeRolePolicyDocument": json.loads(AssumeRolePolicyDocument),
        }
        self.w.roles[RoleName] = role
        return {"Role": role}

    def _update_assume_role_policy(self, RoleName, PolicyDocument):
        self.w.roles[RoleName]["AssumeRolePolicyDocument"] = json.loads(PolicyDocument)

    def _put_role_policy(self, RoleName, PolicyName, PolicyDocument):
        self.w.policies[(RoleName, PolicyName)] = json.loads(PolicyDocument)

    # ---- sns
    def _get_topic_attributes(self, TopicArn):
        if TopicArn not in self.w.topics:
            raise ClientError("NotFound")
        return {"Attributes": {}}

    def _create_topic(self, Name):
        arn = f"arn:aws:sns:{REGION}:{ACCOUNT}:{Name}"
        self.w.topics.add(arn)
        return {"TopicArn": arn}

    def _list_subscriptions_by_topic(self, TopicArn, NextToken=None):
        return {"Subscriptions": [s for s in self.w.subs if s["TopicArn"] == TopicArn]}

    def _subscribe(self, TopicArn, Protocol, Endpoint, Attributes, ReturnSubscriptionArn):
        arn = f"{TopicArn}:sub{len(self.w.subs)}"
        self.w.subs.append({"TopicArn": TopicArn, "Protocol": Protocol, "Endpoint": Endpoint, "SubscriptionArn": arn})
        return {"SubscriptionArn": arn}

    def _set_subscription_attributes(self, **kw):
        return {}

    def _delete_topic(self, TopicArn):
        self.w.topics.discard(TopicArn)

    # ---- sqs
    def _get_queue_url(self, QueueName):
        if QueueName not in self.w.queues:
            raise ClientError("AWS.SimpleQueueService.NonExistentQueue")
        return {"QueueUrl": self.w.queues[QueueName]}

    def _create_queue(self, QueueName, Attributes):
        url = f"https://sqs.{REGION}.amazonaws.com/{ACCOUNT}/{QueueName}"
        self.w.queues[QueueName] = url
        return {"QueueUrl": url}

    def _get_queue_attributes(self, QueueUrl, AttributeNames):
        return {"Attributes": {"QueueArn": f"arn:aws:sqs:{REGION}:{ACCOUNT}:{QueueUrl.rsplit('/', 1)[-1]}"}}

    def _set_queue_attributes(self, **kw):
        return {}

    def _delete_queue(self, QueueUrl):
        self.w.queues = {k: v for k, v in self.w.queues.items() if v != QueueUrl}

    # ---- ecr
    def _describe_repositories(self, repositoryNames):
        if repositoryNames[0] not in self.w.repos:
            raise ClientError("RepositoryNotFoundException")
        return {"repositories": [{"repositoryName": repositoryNames[0]}]}

    def _describe_images(self, repositoryName, imageIds):
        if (repositoryName, imageIds[0]["imageTag"]) not in self.w.images:
            raise ClientError("ImageNotFoundException")
        return {"imageDetails": [{"imageTags": [imageIds[0]["imageTag"]]}]}

    def _create_repository(self, repositoryName, **kw):
        self.w.repos.add(repositoryName)

    # ---- codebuild
    def _batch_get_projects(self, names):
        return {"projects": []}

    def _create_project(self, **kw):
        return {"project": {"name": kw["name"]}}

    def _start_build(self, **kw):
        self.w.builds = [
            {"buildStatus": "IN_PROGRESS", "currentPhase": "BUILD"},
            {"buildStatus": "SUCCEEDED", "currentPhase": "COMPLETED"},
        ]
        return {"build": {"id": f"{kw['projectName']}:1"}}

    def _batch_get_builds(self, ids):
        b = self.w.builds.pop(0) if len(self.w.builds) > 1 else self.w.builds[0]
        return {"builds": [b]}

    # ---- sagemaker
    def _create_model(self, ModelName, **kw):
        self.w.models[ModelName] = kw

    def _create_endpoint_config(self, EndpointConfigName, **kw):
        self.w.configs[EndpointConfigName] = kw

    def _create_endpoint(self, EndpointName, EndpointConfigName, **kw):
        self.w.endpoints[EndpointName] = {"EndpointConfigName": EndpointConfigName, **kw}

    def _describe_endpoint(self, EndpointName):
        if EndpointName not in self.w.endpoints:
            raise ClientError("ValidationException", f"Could not find endpoint {EndpointName}")
        seq = self.w.describe_sequence
        status = seq.pop(0) if len(seq) > 1 else seq[0]
        return {
            "EndpointName": EndpointName,
            "EndpointStatus": status,
            "EndpointConfigName": self.w.endpoints[EndpointName]["EndpointConfigName"],
        }

    def _describe_endpoint_config(self, EndpointConfigName):
        return self.w.configs[EndpointConfigName]

    def _delete_endpoint(self, EndpointName):
        self.w.endpoints.pop(EndpointName)

    def _delete_endpoint_config(self, EndpointConfigName):
        self.w.configs.pop(EndpointConfigName)

    def _delete_model(self, ModelName):
        self.w.models.pop(ModelName)

    # ---- application-autoscaling / cloudwatch
    def _register_scalable_target(self, **kw):
        return {}

    def _put_scaling_policy(self, **kw):
        return {"PolicyARN": f"arn:aws:autoscaling:{kw['PolicyName']}"}

    def _delete_scaling_policy(self, **kw):
        return {}

    def _deregister_scalable_target(self, **kw):
        return {}

    def _delete_scheduled_action(self, **kw):
        return {}

    def _put_scheduled_action(self, **kw):
        return {}

    def _put_metric_alarm(self, AlarmName, **kw):
        self.w.alarms.add(AlarmName)

    def _describe_alarms(self, AlarmNames):
        return {"MetricAlarms": [{"AlarmName": a} for a in AlarmNames if a in self.w.alarms]}

    def _delete_alarms(self, AlarmNames):
        self.w.alarms -= set(AlarmNames)


class Session:
    def __init__(self, world, region=REGION):
        self.w, self.region_name = world, region

    def client(self, name):
        return Client(self.w, name)


def run_script(main, argv, world):
    cli.SESSION_FACTORY = lambda profile, region: Session(world, region or REGION)
    cli.SLEEP = lambda s: None
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = cli.run(main, argv)
    lines = [ln for ln in out.getvalue().splitlines() if ln.strip()]
    return code, lines, err.getvalue()


def parse(lines, kind="MUSE_RESULT"):
    assert len(lines) == 1, f"expected exactly one STDOUT line, got {lines}"
    assert lines[0].startswith(kind + " "), lines[0]
    return json.loads(lines[0][len(kind) + 1 :])


class PrepareTests(unittest.TestCase):
    def test_creates_then_reuses(self):
        w = World()
        code, lines, err = run_script(prepare.main, ["--region", REGION], w)
        self.assertEqual(code, 0, err)
        r = parse(lines)
        self.assertEqual(
            set(r),
            {
                "region",
                "account",
                "bucket",
                "role_arn",
                "success_topic_arn",
                "error_topic_arn",
                "queue_url",
                "created",
                "reused",
                "policy_version",
            },
        )
        self.assertEqual(r["bucket"], f"sagemaker-{REGION}-{ACCOUNT}")
        self.assertTrue(r["role_arn"].endswith("role/KiloframeSageMakerRole"))
        self.assertIn("iam-role:KiloframeSageMakerRole", r["created"])
        self.assertEqual(r["reused"], [])
        self.assertIn("[kiloframe] ", err)
        code, lines, _ = run_script(prepare.main, ["--region", REGION], w)
        r2 = parse(lines)
        self.assertEqual(r2["created"], [])
        self.assertEqual(len(r2["reused"]), 5)
        self.assertEqual(r2["queue_url"], r["queue_url"])
        self.assertEqual(sum(1 for c, _ in w.calls if c == "iam.create_role"), 1)

    def test_trust_tls_and_ecr_scoping(self):
        w = World()
        run_script(prepare.main, ["--region", REGION, "--bucket", "my-bucket"], w)
        trust = w.roles["KiloframeSageMakerRole"]["AssumeRolePolicyDocument"]["Statement"][0]
        self.assertEqual(trust["Condition"], {"StringEquals": {"aws:SourceAccount": ACCOUNT}})
        bp = json.loads(w.bucket_policies["my-bucket"])
        tls = [st for st in bp["Statement"] if st["Sid"] == prepare.TLS_SID]
        self.assertEqual(len(tls), 1)
        self.assertEqual(tls[0]["Condition"], {"Bool": {"aws:SecureTransport": "false"}})
        policy = w.policies[("KiloframeSageMakerRole", "KiloframeSageMakerAccess")]
        ecr = [st for st in policy["Statement"] if "ecr:BatchGetImage" in st["Action"]][0]["Resource"]
        own = [x for x in ecr if f":{ACCOUNT}:" in x]
        self.assertEqual(
            sorted(own), sorted(f"arn:aws:ecr:{REGION}:{ACCOUNT}:repository/{p}-*" for p in ("kiloframe", "muse"))
        )
        # second run keeps an existing statement, does not duplicate the TLS one, and leaves the trust untouched
        w.bucket_policies["my-bucket"] = json.dumps(
            {
                "Version": "2012-10-17",
                "Statement": [
                    {
                        "Sid": "Mine",
                        "Effect": "Deny",
                        "Principal": "*",
                        "Action": "s3:DeleteBucket",
                        "Resource": "arn:aws:s3:::my-bucket",
                    },
                    *bp["Statement"],
                ],
            }
        )
        run_script(prepare.main, ["--region", REGION, "--bucket", "my-bucket"], w)
        sids = [st["Sid"] for st in json.loads(w.bucket_policies["my-bucket"])["Statement"]]
        self.assertEqual(sids, ["Mine", prepare.TLS_SID])
        self.assertEqual(sum(1 for c, _ in w.calls if c == "iam.update_assume_role_policy"), 0)

    def test_existing_role_trust_is_tightened(self):
        w = World()
        w.roles["KiloframeSageMakerRole"] = {
            "RoleName": "KiloframeSageMakerRole",
            "Arn": f"arn:aws:iam::{ACCOUNT}:role/KiloframeSageMakerRole",
            "AssumeRolePolicyDocument": prepare.trust_policy(),
        }
        code, _, err = run_script(prepare.main, ["--region", REGION], w)
        self.assertEqual(code, 0, err)
        self.assertEqual(sum(1 for c, _ in w.calls if c == "iam.update_assume_role_policy"), 1)
        self.assertIn("Condition", w.roles["KiloframeSageMakerRole"]["AssumeRolePolicyDocument"]["Statement"][0])

    def test_policy_scoped_to_bucket_prefixes(self):
        w = World()
        run_script(prepare.main, ["--region", REGION, "--bucket", "my-bucket"], w)
        policy = w.policies[("KiloframeSageMakerRole", "KiloframeSageMakerAccess")]
        stmts = {s["Sid"]: s for s in policy["Statement"]}
        self.assertEqual(
            sorted(stmts["StudioObjects"]["Resource"]),
            sorted(f"arn:aws:s3:::my-bucket/{p}/*" for p in ("image", "video", "music", "h3", "yue2")),
        )
        self.assertEqual(
            prepare.POLICY_VERSION, 4
        )  # 4: ECR scoped to studio repos, trust aws:SourceAccount, TLS-only bucket
        # ListBucket must not carry an s3:prefix condition (SageMaker CreateEndpoint validates without one), but must be limited to this bucket
        self.assertNotIn("Condition", stmts["StudioList"])
        self.assertTrue(
            stmts["StudioList"]["Resource"].endswith(":::" + "sagemaker-us-west-2-123456789012")
            or stmts["StudioList"]["Resource"].startswith("arn:aws:s3:::")
        )
        self.assertNotIn("*", stmts["StudioList"]["Resource"])
        for s in policy["Statement"]:
            if any(a.startswith("s3:") for a in ([s["Action"]] if isinstance(s["Action"], str) else s["Action"])):
                res = s["Resource"] if isinstance(s["Resource"], list) else [s["Resource"]]
                self.assertTrue(all("my-bucket" in x for x in res), s)
        self.assertEqual(len(stmts["Notify"]["Resource"]), 2)
        trust = w.roles["KiloframeSageMakerRole"]["AssumeRolePolicyDocument"]
        self.assertEqual(trust["Statement"][0]["Principal"], {"Service": "sagemaker.amazonaws.com"})

    def test_dry_run_is_read_only(self):
        w = World()
        code, lines, _ = run_script(prepare.main, ["--region", REGION, "--dry-run"], w)
        r = parse(lines)
        self.assertTrue(r["dry_run"])
        self.assertEqual(len(r["created"]), 5)
        mutating = [
            c for c, _ in w.calls if c.split(".")[1].startswith(("create", "put", "set", "subscribe", "delete"))
        ]
        self.assertEqual(mutating, [])


class BuildImageTests(unittest.TestCase):
    def test_skip_when_tag_exists(self):
        w = World()
        tag = f"src-{build_image.source_hash('video')}"
        w.repos.add("kiloframe-video")
        w.images.add(("kiloframe-video", tag))
        code, lines, _ = run_script(build_image.main, ["--region", REGION], w)  # default flavor: video
        r = parse(lines)
        self.assertTrue(r["skipped"])
        self.assertEqual(r["image_uri"], f"{ACCOUNT}.dkr.ecr.{REGION}.amazonaws.com/kiloframe-video:{tag}")
        self.assertFalse(any(c.startswith("codebuild.") for c, _ in w.calls))

    def test_builds_when_missing(self):
        w = World()
        w.buckets.add(f"sagemaker-{REGION}-{ACCOUNT}")
        code, lines, err = run_script(build_image.main, ["--region", REGION, "--flavor", "video-plus"], w)
        self.assertEqual(code, 0, err)
        r = parse(lines)
        self.assertFalse(r["skipped"])
        self.assertEqual((r["flavor"], r["build_id"]), ("video-plus", "kiloframe-video-plus-build:1"))
        self.assertIn("kiloframe-video-plus", w.repos)
        policy = w.policies[("KiloframeCodeBuildRole", "KiloframeCodeBuildAccess")]
        push = next(s for s in policy["Statement"] if s["Sid"] == "EcrPushStudioRepos")
        self.assertTrue(any(r.endswith("repository/kiloframe-video-plus") for r in push["Resource"]))
        start = next(kw for c, kw in w.calls if c == "codebuild.start_build")
        env = {e["name"]: e["value"] for e in start["environmentVariablesOverride"]}
        self.assertEqual(set(env), {"IMAGE_REPO", "IMAGE_TAG", "SDCPP_REF", "MUSE_EXTRAS"})
        self.assertEqual(env["MUSE_EXTRAS"], "upscale,lipsync,speech,separate")

    def test_zip_layout_matches_dockerfile(self):
        import zipfile

        names = zipfile.ZipFile(io.BytesIO(build_image.build_zip())).namelist()
        for required in (
            "common/studio_runtime.py",
            "image/upscale.py",
            "video/sdcpp/Dockerfile",
            "video/sdcpp/buildspec.yml",
            "video/sdcpp/serve.py",
            "video/sdcpp/sd_common.py",
            "video/sdcpp/wan_runner.py",
            "video/sdcpp/entrypoint.sh",
            "video/sdcpp/ext/.keep",
        ):
            self.assertIn(required, names)


class DeployTests(unittest.TestCase):
    def setUp(self):
        self._tar = deploy_image.build_model_tar
        deploy_image.build_model_tar = lambda: b"tar"
        os.environ.pop("HF_TOKEN", None)

    def tearDown(self):
        deploy_image.build_model_tar = self._tar

    def test_result_line_tags_and_role_resolution(self):
        w = World()
        w.roles["sagemaker_execution_role"] = {"Arn": f"arn:aws:iam::{ACCOUNT}:role/sagemaker_execution_role"}
        code, lines, err = run_script(deploy_image.main, ["--region", REGION, "--autoscale-to-zero"], w)
        self.assertEqual(code, 0, err)
        r = parse(lines)
        for k in ("model", "endpoint_name", "bucket", "region", "s3_prefix", "instance_type", "autoscale_to_zero"):
            self.assertIn(k, r)
        self.assertEqual(r["model"], "image")
        self.assertTrue(r["endpoint_name"].startswith("kiloframe-image-"))
        self.assertTrue(r["autoscale_to_zero"])
        model = w.models[r["endpoint_name"]]
        self.assertEqual(
            model["ExecutionRoleArn"], f"arn:aws:iam::{ACCOUNT}:role/sagemaker_execution_role"
        )  # legacy fallback
        tag = [{"Key": "kiloframe:module", "Value": "image"}]
        self.assertEqual(model["Tags"], tag)
        self.assertEqual(w.configs[r["endpoint_name"]]["Tags"], tag)
        self.assertEqual(w.endpoints[r["endpoint_name"]]["Tags"], tag)
        self.assertIn("endpoint", err)

    def test_prefers_studio_role(self):
        w = World()
        w.roles["KiloframeSageMakerRole"] = {"Arn": "arn:aws:iam::1:role/KiloframeSageMakerRole"}
        w.roles["sagemaker_execution_role"] = {"Arn": "arn:aws:iam::1:role/sagemaker_execution_role"}
        code, lines, _ = run_script(deploy_image.main, ["--region", REGION, "--no-wait"], w)
        r = parse(lines)
        self.assertEqual(w.models[r["endpoint_name"]]["ExecutionRoleArn"], "arn:aws:iam::1:role/KiloframeSageMakerRole")
        self.assertFalse(r["autoscale_to_zero"])

    def test_hf_token_not_accepted_on_argv(self):
        w = World()
        code, lines, _ = run_script(deploy_image.main, ["--region", REGION, "--hf-token", "secret"], w)
        self.assertEqual(code, 1)
        e = parse(lines, "MUSE_ERROR")
        self.assertNotIn("secret", json.dumps(e))

    def test_missing_role_gives_hint(self):
        w = World()
        code, lines, _ = run_script(deploy_image.main, ["--region", REGION], w)
        self.assertEqual(code, 1)
        e = parse(lines, "MUSE_ERROR")
        self.assertIn("prepare.py", e["hint"])

    def test_endpoint_failure_is_reported(self):
        w = World()
        w.roles["KiloframeSageMakerRole"] = {"Arn": "arn:aws:iam::1:role/KiloframeSageMakerRole"}
        w.describe_sequence = ["Creating", "Failed"]
        code, lines, _ = run_script(deploy_image.main, ["--region", REGION], w)
        self.assertEqual(code, 1)
        self.assertIn("Failed", parse(lines, "MUSE_ERROR")["error"])


class CleanupTests(unittest.TestCase):
    def _world(self):
        w = World()
        w.endpoints["kiloframe-image-1"] = {"EndpointConfigName": "kiloframe-image-1"}
        w.configs["kiloframe-image-1"] = {
            "ProductionVariants": [{"ModelName": "kiloframe-image-1"}],
            "AsyncInferenceConfig": {
                "OutputConfig": {
                    "NotificationConfig": {"SuccessTopic": f"arn:aws:sns:{REGION}:{ACCOUNT}:studio-success"}
                }
            },
        }
        w.models["kiloframe-image-1"] = {}
        w.endpoints["other"] = {"EndpointConfigName": "other"}
        w.alarms.add("kiloframe-image-1-has-backlog-without-capacity")
        return w

    def test_plan_without_yes(self):
        w = self._world()
        code, lines, _ = run_script(cleanup.main, ["--region", REGION, "--endpoint-name", "kiloframe-image-1"], w)
        r = parse(lines)
        self.assertIn("plan", r)
        self.assertNotIn("deleted", r)
        self.assertIn("kiloframe-image-1", w.endpoints)
        self.assertFalse(any(c.startswith("sagemaker.delete") for c, _ in w.calls))

    def test_yes_deletes_only_that_endpoint(self):
        w = self._world()
        code, lines, err = run_script(
            cleanup.main, ["--region", REGION, "--endpoint-name", "kiloframe-image-1", "--yes"], w
        )
        self.assertEqual(code, 0, err)
        r = parse(lines)
        self.assertIn("endpoint:kiloframe-image-1", r["deleted"])
        self.assertIn("model:kiloframe-image-1", r["deleted"])
        self.assertIn("alarm:kiloframe-image-1-has-backlog-without-capacity", r["deleted"])
        self.assertNotIn("kiloframe-image-1", w.endpoints)
        self.assertIn("other", w.endpoints)
        self.assertFalse(any(c == "sns.delete_topic" for c, _ in w.calls))  # shared topic untouched


class ErrorContractTests(unittest.TestCase):
    def test_access_denied_becomes_muse_error(self):
        w = World()
        w.deny.add("sts.get_caller_identity")
        code, lines, _ = run_script(prepare.main, ["--region", REGION], w)
        self.assertEqual(code, 1)
        e = parse(lines, "MUSE_ERROR")
        self.assertIn("AccessDenied", e["error"])
        self.assertTrue(e["hint"])

    def test_usage_error(self):
        code, lines, _ = run_script(cleanup.main, ["--region", REGION], World())
        self.assertEqual(code, 1)
        self.assertIn("--endpoint-name", parse(lines, "MUSE_ERROR")["error"])


class WaitResilienceTests(unittest.TestCase):
    def test_network_errors_do_not_fail_the_wait(self):
        import cli_contract as cli
        import deploy_common as dc

        class EndpointConnectionError(Exception):
            pass

        seq = [
            EndpointConnectionError("offline"),
            EndpointConnectionError("offline"),
            {"EndpointStatus": "Creating"},
            {"EndpointStatus": "InService"},
        ]

        class SM:
            def describe_endpoint(self, EndpointName):
                v = seq.pop(0)
                if isinstance(v, Exception):
                    raise v
                return v

        old = cli.SLEEP
        cli.SLEEP = lambda s: None
        try:
            self.assertEqual(dc.wait_in_service(SM(), "muse-x", delay=0), "InService")
        finally:
            cli.SLEEP = old

    def test_other_errors_still_raise(self):
        import deploy_common as dc

        class SM:
            def describe_endpoint(self, EndpointName):
                raise ValueError("AccessDenied")

        with self.assertRaises(ValueError):
            dc.wait_in_service(SM(), "muse-x", delay=0)


class RollbackTests(unittest.TestCase):
    def _session(self, fail_on):
        calls = []

        class SM:
            def __getattr__(self, name):
                def f(**kw):
                    calls.append(name)
                    if name == fail_on:
                        raise RuntimeError(f"{name} boom")
                    if name == "describe_endpoint":
                        return {"EndpointStatus": "Failed", "FailureReason": "InsufficientInstanceCapacity"}
                    return {}

                return f

        class S:
            region_name = "us-west-2"

            def client(self, n):
                return SM()

        return S(), calls

    def _create(self, session):
        import cli_contract as cli
        import deploy_common as dc

        cli.SLEEP = lambda s: None
        return dc.create_async_endpoint(
            session,
            name="kiloframe-music-x",
            role="arn:r",
            image_uri="img",
            env={},
            instance_type="ml.g6.2xlarge",
            instance_count=1,
            bucket="b",
            prefix="music",
            notification=None,
            wait=True,
        )

    def test_rollback_when_create_endpoint_fails(self):
        session, calls = self._session("create_endpoint")
        with self.assertRaises(RuntimeError):
            self._create(session)
        self.assertEqual([c for c in calls if c.startswith("delete_")][-2:], ["delete_endpoint_config", "delete_model"])
        self.assertNotIn("delete_log_group", calls)  # failed-endpoint logs are kept for 3 days, not deleted

    def test_rollback_when_endpoint_becomes_failed(self):
        session, calls = self._session(None)
        with self.assertRaises(RuntimeError):
            self._create(session)
        self.assertEqual(
            [c for c in calls if c.startswith("delete_")][-3:],
            ["delete_endpoint", "delete_endpoint_config", "delete_model"],
        )
        self.assertIn("describe_log_groups", calls)


if __name__ == "__main__":
    unittest.main()
