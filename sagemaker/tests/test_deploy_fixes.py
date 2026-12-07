"""Regression tests: VolumeSize on instance-store types, failed-log retention, CodeBuild role IAM propagation."""

import io
import sys
import unittest
from contextlib import redirect_stderr
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
for p in (HERE, ROOT / "video", ROOT, ROOT / "common", ROOT / "infra"):
    sys.path.insert(0, str(p))
import build_image as bi  # noqa: E402
import cli_contract as cli  # noqa: E402
import deploy_common as dc  # noqa: E402
from test_warm import Session  # noqa: E402


class VolumeSizeTest(unittest.TestCase):
    def test_retries_without_volume_size(self):
        tries = []

        def cfg(**kw):
            tries.append(dict(kw["ProductionVariants"][0]))
            if "VolumeSizeInGB" in kw["ProductionVariants"][0]:
                raise RuntimeError(
                    "ValidationException: VolumeSize parameter is not allowed for the selected Instance type ml.g7.4xlarge"
                )
            return {}

        s = Session({"create_endpoint_config": cfg})
        with redirect_stderr(io.StringIO()):
            dc.create_async_endpoint(
                s,
                name="ep",
                role="r",
                image_uri="i",
                env={},
                instance_type="ml.g7.4xlarge",
                instance_count=1,
                bucket="b",
                prefix="video",
                notification=None,
                volume_size_gb=200,
                wait=False,
                model="video",
            )
        self.assertEqual(len(tries), 2)
        self.assertNotIn("VolumeSizeInGB", tries[1])
        self.assertIn("create_endpoint", [n for n, _ in s.calls])

    def test_g7_is_instance_store_only(self):
        import deploy_video

        self.assertTrue("ml.g7.4xlarge".startswith(deploy_video.NVME_ONLY_PREFIXES))
        self.assertTrue("ml.g7e.2xlarge".startswith(deploy_video.NVME_ONLY_PREFIXES))


class FailedLogsTest(unittest.TestCase):
    def test_rollback_keeps_logs_three_days(self):
        def boom(**kw):
            raise RuntimeError("ValidationException: something else")

        s = Session(
            {
                "create_endpoint": boom,
                "describe_log_groups": {"logGroups": [{"logGroupName": "/aws/sagemaker/Endpoints/ep"}]},
            }
        )
        with redirect_stderr(io.StringIO()), self.assertRaises(RuntimeError):
            dc.create_async_endpoint(
                s,
                name="ep",
                role="r",
                image_uri="i",
                env={},
                instance_type="ml.g6.xlarge",
                instance_count=1,
                bucket="b",
                prefix="video",
                notification=None,
                wait=False,
                model="video",
            )
        names = [n for n, _ in s.calls]
        self.assertNotIn("delete_log_group", names)
        ret = [kw for n, kw in s.calls if n == "put_retention_policy"]
        self.assertEqual(ret, [{"logGroupName": "/aws/sagemaker/Endpoints/ep", "retentionInDays": 3}])

    def test_no_log_group_is_fine(self):
        s = Session({"describe_log_groups": {"logGroups": []}})
        self.assertFalse(dc.retain_failed_logs(s, "ep"))


class FakeIam:
    def __init__(self, current):
        self.current, self.puts = current, 0

    def get_role(self, RoleName):
        return {"Role": {"Arn": "arn:role"}}

    def get_role_policy(self, RoleName, PolicyName):
        if self.current is None:
            raise RuntimeError("NoSuchEntity")
        return {"PolicyDocument": self.current}

    def put_role_policy(self, RoleName, PolicyName, PolicyDocument):
        self.puts += 1

    def update_assume_role_policy(self, RoleName, PolicyDocument):
        self.trust_updates = getattr(self, "trust_updates", 0) + 1


class BuildRoleTest(unittest.TestCase):
    def setUp(self):
        self.slept = []
        cli.SLEEP = self.slept.append

    def policy(self, repo):
        return bi.codebuild_policy(part="aws", region="us-west-2", account="1", bucket="b", repo=repo, project="p")

    def test_policy_stable_across_flavors(self):
        self.assertEqual(self.policy(bi.ALL_REPOS[0]), self.policy(bi.ALL_REPOS[-1]))

    def test_unchanged_policy_not_rewritten(self):
        iam = FakeIam(self.policy(bi.ALL_REPOS[0]))
        with redirect_stderr(io.StringIO()):
            _, changed = bi.ensure_build_role(iam, self.policy(bi.ALL_REPOS[0]))
        self.assertEqual((changed, iam.puts, self.slept), (False, 0, []))

    def test_changed_policy_waits_for_propagation(self):
        iam = FakeIam({"Version": "2012-10-17", "Statement": []})
        with redirect_stderr(io.StringIO()):
            _, changed = bi.ensure_build_role(iam, self.policy(bi.ALL_REPOS[0]))
        self.assertEqual((changed, iam.puts, self.slept), (True, 1, [30]))

    def test_detects_log_permission_failure(self):
        msg = (
            "CodeBuild FAILED: Service role arn:aws:iam::1:role/KiloframeCodeBuildRole does not allow AWS CodeBuild "
            "to create Amazon CloudWatch Logs log streams"
        )
        self.assertTrue(bi.is_iam_propagation_failure(msg))
        self.assertFalse(bi.is_iam_propagation_failure("CodeBuild FAILED: docker build exit status 1"))


