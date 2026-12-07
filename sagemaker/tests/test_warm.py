"""Keep-warm policies, faster scale-out alarm, ModelDataSource weights for the deploy scripts (fake boto3)."""

import io
import json
import sys
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
for p in (ROOT / "common", ROOT / "infra", ROOT, ROOT / "image", ROOT / "video", ROOT / "music"):
    sys.path.insert(0, str(p))
import cli_contract as cli  # noqa: E402
import deploy_common as dc  # noqa: E402


class Rec:
    def __init__(self, calls, responses=None):
        self.calls, self.responses = calls, responses or {}

    def __getattr__(self, name):
        def f(**kw):
            self.calls.append((name, kw))
            r = self.responses.get(name)
            if callable(r):
                return r(**kw)
            return r if r is not None else {"PolicyARN": "arn:policy"} if name == "put_scaling_policy" else {}

        return f


class Session:
    region_name = "us-west-2"

    def __init__(self, responses=None):
        self.calls, self.responses = [], responses or {}

    def client(self, name):
        return Rec(self.calls, self.responses)


def names(calls):
    return [n for n, _ in calls]


class KeepWarmTests(unittest.TestCase):
    def test_none_does_nothing(self):
        s = Session()
        self.assertEqual(dc.apply_keep_warm(s, "ep", {"mode": "none"}, 2), "none")
        self.assertEqual(s.calls, [])

    def test_always_sets_min_capacity_1(self):
        s = Session()
        dc.apply_keep_warm(s, "ep", {"mode": "always"}, 2)
        ((name, kw),) = s.calls
        self.assertEqual(name, "register_scalable_target")
        self.assertEqual((kw["MinCapacity"], kw["MaxCapacity"]), (1, 2))

    def test_workhours_scheduled_actions(self):
        s = Session()
        dc.apply_keep_warm(
            s,
            "kiloframe-image-1",
            {"mode": "workhours", "timezone": "Asia/Shanghai", "work_hours": "9-19", "work_days": "MON-FRI"},
            1,
        )
        acts = [kw for n, kw in s.calls if n == "put_scheduled_action"]
        self.assertEqual(
            [a["ScheduledActionName"] for a in acts],
            ["kiloframe-kiloframe-image-1-warm-start", "kiloframe-kiloframe-image-1-warm-stop"],
        )
        self.assertEqual(acts[0]["Schedule"], "cron(0 9 ? * MON-FRI *)")
        self.assertEqual(acts[1]["Schedule"], "cron(0 19 ? * MON-FRI *)")
        self.assertEqual([a["ScalableTargetAction"]["MinCapacity"] for a in acts], [1, 0])
        self.assertTrue(all(a["Timezone"] == "Asia/Shanghai" for a in acts))

    def test_bad_hours_rejected(self):
        with self.assertRaises(cli.UsageError):
            dc.apply_keep_warm(Session(), "ep", {"mode": "workhours", "work_hours": "19-9"}, 1)

    def test_scale_out_alarm_one_datapoint(self):
        s = Session()
        dc.setup_autoscale_to_zero(s, "ep", 2)
        alarm = [kw for n, kw in s.calls if n == "put_metric_alarm"][0]
        self.assertEqual((alarm["EvaluationPeriods"], alarm["DatapointsToAlarm"], alarm["Period"]), (1, 1, 60))
        step = [kw for n, kw in s.calls if n == "put_scaling_policy" and kw["PolicyType"] == "StepScaling"][0]
        self.assertEqual(step["StepScalingPolicyConfiguration"]["Cooldown"], 120)

    def test_create_endpoint_applies_keep_warm_and_model_data_source(self):
        s = Session({"describe_endpoint": {"EndpointStatus": "InService"}})
        cli.SLEEP = lambda x: None
        mds = dc.weights_model_data_source("s3://b/image/weights/flux2-klein")
        dc.create_async_endpoint(
            s,
            name="ep",
            role="r",
            image_uri="img",
            env={},
            instance_type="ml.g6.2xlarge",
            instance_count=1,
            bucket="b",
            prefix="image",
            notification=None,
            model_data_source=mds,
            autoscale=True,
            max_capacity=1,
            keep_warm={"mode": "workhours", "work_hours": "8-20", "work_days": "MON-SAT", "timezone": "UTC"},
            model="image",
        )
        model = [kw for n, kw in s.calls if n == "create_model"][0]
        self.assertEqual(
            model["PrimaryContainer"]["ModelDataSource"]["S3DataSource"],
            {"S3Uri": "s3://b/image/weights/flux2-klein/", "S3DataType": "S3Prefix", "CompressionType": "None"},
        )
        self.assertNotIn("ModelDataUrl", model["PrimaryContainer"])
        cfg = [kw for n, kw in s.calls if n == "create_endpoint_config"][0]
        self.assertIn("ModelDataDownloadTimeoutInSeconds", cfg["ProductionVariants"][0])
        self.assertEqual(sum(1 for n in names(s.calls) if n == "put_scheduled_action"), 2)

    def test_resolve_autoscale_implied_by_keep_warm(self):
        class A:
            keep_warm, autoscale_to_zero = "workhours", False

        self.assertTrue(dc.resolve_autoscale(A()))


