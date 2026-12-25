"""Unit tests for image_runner (fake diffusers), the image DLC handler, notification setup (fake boto3 clients)
and deploy helpers. No GPU, network or AWS needed.

  cd /tmp && python3 -I /path/to/sagemaker/tests/test_image.py
"""

import json
import os
import shutil
import sys
import tempfile
import threading
import types
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
for p in (ROOT / "common", ROOT / "image", ROOT / "image" / "code", ROOT / "infra"):
    sys.path.insert(0, str(p))

os.environ.update({"STUDIO_PROGRESS_INTERVAL": "0", "STUDIO_CANCEL_INTERVAL": "0"})
import studio_runtime as rt  # noqa: E402

rt.PROGRESS_INTERVAL = 0
rt.CANCEL_INTERVAL = 0
import deploy_common as dc  # noqa: E402
import image_runner  # noqa: E402
import setup_notifications as sn  # noqa: E402


def local_storage(tmp, events, cancel=None):
    return rt.LocalStorage(tmp, emit=events.append, cancel_event=cancel)


# ------------------------------------------------------------------ fake diffusers ---------------
class FakeImage:
    def __init__(self, w, h):
        self.width, self.height = w, h

    def save(self, buf, format="PNG"):
        buf.write(b"\x89PNG fake")

    def convert(self, mode):
        return self


class FakePipe:
    def __init__(self):
        self.calls = []
        self._interrupt = False

    def __call__(self, **kw):
        self.calls.append(kw)
        for i in range(kw["num_inference_steps"]):
            if self._interrupt:
                break
            kw["callback_on_step_end"](self, i, 1000 - i, {})
        n = kw.get("num_images_per_prompt", 1)
        return types.SimpleNamespace(images=[FakeImage(kw.get("width", 512), kw.get("height", 512)) for _ in range(n)])


class ImageRunnerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.events = []
        self.pipe = FakePipe()
        self.loaded = []
        image_runner._generator = lambda seed: ("gen", seed)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)
        sys.modules.pop("PIL", None)
        sys.modules.pop("PIL.Image", None)

    def loader(self, model_id, preset):
        self.loaded.append((model_id, preset["pipeline"]))
        return self.pipe

    def payload(self, **req):
        base = {
            "model_id": "Tongyi-MAI/Z-Image-Turbo",
            "prompt": "a red lantern",
            "width": 1024,
            "height": 768,
            "seed": 7,
            "num_images": 2,
        }
        base.update(req)
        return {"task_id": "t-img", "model": "image", "request": base}

    def test_generate_two_images(self):
        res = image_runner.run_job(self.payload(), local_storage(self.tmp, self.events), loader=self.loader)
        self.assertEqual(res["status"], "succeeded", res["error"])
        self.assertEqual(len(res["images"]), 2)
        self.assertTrue(all(Path(i["path"]).is_file() for i in res["images"]))
        self.assertEqual(res["images"][0]["width"], 1024)
        self.assertEqual(self.loaded, [("Tongyi-MAI/Z-Image-Turbo", "ZImagePipeline")])
        call = self.pipe.calls[0]
        self.assertEqual(call["num_inference_steps"], 9)  # preset default
        self.assertEqual(call["guidance_scale"], 0.0)
        stages = [e["stage"] for e in self.events]
        for s in ("loading", "denoising", "uploading", "done"):
            self.assertIn(s, stages)
        prog = [e["progress"] for e in self.events]
        self.assertEqual(prog, sorted(prog))
        self.assertEqual(self.events[-1]["model"], "image")

    def test_negative_prompt_only_where_the_pipeline_takes_it(self):
        # FakePipe takes **kw: the negative prompt is passed
        res = image_runner.run_job(
            self.payload(negative_prompt="blurry"), local_storage(self.tmp, self.events), loader=self.loader
        )
        self.assertEqual(res["status"], "succeeded", res["error"])
        self.assertEqual(self.pipe.calls[0]["negative_prompt"], "blurry")

        # A pipeline without the argument (Flux2KleinPipeline): dropped, the image is still made
        class NoNegative(FakePipe):
            def __call__(
                self,
                prompt,
                width=512,
                height=512,
                num_inference_steps=4,
                num_images_per_prompt=1,
                generator=None,
                guidance_scale=None,
                image=None,
                callback_on_step_end=None,
            ):
                return FakePipe.__call__(
                    self,
                    prompt=prompt,
                    width=width,
                    height=height,
                    num_inference_steps=num_inference_steps,
                    num_images_per_prompt=num_images_per_prompt,
                    callback_on_step_end=callback_on_step_end,
                )

        self.pipe = NoNegative()
        res = image_runner.run_job(
            self.payload(model_id="black-forest-labs/FLUX.2-klein-4B", negative_prompt="blurry"),
            local_storage(self.tmp, self.events),
            loader=self.loader,
        )
        self.assertEqual(res["status"], "succeeded", res["error"])
        self.assertNotIn("negative_prompt", self.pipe.calls[0])

    def test_cancel_interrupts(self):
        cancel = threading.Event()
        storage = local_storage(self.tmp, self.events, cancel)
        orig = storage.put_progress

        def put(doc):
            orig(doc)
            if doc.get("stage") == "denoising" and doc.get("completed", 0) >= 2:
                cancel.set()

        storage.put_progress = put
        res = image_runner.run_job(self.payload(steps=20), storage, loader=self.loader)
        self.assertEqual(res["status"], "cancelled")
        self.assertTrue(self.pipe._interrupt)

    def test_invalid_size(self):
        res = image_runner.run_job(self.payload(width=1000), local_storage(self.tmp, self.events), loader=self.loader)
        self.assertEqual(res["status"], "failed")
        self.assertIn("multiples of 16", res["error"])

    def test_fetch_uri_accepts_only_s3_and_data_by_default(self):
        import studio_runtime as rt

        os.environ.pop("STUDIO_ALLOW_LOCAL_INPUTS", None)
        with tempfile.TemporaryDirectory() as d:
            secret = Path(d) / "secret.txt"
            secret.write_text("x")
            for uri in (
                str(secret),
                secret.as_uri(),
                "/proc/self/environ",
                "http://169.254.170.2/v2/credentials",
                "https://example.com/a.png",
            ):
                with self.assertRaises(ValueError, msg=uri):
                    rt.fetch_uri(uri, d)
            self.assertTrue(Path(rt.fetch_uri("data:text/plain;base64,aGk=", d)).read_bytes() == b"hi")

            class S3:
                def download_file(self, bucket, key, path):
                    Path(path).write_bytes(f"{bucket}/{key}".encode())

            self.assertEqual(Path(rt.fetch_uri("s3://b/k/in.png", d, S3())).read_bytes(), b"b/k/in.png")

    def test_edit_mode(self):
        pil = types.ModuleType("PIL")
        pil_image = types.ModuleType("PIL.Image")
        pil_image.open = lambda path: FakeImage(640, 480)
        pil.Image = pil_image
        sys.modules["PIL"], sys.modules["PIL.Image"] = pil, pil_image
        src = Path(self.tmp) / "src.png"
        src.write_bytes(b"png")
        os.environ["STUDIO_ALLOW_LOCAL_INPUTS"] = "1"  # local file input: development mode only
        self.addCleanup(os.environ.pop, "STUDIO_ALLOW_LOCAL_INPUTS", None)
        res = image_runner.run_job(
            self.payload(
                model_id="example/edit-model",
                pipeline={"pipeline": "ExamplePipeline", "steps": 40},
                image=src.as_uri(),
                num_images=1,
            ),
            local_storage(self.tmp + "/out", self.events),
            loader=self.loader,
        )
        self.assertEqual(res["status"], "succeeded", res["error"])
        self.assertEqual(res["mode"], "edit")
        call = self.pipe.calls[0]
        self.assertNotIn("width", call)
        self.assertEqual(call["num_inference_steps"], 40)
        self.assertNotIn("guidance_scale", call)

    def test_handler_missing_bucket(self):
        import inference as image_inference

        res = image_inference.predict_fn({"task_id": "x", "request": {"prompt": "p"}}, None)
        self.assertEqual(res["status"], "failed")
        self.assertEqual(res["model"], "image")
        os.environ["IMAGE_PRELOAD"] = "0"
        self.assertEqual(image_inference.model_fn("/opt/ml/model")["default_model"], image_runner.DEFAULT_MODEL)


# ------------------------------------------------------------------ notifications / deploy -------
class FakeClientError(Exception):
    def __init__(self, code, msg=""):
        super().__init__(msg or code)
        self.response = {"Error": {"Code": code, "Message": msg or code}}


