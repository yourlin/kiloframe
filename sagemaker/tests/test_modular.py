"""a ModularPipeline model (diffusers ModularPipeline) loading path, with fake torch/diffusers/torchao."""

import sys
import types
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
for p in (HERE.parent / "common", HERE.parent / "image", HERE):
    sys.path.insert(0, str(p))


class FakeCuda:
    capability = (8, 9)
    is_available = staticmethod(lambda: True)
    get_device_capability = classmethod(lambda cls: cls.capability)
    empty_cache = staticmethod(lambda: None)


fake_torch = types.ModuleType("torch")
fake_torch.bfloat16 = "bf16"
fake_torch.cuda = FakeCuda


class Gen:
    def __init__(self, device):
        self.seed = None

    def manual_seed(self, s):
        self.seed = s
        return self


fake_torch.Generator = Gen


class FakeModular:
    created, calls = [], []

    def __init__(self):
        self.transformer, self.text_encoder, self.loaded = object(), object(), None

    @classmethod
    def from_pretrained(cls, model_id, **kw):
        cls.created.append((model_id, kw))
        return cls()

    def load_components(self, dtype):
        self.loaded = dtype

    def to(self, device):
        return self

    def __call__(self, **kw):
        FakeModular.calls.append(kw)
        return [f"img-seed{kw['generator'].seed}"]


fake_diffusers = types.ModuleType("diffusers")
fake_diffusers.ModularPipeline = FakeModular
quantized = []
fake_torchao = types.ModuleType("torchao")
fake_tq = types.ModuleType("torchao.quantization")
fake_tq.quantize_ = lambda mod, cfg: quantized.append((mod, type(cfg).__name__))
fake_tq.Float8WeightOnlyConfig = type("Float8WeightOnlyConfig", (), {})
fake_tq.Int8WeightOnlyConfig = type("Int8WeightOnlyConfig", (), {})
sys.modules.update(
    {"torch": fake_torch, "diffusers": fake_diffusers, "torchao": fake_torchao, "torchao.quantization": fake_tq}
)

import image_runner  # noqa: E402

PRESET = image_runner.preset_for("example/modular-model", {"pipeline": "ModularPipeline", "modular": True, "steps": 16})


class Reporter:
    def __init__(self):
        self.fractions = []

    def set_fraction(self, f, message=""):
        self.fractions.append(f)

    def cancelled(self):
        return False


class ModularPipelineTests(unittest.TestCase):
    def setUp(self):
        image_runner._PIPES.clear()
        quantized.clear()
        FakeModular.calls.clear()

    def test_preset(self):
        self.assertTrue(PRESET["modular"])
        self.assertEqual(PRESET["steps"], 16)
        self.assertIsNone(PRESET["guidance_scale"])

    def test_bf16_loads_components_without_quantization(self):
        pipe = image_runner.load_pipeline("example/modular-model", PRESET, "bf16")
        self.assertEqual(pipe.loaded, "bf16")
        self.assertEqual(quantized, [])

    def test_fp8_quantizes_transformer_and_text_encoder(self):
        image_runner.load_pipeline("example/modular-model", PRESET, "fp8")
        self.assertEqual([n for _, n in quantized], ["Float8WeightOnlyConfig", "Float8WeightOnlyConfig"])

    def test_fp8_requires_ada(self):
        FakeCuda.capability = (8, 6)
        try:
            with self.assertRaisesRegex(RuntimeError, "compute capability"):
                image_runner.load_pipeline("example/modular-model", PRESET, "fp8")
        finally:
            FakeCuda.capability = (8, 9)

    def test_nf4_rejected(self):
        with self.assertRaises(ValueError):
            image_runner.load_pipeline("example/modular-model", PRESET, "nf4")

    def test_run_modular_generates_n_images_with_incrementing_seeds(self):
        pipe = image_runner.load_pipeline("example/modular-model", PRESET, "bf16")
        r = {"steps": 16, "num_images": 2, "seed": 7, "height": 1024, "width": 1024}
        imgs = image_runner._run_modular(pipe, r, {"prompt": "a bison"}, Reporter())
        self.assertEqual(imgs, ["img-seed7", "img-seed8"])
        self.assertEqual(FakeModular.calls[0]["output"], "images")
        self.assertEqual(FakeModular.calls[0]["num_inference_steps"], 16)
        self.assertEqual((FakeModular.calls[0]["height"], FakeModular.calls[0]["width"]), (1024, 1024))

    def test_edit_passes_image_without_size(self):
        pipe = image_runner.load_pipeline("example/modular-model", PRESET, "bf16")
        r = {"steps": 16, "num_images": 1, "seed": 1, "height": 1024, "width": 1024}
        image_runner._run_modular(pipe, r, {"prompt": "night", "image": "SRC"}, Reporter())
        self.assertEqual(FakeModular.calls[0]["image"], "SRC")
        self.assertNotIn("height", FakeModular.calls[0])


if __name__ == "__main__":
    unittest.main(verbosity=1)