def run_script(module, argv, session):
    cli.SESSION_FACTORY = lambda profile=None, region=None: session
    cli.SLEEP = lambda s: None
    out, err = io.StringIO(), io.StringIO()
    with redirect_stdout(out), redirect_stderr(err):
        code = cli.run(module.main, argv)
    last = out.getvalue().strip().splitlines()[-1]
    return code, json.loads(last.split(" ", 1)[1])


def deploy_session():
    return Session(
        {
            "get_caller_identity": {"Account": "123456789012"},
            "get_role": {"Role": {"Arn": "arn:aws:iam::123456789012:role/KiloframeSageMakerRole"}},
        }
    )


class DeployWeightsEnvTests(unittest.TestCase):
    """dry-run reports the env the runner will get when weights are staged."""

    def test_image_env(self):
        import deploy_image

        code, r = run_script(
            deploy_image,
            [
                "--region",
                "us-west-2",
                "--dry-run",
                "--default-model",
                "black-forest-labs/FLUX.2-klein-4B",
                "--weights-s3-uri",
                "s3://b/image/weights/flux2-klein/",
            ],
            deploy_session(),
        )
        self.assertEqual(code, 0)
        self.assertEqual(
            r["env"],
            {"IMAGE_LOCAL_MODEL_DIR": "/opt/ml/model", "IMAGE_LOCAL_MODEL_ID": "black-forest-labs/FLUX.2-klein-4B"},
        )

    def test_video_wan_env(self):
        import deploy_video

        code, r = run_script(
            deploy_video,
            [
                "--region",
                "us-west-2",
                "--dry-run",
                "--image-uri",
                "img",
                "--runtime",
                "sdcpp",
                "--video-model",
                "wan22",
                "--gguf-quant",
                "Q8_0",
                "--weights-s3-uri",
                "s3://b/video/weights/wan22-a14b-q8/",
            ],
            deploy_session(),
        )
        self.assertEqual(code, 0, r)
        self.assertEqual(
            r["env"],
            {
                "MUSE_VIDEO_MODEL": "wan22",
                "WAN_GGUF_QUANT": "Q8_0",
                "WAN_STEPS": "20",
                "VIDEO_TIMEOUT_SECONDS": "3500",
                "HF_HOME": "/tmp/hf",
                "VIDEO_WEIGHTS_DIR": "/opt/ml/model",
            },
        )  # nosec B108 - expected deploy env value; nothing is written
        self.assertEqual(
            (r["model"], r["module"], r["s3_prefix"], r["instance_type"]), ("video", "video", "video", "ml.g7.4xlarge")
        )
        self.assertRegex(r["endpoint_name"], r"^kiloframe-video-\d{8}-\d{6}$")
        self.assertEqual(r["variant"], {"runtime": "sdcpp", "quant": "Q8_0"})
        self.assertEqual(r["weights_s3_uri"], "s3://b/video/weights/wan22-a14b-q8/")

    def test_video_weights_from_legacy_prefix(self):
        import deploy_video

        code, r = run_script(
            deploy_video,
            [
                "--region",
                "us-west-2",
                "--dry-run",
                "--image-uri",
                "img",
                "--runtime",
                "sdcpp",
                "--video-model",
                "wan22",
                "--weights-s3-uri",
                "s3://b/h3/weights/wan22-a14b-q8/",
            ],
            deploy_session(),
        )
        self.assertEqual(code, 0, r)
        self.assertEqual((r["weights_s3_uri"], r["s3_prefix"]), ("s3://b/h3/weights/wan22-a14b-q8/", "video"))
        self.assertEqual(r["env"]["WAN_GGUF_QUANT"], "Q8_0")  # not an extension's default quant

    def test_video_avatar(self):
        import deploy_video

        for argv in (["--runtime", "avatar"], ["--video-model", "infinitetalk"]):
            code, r = run_script(
                deploy_video, ["--region", "us-west-2", "--dry-run", "--image-uri", "img", *argv], deploy_session()
            )
            self.assertEqual(code, 0, r)
            self.assertEqual((r["variant"]["runtime"], r["instance_type"]), ("avatar", "ml.g7e.4xlarge"))
            self.assertEqual(r["env"]["AVATAR_WEIGHTS_DIR"], "/opt/ml/model")

    def test_video_unknown_runtime_or_model_is_clear(self):
        import deploy_video

        for argv in (["--runtime", "nope"], ["--runtime", "sdcpp", "--video-model", "nope"]):
            code, r = run_script(
                deploy_video, ["--region", "us-west-2", "--dry-run", "--image-uri", "img", *argv], deploy_session()
            )
            self.assertEqual(code, 1)
            self.assertIn("not available", r["error"])
            self.assertIn("sagemaker/extensions/", r["error"])

    def test_video_public_defaults_without_extensions(self):
        import deploy_video

        saved = deploy_video.EXTENSIONS
        deploy_video.EXTENSIONS = []
        try:
            args, ext = deploy_video.parse_args(["--image-uri", "img"])
            self.assertIsNone(ext)
            self.assertEqual(
                (args.runtime, args.video_model, args.gguf_quant, args.instance_type),
                ("sdcpp", "wan22", "Q8_0", "ml.g7.4xlarge"),
            )
            self.assertEqual(deploy_video.runtimes(), ["sdcpp", "avatar"])
        finally:
            deploy_video.EXTENSIONS = saved

    def test_music_entry_without_extension_deploys_the_public_runtime(self):
        import deploy_music

        saved = deploy_music.EXTENSIONS
        deploy_music.EXTENSIONS = []
        try:
            code, r = run_script(
                deploy_music,
                [
                    "--region",
                    "us-west-2",
                    "--dry-run",
                    "--image-uri",
                    "img",
                    "--weights-s3-uri",
                    "s3://b/music/weights/ace-step-15/",
                ],
                deploy_session(),
            )
            self.assertEqual(code, 0, r)
            self.assertEqual((r["variant"]["runtime"], r["env"]["MUSIC_WEIGHTS_DIR"]), ("ace-step", "/opt/ml/model"))
            code, r = run_script(
                deploy_music, ["--region", "us-west-2", "--dry-run", "--runtime", "nope"], deploy_session()
            )
            self.assertEqual(code, 1)
            self.assertIn("not available", r["error"])
        finally:
            deploy_music.EXTENSIONS = saved