class FakeSNS:
    def get_topic_attributes(self, TopicArn):
        if TopicArn not in self.topics:
            raise FakeClientError("NotFound")
        return {"Attributes": {}}

    def __init__(self):
        self.topics, self.subs, self.attrs = set(), [], []

    def create_topic(self, Name):
        arn = f"arn:aws:sns:us-west-2:123456789012:{Name}"
        self.topics.add(arn)
        return {"TopicArn": arn}

    def list_subscriptions_by_topic(self, TopicArn, NextToken=None):
        return {"Subscriptions": [s for s in self.subs if s["TopicArn"] == TopicArn]}

    def subscribe(self, TopicArn, Protocol, Endpoint, Attributes, ReturnSubscriptionArn):
        arn = f"{TopicArn}:sub{len(self.subs)}"
        self.subs.append(
            {
                "TopicArn": TopicArn,
                "Protocol": Protocol,
                "Endpoint": Endpoint,
                "SubscriptionArn": arn,
                "Attributes": Attributes,
            }
        )
        return {"SubscriptionArn": arn}

    def set_subscription_attributes(self, **kw):
        self.attrs.append(kw)


class FakeSQS:
    def __init__(self):
        self.attributes = {}

    def get_queue_url(self, QueueName):
        if not getattr(self, "created", None):
            raise FakeClientError("AWS.SimpleQueueService.NonExistentQueue")
        return {"QueueUrl": f"https://sqs.us-west-2.amazonaws.com/123456789012/{QueueName}"}

    def create_queue(self, QueueName, Attributes):
        self.created = (QueueName, Attributes)
        return {"QueueUrl": f"https://sqs.us-west-2.amazonaws.com/123456789012/{QueueName}"}

    def get_queue_attributes(self, QueueUrl, AttributeNames):
        return {"Attributes": {"QueueArn": "arn:aws:sqs:us-west-2:123456789012:studio-notifications"}}

    def set_queue_attributes(self, QueueUrl, Attributes):
        self.attributes.update(Attributes)


class FakeSession:
    region_name = "us-west-2"

    def __init__(self):
        self.sns, self.sqs = FakeSNS(), FakeSQS()

    def client(self, name):
        sts = types.SimpleNamespace(get_caller_identity=lambda: {"Account": "123456789012"})
        return {"sns": self.sns, "sqs": self.sqs, "sts": sts}[name]


class NotificationTests(unittest.TestCase):
    def test_setup_is_idempotent_and_scoped(self):
        s = FakeSession()
        out = sn.setup(s, "studio", email="me@example.com")
        again = sn.setup(s, "studio", email="me@example.com")
        self.assertEqual(out["queue_url"], again["queue_url"])
        self.assertEqual(
            set(out),
            {
                "success_topic_arn",
                "error_topic_arn",
                "queue_url",
                "queue_arn",
                "region",
                "name_prefix",
                "email",
                "email_note",
                "created",
                "reused",
            },
        )
        self.assertEqual(len(out["created"]), 3)
        self.assertEqual(again["created"], [])
        self.assertEqual(len(again["reused"]), 3)
        sqs_subs = [x for x in s.sns.subs if x["Protocol"] == "sqs"]
        self.assertEqual(len(sqs_subs), 2)  # reused on re-run
        self.assertTrue(all(x["Attributes"] == {"RawMessageDelivery": "true"} for x in sqs_subs))
        self.assertEqual(len([x for x in s.sns.subs if x["Protocol"] == "email"]), 2)
        policy = json.loads(s.sqs.attributes["Policy"])
        stmt = policy["Statement"][0]
        self.assertEqual(stmt["Principal"], {"Service": "sns.amazonaws.com"})
        self.assertEqual(
            sorted(stmt["Condition"]["ArnEquals"]["aws:SourceArn"]),
            sorted([out["success_topic_arn"], out["error_topic_arn"]]),
        )
        self.assertEqual(s.sqs.created[1]["SqsManagedSseEnabled"], "true")

    def test_notification_config(self):
        args = types.SimpleNamespace(
            success_topic_arn="arn:s", error_topic_arn="arn:e", include_inference_response=True
        )
        cfg = dc.notification_config(args)
        self.assertEqual(cfg["SuccessTopic"], "arn:s")
        self.assertEqual(cfg["IncludeInferenceResponseIn"], ["SUCCESS_NOTIFICATION_TOPIC", "ERROR_NOTIFICATION_TOPIC"])
        none = types.SimpleNamespace(success_topic_arn=None, error_topic_arn=None, include_inference_response=True)
        self.assertIsNone(dc.notification_config(none))
        out = dc.async_output_config("b", "video", cfg)
        self.assertEqual(out["S3OutputPath"], "s3://b/video/async/output")
        self.assertEqual(out["S3FailurePath"], "s3://b/video/async/failure")


if __name__ == "__main__":
    unittest.main(verbosity=1)
