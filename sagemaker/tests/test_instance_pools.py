"""SageMaker instance pools: --fallback-instance-types -> InstancePools in the endpoint config (no AWS calls)."""

import argparse
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
for p in (ROOT / "common", ROOT):
    sys.path.insert(0, str(p))
import deploy_common as dc  # noqa: E402


class FakeSM:
    def __init__(self):
        self.configs = []

    def create_endpoint_config(self, **kw):
        self.configs.append(kw)

    def create_endpoint(self, **kw):
        pass


def args_for(*argv, default="ml.g7e.2xlarge"):
    p = argparse.ArgumentParser()
    dc.add_common_args(p, default_instance=default, default_prefix="music")
    return p.parse_args(list(argv))


def make_config(instance_type, fallbacks, volume=None):
    sm = FakeSM()
    dc._create_config_and_endpoint(
        None,
        sm,
        name="kiloframe-music-x",
        tags=[],
        instance_type=instance_type,
        instance_count=1,
        startup_timeout=600,
        download_timeout=600,
        volume_size_gb=volume,
        has_model_data=True,
        bucket="b",
        prefix="music",
        notification=None,
        wait=False,
        autoscale=False,
        max_capacity=1,
        tag="t",
        created=[],
        fallbacks=fallbacks,
        provision_timeout=1200,
    )
    return sm.configs[0]["ProductionVariants"][0]


class InstancePoolTests(unittest.TestCase):
    def test_fallback_types_parsing(self):
        a = args_for("--fallback-instance-types", "ml.g7e.4xlarge, ml.g7e.8xlarge,ml.g7e.2xlarge,ml.g7e.4xlarge")
        self.assertEqual(dc.fallback_types(a), ["ml.g7e.4xlarge", "ml.g7e.8xlarge"])  # primary and duplicates dropped
        self.assertEqual(dc.fallback_types(args_for()), [])
        with self.assertRaises(ValueError):
            dc.fallback_types(
                args_for(
                    "--fallback-instance-types", "ml.g6.xlarge,ml.g6.2xlarge,ml.g5.xlarge,ml.g5.2xlarge,ml.g6e.xlarge"
                )
            )
        with self.assertRaises(ValueError):
            dc.fallback_types(args_for("--fallback-instance-types", "g7e.4xlarge;rm"))

    def test_single_type_keeps_instance_type(self):
        v = make_config("ml.g7.2xlarge", [])
        self.assertEqual(v["InstanceType"], "ml.g7.2xlarge")
        self.assertNotIn("InstancePools", v)
        self.assertNotIn("VariantInstanceProvisionTimeoutInSeconds", v)

    def test_pools_in_priority_order(self):
        v = make_config("ml.g7e.2xlarge", ["ml.g7e.4xlarge", "ml.g7e.8xlarge"])
        self.assertNotIn("InstanceType", v)  # InstanceType and InstancePools are mutually exclusive
        self.assertEqual(
            v["InstancePools"],
            [
                {"InstanceType": "ml.g7e.2xlarge", "Priority": 1},
                {"InstanceType": "ml.g7e.4xlarge", "Priority": 2},
                {"InstanceType": "ml.g7e.8xlarge", "Priority": 3},
            ],
        )
        self.assertEqual(v["VariantInstanceProvisionTimeoutInSeconds"], 1200)

    def test_timeout_clamped(self):
        self.assertEqual(
            dc.instance_variant("ml.g7.2xlarge", ["ml.g6.2xlarge"], 10)["VariantInstanceProvisionTimeoutInSeconds"], 300
        )
        self.assertEqual(
            dc.instance_variant("ml.g7.2xlarge", ["ml.g6.2xlarge"], 9999)["VariantInstanceProvisionTimeoutInSeconds"],
            3600,
        )

    def test_volume_dropped_when_a_pool_is_nvme_only(self):
        self.assertNotIn("VolumeSizeInGB", make_config("ml.g6.2xlarge", ["ml.g7.2xlarge"], volume=200))
        self.assertEqual(make_config("ml.g6.2xlarge", ["ml.g6.xlarge"], volume=200)["VolumeSizeInGB"], 200)

    def test_scripts_pass_fallbacks(self):
        for rel in (
            "image/deploy_image.py",
            "video/deploy_video.py",
            "music/deploy_music.py",
            "extensions/yue2/deploy_yue2.py",
        ):
            src = (ROOT / rel).read_text()
            self.assertIn("fallback_instance_types=fallbacks", src, rel)
            self.assertIn("instance_pools=[args.instance_type, *fallbacks]", src, rel)


if __name__ == "__main__":
    unittest.main()
