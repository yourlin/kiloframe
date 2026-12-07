"""Quantization variants: image (bf16/fp8/int8/nf4 via diffusers PipelineQuantizationConfig).

Fake torch / diffusers modules only — no GPU, network or AWS.
"""

import os
import sys
import types
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
for p in (ROOT / "common", ROOT / "image", ROOT, HERE):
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
fake_diffusers.ExamplePipeline = FakePipe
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

import image_runner  # noqa: E402


class ImageQuantTests(unittest.TestCase):
    def setUp(self):
        FakeCuda.available, FakeCuda.capability = True, (8, 9)
        FakePipe.loads.clear()
        image_runner._PIPES.clear()
        FakePipe.components = {"transformer": 1, "text_encoder": 1, "vae": 1, "_class_name": "X"}

    def cfg(self, quant, comps=("transformer", "text_encoder", "vae")):
        return image_runner.build_quant_config(
            quant, fake_torch, fake_diffusers, list(comps), transformers=fake_transformers, ao=FakeAO
        )

    def test_bf16_has_no_config(self):
        self.assertIsNone(self.cfg("bf16"))

    def test_mode_mapping(self):
        c = self.cfg("fp8")
        self.assertEqual(c.components_to_quantize, ["transformer", "text_encoder"])
        t, te = c.quant_mapping["transformer"], c.quant_mapping["text_encoder"]
        self.assertEqual((t.lib, t.kind, te.lib, te.kind), ("diffusers", "torchao", "transformers", "torchao"))
        self.assertEqual(
            (t.args[0].name, t.args[0].weight_dtype), ("fp8wo", "e4m3-dtype")
        )  # an AOBaseConfig object, not a string
        c = self.cfg("int8")
        self.assertEqual(c.quant_mapping["transformer"].args[0].name, "int8wo")
        c = self.cfg("nf4")
        b = c.quant_mapping["text_encoder"]
        self.assertEqual((b.lib, b.kind), ("transformers", "bnb"))
        self.assertEqual(
            b.kwargs, {"load_in_4bit": True, "bnb_4bit_quant_type": "nf4", "bnb_4bit_compute_dtype": "bf16-dtype"}
        )

    def test_skips_missing_components(self):
        self.assertEqual(self.cfg("int8", ("transformer", "vae")).components_to_quantize, ["transformer"])
        with self.assertRaises(ValueError):
            self.cfg("int8", ("unet", "vae"))

    def test_fp8_capability_check(self):
        FakeCuda.capability = (8, 6)  # A10G
        with self.assertRaisesRegex(RuntimeError, "8.9"):
            self.cfg("fp8")
        FakeCuda.available = False
        with self.assertRaisesRegex(RuntimeError, "CUDA"):
            self.cfg("fp8")
        self.assertIsNotNone(self.cfg("int8"))  # int8 has no capability requirement

    def test_invalid_quant(self):
        with self.assertRaises(ValueError):
            image_runner.normalize_quant("q2")
        self.assertEqual(image_runner.normalize_quant("none"), "bf16")

    def test_cache_key_includes_quant(self):
        preset = image_runner.preset_for("example/model", {"pipeline": "ExamplePipeline"})
        a = image_runner.load_pipeline("example/model", preset, "int8")
        self.assertIs(image_runner.load_pipeline("example/model", preset, "int8"), a)
        self.assertEqual(len(FakePipe.loads), 1)
        self.assertIsInstance(FakePipe.loads[0][1]["quantization_config"], PQC)
        b = image_runner.load_pipeline("example/model", preset, "bf16")
        self.assertIsNot(a, b)
        self.assertEqual(len(FakePipe.loads), 2)
        self.assertNotIn("quantization_config", FakePipe.loads[1][1])
        self.assertEqual(list(image_runner._PIPES), [("example/model", "bf16")])  # one resident pipeline

    def test_validate_reports_quant(self):
        r = image_runner.validate({"task_id": "t", "request": {"prompt": "x", "quant": "nf4"}})
        self.assertEqual(r["quant"], "nf4")
        r = image_runner.validate({"task_id": "t", "request": {"prompt": "x"}})
        self.assertEqual(r["quant"], image_runner.DEFAULT_QUANT)


class DeployVariantTests(unittest.TestCase):
    """--quant / --quantization end up in the Model environment and MUSE_RESULT.variant."""

    def setUp(self):
        import deploy_image
        import test_oneclick as oc

        self.oc, self.di = oc, deploy_image
        self._tar = deploy_image.build_model_tar
        deploy_image.build_model_tar = lambda: b"tar"
        os.environ.pop("HF_TOKEN", None)

    def tearDown(self):
        self.di.build_model_tar = self._tar

    def world(self):
        w = self.oc.World()
        w.roles["KiloframeSageMakerRole"] = {"Arn": f"arn:aws:iam::{self.oc.ACCOUNT}:role/KiloframeSageMakerRole"}
        return w

    def env_of(self, w, name):
        m = w.models[name]
        return (m.get("PrimaryContainer") or m.get("Containers", [{}])[0]).get("Environment", {})

    def test_image_quant(self):
        w = self.world()
        code, lines, err = self.oc.run_script(
            self.di.main, ["--region", self.oc.REGION, "--quant", "nf4", "--instance-type", "ml.g5.2xlarge"], w
        )
        self.assertEqual(code, 0, err)
        r = self.oc.parse(lines)
        self.assertEqual(r["variant"], {"quant": "nf4", "model_id": "Tongyi-MAI/Z-Image-Turbo"})
        self.assertEqual(self.env_of(w, r["endpoint_name"])["IMAGE_QUANT"], "nf4")

    def test_image_fp8_warns_on_ampere(self):
        w = self.world()
        code, lines, err = self.oc.run_script(
            self.di.main,
            ["--region", self.oc.REGION, "--quant", "fp8", "--instance-type", "ml.g5.2xlarge", "--dry-run"],
            w,
        )
        self.assertEqual(code, 0, err)
        self.assertIn("fp8 needs compute capability", err)
        self.assertEqual(self.oc.parse(lines)["variant"]["quant"], "fp8")

    def test_invalid_quant_rejected(self):
        code, lines, _ = self.oc.run_script(self.di.main, ["--region", self.oc.REGION, "--quant", "q2"], self.world())
        self.assertEqual(code, 1)
        self.assertTrue(lines[-1].startswith("MUSE_ERROR "))


if __name__ == "__main__":
    unittest.main()