class RootCauseTest(unittest.TestCase):
    def test_extracts_docker_rate_limit(self):
        msg = (
            "#2 ERROR: unexpected status from HEAD request to https://registry-1.docker.io/v2/nvidia/cuda/manifests/x: "
            "429 Too Many Requests"
        )

        class Logs:
            def get_log_events(self, **kw):
                return {"events": [{"message": "[Container] Phase complete: BUILD State: FAILED"}, {"message": msg}]}

        root = bi.build_root_cause(Logs(), {"logs": {"groupName": "g", "streamName": "s"}})
        self.assertIn("429 Too Many Requests", root)
        self.assertTrue(bi.is_transient_failure(root))
        self.assertFalse(bi.is_transient_failure("ResolutionImpossible"))

    def test_cuda_bases_avoid_docker_hub(self):
        files = sorted(ROOT.rglob("Dockerfile"))  # public images + any extension images present
        self.assertTrue({ROOT / "image" / "byoc" / "Dockerfile", ROOT / "video" / "sdcpp" / "Dockerfile"} <= set(files))
        for f in files:
            for line in f.read_text().splitlines():
                if "nvidia/cuda:" in line:
                    self.assertIn("nvcr.io/nvidia/cuda:", line, f)


class TieringTest(unittest.TestCase):
    def _s3(self, existing):
        class S3:
            def __init__(self):
                self.put = None

            def get_bucket_lifecycle_configuration(self, Bucket):
                if existing is None:
                    raise Exception("NoSuchLifecycleConfiguration")
                return {"Rules": existing}

            def put_bucket_lifecycle_configuration(self, Bucket, LifecycleConfiguration):
                self.put = LifecycleConfiguration["Rules"]

        return S3()

    def setUp(self):
        import prepare

        self.prepare = prepare
        self._code = cli.error_code
        cli.error_code = lambda e: str(e)

    def tearDown(self):
        cli.error_code = self._code

    def test_adds_rules_and_keeps_others(self):
        other = {"ID": "someone-else", "Status": "Enabled", "Filter": {"Prefix": "logs/"}, "Expiration": {"Days": 7}}
        s3 = self._s3([other])
        with redirect_stderr(io.StringIO()):
            self.assertTrue(self.prepare.ensure_intelligent_tiering(s3, "b"))
        self.assertIn(other, s3.put)
        ours = [r for r in s3.put if r["ID"].startswith("kiloframe-intelligent-tiering")]
        self.assertEqual({r["Filter"]["Prefix"] for r in ours}, {"image/", "video/", "music/", "h3/", "yue2/"})
        self.assertTrue(all(r["Transitions"] == [{"Days": 0, "StorageClass": "INTELLIGENT_TIERING"}] for r in ours))

    def test_idempotent_and_no_config(self):
        s3 = self._s3(self.prepare.tiering_rules())
        with redirect_stderr(io.StringIO()):
            self.assertFalse(self.prepare.ensure_intelligent_tiering(s3, "b"))
        self.assertIsNone(s3.put)
        s3 = self._s3(None)
        with redirect_stderr(io.StringIO()):
            self.assertTrue(self.prepare.ensure_intelligent_tiering(s3, "b"))
        self.assertEqual(len(s3.put), 5)


class OfflinePollingTest(unittest.TestCase):
    def test_build_poll_survives_network_drop(self):
        import deploy_common as dc

        EndpointConnectionError = type("EndpointConnectionError", (Exception,), {})
        calls = {"n": 0}

        def flaky():
            calls["n"] += 1
            if calls["n"] < 3:
                raise EndpointConnectionError("Could not connect to the endpoint URL")
            return {"buildStatus": "SUCCEEDED"}

        logs = []
        out = dc.call_retrying_offline(flaky, what="build x", sleep=lambda s: None, log=logs.append)
        self.assertEqual(out["buildStatus"], "SUCCEEDED")
        self.assertTrue(any("network unavailable" in m for m in logs) and any("network is back" in m for m in logs))

    def test_other_errors_are_not_swallowed(self):
        import deploy_common as dc

        def boom():
            raise ValueError("AccessDenied")

        with self.assertRaises(ValueError):
            dc.call_retrying_offline(boom, what="build x", sleep=lambda s: None, log=lambda m: None)


if __name__ == "__main__":
    unittest.main()