class ImageRunnerSourceTests(unittest.TestCase):
    def test_local_dir_used_only_for_matching_model(self):
        import os
        import tempfile

        import image_runner

        d = tempfile.mkdtemp()
        Path(d, "model_index.json").write_text("{}")
        os.environ.update({"IMAGE_LOCAL_MODEL_DIR": d, "IMAGE_LOCAL_MODEL_ID": "black-forest-labs/FLUX.2-klein-4B"})
        try:
            self.assertEqual(image_runner.model_source("black-forest-labs/FLUX.2-klein-4B"), d)
            self.assertEqual(image_runner.model_source("Tongyi-MAI/Z-Image-Turbo"), "Tongyi-MAI/Z-Image-Turbo")
        finally:
            os.environ.pop("IMAGE_LOCAL_MODEL_DIR")
            os.environ.pop("IMAGE_LOCAL_MODEL_ID")


class AdoptAndCleanupTests(unittest.TestCase):
    def test_adopt_keep_warm_workhours(self):
        import adopt_endpoint

        s = Session(
            {
                "describe_endpoint": {"EndpointStatus": "InService", "EndpointConfigName": "kiloframe-image-x"},
                "describe_endpoint_config": {
                    "AsyncInferenceConfig": {"OutputConfig": {"S3OutputPath": "s3://b/image/async/output"}},
                    "ProductionVariants": [{"InstanceType": "ml.g6.2xlarge"}],
                },
                "describe_scalable_targets": {"ScalableTargets": []},
            }
        )
        code, r = run_script(
            adopt_endpoint,
            ["--region", "us-west-2", "--endpoint-name", "kiloframe-image-x", "--keep-warm", "workhours"],
            s,
        )
        self.assertEqual(code, 0)
        self.assertEqual((r["keep_warm"], r["autoscale_to_zero"]), ("workhours", True))
        self.assertEqual(sum(1 for n in names(s.calls) if n == "put_scheduled_action"), 2)

    def test_cleanup_deletes_scheduled_actions(self):
        import cleanup

        s = Session(
            {
                "describe_endpoint": {"EndpointStatus": "InService", "EndpointConfigName": "muse-image-x"},
                "describe_endpoint_config": {"ProductionVariants": [{"ModelName": "muse-image-x"}]},
                "describe_alarms": {"MetricAlarms": []},
            }
        )
        code, r = run_script(cleanup, ["--region", "us-west-2", "--endpoint-name", "muse-image-x", "--yes"], s)
        self.assertEqual(code, 0)
        deleted = [kw["ScheduledActionName"] for n, kw in s.calls if n == "delete_scheduled_action"]
        # endpoint created before the rename: both naming variants of its warm schedules are removed
        self.assertEqual(
            deleted,
            [
                "kiloframe-muse-image-x-warm-start",
                "kiloframe-muse-image-x-warm-stop",
                "muse-muse-image-x-warm-start",
                "muse-muse-image-x-warm-stop",
            ],
        )


if __name__ == "__main__":
    unittest.main(verbosity=1)
