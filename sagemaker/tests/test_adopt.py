"""infra/adopt_endpoint.py with fake boto3 session (no AWS calls)."""

import io
import json
import sys
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

HERE = Path(__file__).resolve().parent
for p in (HERE.parent / "common", HERE.parent / "infra", HERE.parent):
    sys.path.insert(0, str(p))
import adopt_endpoint  # noqa: E402
import cli_contract as cli  # noqa: E402


class FakeSM:
    def __init__(self, statuses, prefix="music"):
        self.statuses, self.prefix = list(statuses), prefix

    def describe_endpoint(self, EndpointName):
        return {
            "EndpointStatus": self.statuses.pop(0) if len(self.statuses) > 1 else self.statuses[0],
            "EndpointConfigName": EndpointName,
        }

    def describe_endpoint_config(self, EndpointConfigName):
        return {
            "AsyncInferenceConfig": {"OutputConfig": {"S3OutputPath": f"s3://bkt/{self.prefix}/async/output"}},
            "ProductionVariants": [{"InstanceType": "ml.g6.2xlarge"}],
        }


class FakeAAS:
    def __init__(self, min_cap=None):
        self.min_cap, self.calls = min_cap, []

    def describe_scalable_targets(self, **kw):
        return {"ScalableTargets": [] if self.min_cap is None else [{"MinCapacity": self.min_cap}]}

    def register_scalable_target(self, **kw):
        self.calls.append("register")

    def put_scaling_policy(self, **kw):
        self.calls.append("policy")
        return {"PolicyARN": "arn:policy"}


class FakeCW:
    def put_metric_alarm(self, **kw):
        pass


class FakeSession:
    region_name = "us-west-2"

    def __init__(self, sm, aas):
        self.sm, self.aas = sm, aas

    def client(self, name):
        return {"sagemaker": self.sm, "application-autoscaling": self.aas, "cloudwatch": FakeCW()}[name]


def run(argv, session):
    cli.SESSION_FACTORY = lambda profile=None, region=None: session
    cli.SLEEP = lambda s: None
    out, err = io.StringIO(), io.StringIO()
    with redirect_stdout(out), redirect_stderr(err):
        code = cli.run(adopt_endpoint.main, argv)
    last = out.getvalue().strip().splitlines()[-1]
    return code, last


class AdoptTests(unittest.TestCase):
    def test_waits_then_configures_autoscale(self):
        aas = FakeAAS()
        code, last = run(
            ["--region", "us-west-2", "--endpoint-name", "kiloframe-music-20261105-162536", "--autoscale-to-zero"],
            FakeSession(FakeSM(["Creating", "InService"]), aas),
        )
        self.assertEqual(code, 0)
        r = json.loads(last[len("MUSE_RESULT ") :])
        self.assertEqual(
            (r["module"], r["s3_prefix"], r["bucket"], r["status"], r["autoscale_to_zero"]),
            ("music", "music", "bkt", "InService", True),
        )
        self.assertIn("register", aas.calls)

    def test_skips_autoscale_when_already_configured(self):
        aas = FakeAAS(min_cap=0)
        code, _ = run(
            ["--region", "us-west-2", "--endpoint-name", "kiloframe-music-x", "--autoscale-to-zero"],
            FakeSession(FakeSM(["InService"]), aas),
        )
        self.assertEqual(code, 0)
        self.assertEqual(aas.calls, [])

    def test_failed_endpoint_reports_error(self):
        code, last = run(
            ["--region", "us-west-2", "--endpoint-name", "kiloframe-music-x"],
            FakeSession(FakeSM(["Failed"]), FakeAAS()),
        )
        self.assertEqual(code, 1)
        self.assertTrue(last.startswith("MUSE_ERROR"))

    def test_new_and_legacy_prefixes_map_to_modules(self):
        cases = [
            ("kiloframe-video-20261105-101010", "video", "video"),
            ("muse-h3-20261102-162536", "h3", "video"),  # legacy
            ("muse-yue2-20261102-162536", "yue2", "music"),  # legacy
            ("kiloframe-music-20261105-101010", "music", "music"),
            ("kiloframe-image-x", "image", "image"),
            ("kiloframe-h3-20261102-162536", "custom/h3", "video"),
        ]
        for name, prefix, module in cases:
            code, last = run(
                ["--region", "us-west-2", "--endpoint-name", name],
                FakeSession(FakeSM(["InService"], prefix), FakeAAS()),
            )
            self.assertEqual(code, 0, last)
            r = json.loads(last[len("MUSE_RESULT ") :])
            self.assertEqual((r["module"], r["s3_prefix"]), (module, prefix), name)

    def test_module_falls_back_to_endpoint_name(self):
        code, last = run(
            ["--region", "us-west-2", "--endpoint-name", "muse-yue2-20261102-162536"],
            FakeSession(FakeSM(["InService"], "other"), FakeAAS()),
        )
        self.assertEqual(json.loads(last[len("MUSE_RESULT ") :])["module"], "music")
        import deploy_common as dc

        self.assertEqual(dc.module_of_endpoint("kiloframe-video-20261105-101010"), "video")
        self.assertEqual(dc.module_of_endpoint("muse-h3-20261102-162536"), "video")
        self.assertIsNone(dc.module_of_endpoint("other-video-20261105-101010"))


if __name__ == "__main__":
    unittest.main(verbosity=1)
