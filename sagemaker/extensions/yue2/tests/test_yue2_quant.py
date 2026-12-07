"""YuE2 quantization variants (none/fp8): runner env + deploy_yue2.py Model environment.

Fake torch / yue2 modules only — no GPU, network or AWS.

  cd /tmp && python3 -I /path/to/sagemaker/extensions/yue2/tests/test_yue2_quant.py
"""

import os
import sys
import types
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXT = HERE.parent  # sagemaker/extensions/yue2
ROOT = HERE.parents[2]  # sagemaker/
for p in (ROOT / "common", EXT / "code", EXT, ROOT / "tests"):
    sys.path.insert(0, str(p))


# ---------------------------------------------------------------- fakes ----------------------------------------------
class FakeCuda:
    available = True
    capability = (8, 9)

    @classmethod
    def is_available(cls):
        return cls.available

    @classmethod
    def get_device_capability(cls):
        return cls.capability

    @staticmethod
    def empty_cache():
        pass


fake_torch = types.ModuleType("torch")
fake_torch.bfloat16 = "bf16-dtype"
fake_torch.float8_e4m3fn = "e4m3-dtype"
fake_torch.cuda = FakeCuda


class PQC:
    def __init__(self, quant_mapping):
        self.quant_mapping = quant_mapping
        self.components_to_quantize = list(quant_mapping)


def _cfg_cls(lib, kind):
    class C:
        def __init__(self, *a, **kw):
            self.lib, self.kind, self.args, self.kwargs = lib, kind, a, kw

    return C


class FakeAO:
    class Float8WeightOnlyConfig:
        def __init__(self, weight_dtype=None):
            self.name, self.weight_dtype = "fp8wo", weight_dtype

    class Int8WeightOnlyConfig:
        def __init__(self):
            self.name = "int8wo"


fake_transformers = types.ModuleType("transformers")
fake_transformers.TorchAoConfig = _cfg_cls("transformers", "torchao")
fake_transformers.BitsAndBytesConfig = _cfg_cls("transformers", "bnb")


class FakePipe:
    loads = []
    components = {
        "transformer": 1,
        "text_encoder": 1,
        "vae": 1,
        "scheduler": 1,
        "_class_name": "X",
        "_diffusers_version": "0",
    }

    @classmethod
    def from_pretrained(cls, model_id, **kw):
        cls.loads.append((model_id, kw))
        return cls()

    @classmethod
    def load_config(cls, model_id, **kw):
        return dict(cls.components)

    def to(self, device):
        return self

    def enable_model_cpu_offload(self):
        pass


fake_diffusers = types.ModuleType("diffusers")
fake_diffusers.DiffusionPipeline = FakePipe
fake_diffusers.QwenImage21Pipeline = FakePipe
fake_quantizers = types.ModuleType("diffusers.quantizers")
fake_quantizers.PipelineQuantizationConfig = PQC
fake_diffusers.quantizers = fake_quantizers
fake_diffusers.TorchAoConfig = _cfg_cls("diffusers", "torchao")
fake_diffusers.BitsAndBytesConfig = _cfg_cls("diffusers", "bnb")
fake_torchao = types.ModuleType("torchao")
fake_torchao_q = types.ModuleType("torchao.quantization")
fake_torchao_q.Float8WeightOnlyConfig, fake_torchao_q.Int8WeightOnlyConfig = (
    FakeAO.Float8WeightOnlyConfig,
    FakeAO.Int8WeightOnlyConfig,
)
fake_torchao.quantization = fake_torchao_q
sys.modules.update(
    {
        "torch": fake_torch,
        "diffusers": fake_diffusers,
        "diffusers.quantizers": fake_quantizers,
        "transformers": fake_transformers,
        "torchao": fake_torchao,
        "torchao.quantization": fake_torchao_q,
    }
)

import yue2_runner  # noqa: E402


class YuE2QuantTests(unittest.TestCase):
    def setUp(self):
        self._env = {k: os.environ.get(k) for k in ("YUE2_QUANTIZATION", "YUE2_MEMORY_BUDGET_GIB")}
        FakeCuda.available, FakeCuda.capability = True, (8, 9)

    def tearDown(self):
        for k, v in self._env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        sys.modules.pop("yue2", None)

    def test_env_passthrough(self):
        os.environ["YUE2_QUANTIZATION"] = "fp8"
        os.environ["YUE2_MEMORY_BUDGET_GIB"] = "12"
        kw = yue2_runner.pipeline_kwargs()
        self.assertEqual(kw["quantization"], "fp8")
        self.assertEqual(kw["memory_budget_gib"], 12.0)
        os.environ.pop("YUE2_QUANTIZATION")
        self.assertEqual(yue2_runner.pipeline_kwargs()["quantization"], "none")

    def test_invalid(self):
        os.environ["YUE2_QUANTIZATION"] = "int4"
        with self.assertRaises(ValueError):
            yue2_runner.pipeline_kwargs()

    def test_load_passes_quantization_and_checks_capability(self):
        calls = []
        fake = types.ModuleType("yue2")
        fake.YuE2Pipeline = type(
            "P", (), {"from_pretrained": classmethod(lambda cls, m, **kw: calls.append((m, kw)) or "pipe")}
        )
        sys.modules["yue2"] = fake
        os.environ["YUE2_QUANTIZATION"] = "fp8"
        self.assertEqual(yue2_runner.load_pipeline(), "pipe")
        self.assertEqual(calls[0][1]["quantization"], "fp8")
        FakeCuda.capability = (8, 6)
        with self.assertRaisesRegex(RuntimeError, "8.9"):
            yue2_runner.load_pipeline()


class DeployVariantTests(unittest.TestCase):
    """--quantization ends up in the Model environment and MUSE_RESULT.variant."""

    def setUp(self):
        import deploy_yue2
        import test_oneclick as oc

        self.oc, self.yd = oc, deploy_yue2
        self._tar, self._img = deploy_yue2.build_model_tar, deploy_yue2.default_image_uri
        deploy_yue2.build_model_tar = lambda: b"tar"
        os.environ.pop("HF_TOKEN", None)

    def tearDown(self):
        self.yd.build_model_tar, self.yd.default_image_uri = self._tar, self._img

    def world(self):
        w = self.oc.World()
        w.roles["KiloframeSageMakerRole"] = {"Arn": f"arn:aws:iam::{self.oc.ACCOUNT}:role/KiloframeSageMakerRole"}
        return w

    def env_of(self, w, name):
        m = w.models[name]
        return (m.get("PrimaryContainer") or m.get("Containers", [{}])[0]).get("Environment", {})

    def test_yue2_quantization(self):
        w = self.world()
        self.yd.default_image_uri = lambda region: "img"
        code, lines, err = self.oc.run_script(
            self.yd.main,
            [
                "--region",
                self.oc.REGION,
                "--quantization",
                "fp8",
                "--memory-budget-gib",
                "12",
                "--instance-type",
                "ml.g7.2xlarge",
            ],
            w,
        )
        self.assertEqual(code, 0, err)
        r = self.oc.parse(lines)
        self.assertEqual(r["variant"]["quant"], "fp8")
        env = self.env_of(w, r["endpoint_name"])
        self.assertEqual((env["YUE2_QUANTIZATION"], env["YUE2_MEMORY_BUDGET_GIB"]), ("fp8", "12"))


if __name__ == "__main__":
    unittest.main()
