"""Speech (Qwen3-TTS / Qwen3-ASR) validation, subtitle grouping, worker wiring; cutout validation (no torch needed)."""

import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
for p in (ROOT / "video" / "sdcpp", ROOT / "image", ROOT / "common", ROOT / "infra", ROOT):
    sys.path.insert(0, str(p))
import cosy  # noqa: E402
import cutout  # noqa: E402
import speech  # noqa: E402


class SpeechTests(unittest.TestCase):
    def test_validate_tts(self):
        self.assertEqual(
            speech.validate_tts({"text": " 你好 "}), {"text": "你好", "voice": "Vivian", "speed": 1.0, "instruct": ""}
        )
        self.assertEqual(speech.validate_tts({"text": "x", "voice": "Dylan", "instruct": "温柔"})["voice"], "Dylan")
        for bad in ({"text": ""}, {"text": "x", "voice": "zf_001"}, {"text": "x", "speed": 3}, {"text": "x" * 5000}):
            with self.assertRaises(ValueError, msg=bad):
                speech.validate_tts(bad)

    def test_validate_asr(self):
        self.assertEqual(
            speech.validate_asr({"input": {"uri": "s3://b/a.wav"}}), {"uri": "s3://b/a.wav", "language": None}
        )
        self.assertEqual(speech.validate_asr({"input": {"uri": "x"}, "language": "zh"})["language"], "zh")
        for bad in ({"input": {}}, {"input": {"uri": "x"}, "language": "klingon"}):
            with self.assertRaises(ValueError):
                speech.validate_asr(bad)

    def test_group_segments_breaks_on_punctuation_pause_and_length(self):
        text = "今天天气很好。我们去公园吧！"
        units = [{"text": c, "start": i * 0.2, "end": i * 0.2 + 0.18} for i, c in enumerate("今天天气很好我们去公园吧")]
        segs = speech.group_segments(text, units)
        self.assertEqual([s["text"] for s in segs], ["今天天气很好", "我们去公园吧"])
        self.assertAlmostEqual(segs[1]["start"], 1.2)
        # a long pause splits even without punctuation
        units2 = [{"text": "你好", "start": 0, "end": 0.5}, {"text": "世界", "start": 3.0, "end": 3.5}]
        self.assertEqual(len(speech.group_segments("你好世界", units2)), 2)
        # long lines wrap
        long_units = [{"text": "字", "start": i * 0.1, "end": i * 0.1 + 0.1} for i in range(40)]
        self.assertTrue(all(len(s["text"]) <= speech.LINE_CHARS for s in speech.group_segments("字" * 40, long_units)))
        # English words keep spaces
        en = speech.group_segments(
            "Hello world.", [{"text": "Hello", "start": 0, "end": 0.4}, {"text": "world", "start": 0.45, "end": 0.9}]
        )
        self.assertEqual(en[0]["text"], "Hello world")

    def test_srt(self):
        srt = speech.to_srt(
            [{"start": 0, "end": 1.5, "text": "你好"}, {"start": 61.25, "end": 3725.001, "text": " 再见 "}]
        )
        self.assertIn("1\n00:00:00,000 --> 00:00:01,500\n你好\n", srt)
        self.assertIn("00:01:01,250 --> 01:02:05,001\n再见", srt)

    def test_split_paragraphs(self):
        parts = speech.split_paragraphs("第一句。第二句！\n\n" + "很长的一句话" * 50 + "。结尾。")
        self.assertEqual(parts[0], "第一句。第二句！")
        self.assertTrue(all(len(p) <= 320 for p in parts))

    def test_wiring(self):
        serve = (ROOT / "video" / "sdcpp" / "serve.py").read_text()
        self.assertIn('(["tts", "asr"] if "speech" in _EXTRAS else [])', serve)
        self.assertIn("result = run_speech(payload)", serve)
        self.assertIn('def __init__(self, venv="/opt/venv-speech"', serve)
        df = (ROOT / "video" / "sdcpp" / "Dockerfile").read_text()
        self.assertIn(",speech,", df)
        self.assertIn('--no-deps "qwen-tts==0.1.1" "qwen-asr==0.0.6"', df)
        self.assertIn('"transformers==4.57.6"', df)
        self.assertIn("zz_shared_torch.pth", df)
        self.assertRegex(df, r"COPY [^\n]*video/sdcpp/speech_worker\.py[^\n]* /opt/program/")
        for line in df.splitlines():  # no vLLM / gradio / GPL espeak in the speech venv
            if "venv-speech/bin/pip install" in line:
                for bad in ("vllm", "gradio", "espeak", "phonemizer"):
                    self.assertNotIn(bad, line)
        for rev in (speech.TTS_REV, speech.ASR_REV, speech.ALIGN_REV):
            self.assertEqual(len(rev), 40)


class CloneTests(unittest.TestCase):
    def test_qwen_clone_validation(self):
        r = speech.validate_tts(
            {"engine": "qwen-clone", "text": "你好", "ref": {"uri": "s3://b/v.wav", "text": "样本"}}
        )
        self.assertTrue(r["clone"])
        self.assertEqual((r["ref_uri"], r["ref_text"]), ("s3://b/v.wav", "样本"))
        with self.assertRaises(ValueError):
            speech.validate_tts({"engine": "qwen-clone", "text": "你好", "ref": {"uri": "s3://b/v.wav"}})

    def test_cosy_validation_and_prompt(self):
        r = cosy.validate({"text": "你好", "ref": {"uri": "s3://b/v.wav", "text": "希望你以后能够做的比我还好呦。"}})
        self.assertEqual(r["speed"], 1.0)
        self.assertEqual(cosy.prompt_text("样本原文"), "You are a helpful assistant.<|endofprompt|>样本原文")
        self.assertEqual(cosy.instruct_text("请用四川话说"), "You are a helpful assistant. 请用四川话说<|endofprompt|>")
        for bad in ({"text": "x"}, {"text": "x", "ref": {"uri": "u"}}, {"text": "", "ref": {"uri": "u", "text": "t"}}):
            with self.assertRaises(ValueError, msg=bad):
                cosy.validate(bad)
        self.assertEqual(len(cosy.REV), 40)
        self.assertEqual(len(speech.CLONE_REV), 40)

    def test_cosy_audio_io_avoids_torchcodec(self):
        # torchaudio >= 2.9 needs TorchCodec for load/save; CosyVoice must go through the soundfile shim
        src = (ROOT / "video" / "sdcpp" / "cosy.py").read_text()
        body = src.split("def _import_cosyvoice", 1)[1]
        self.assertIn("patch_torchaudio()", body.split("\ndef ", 1)[0])
        self.assertIn("torchaudio = patch_torchaudio()", src)
        self.assertIn("cosy audio io ok", (ROOT / "video" / "sdcpp" / "Dockerfile").read_text())

    def test_serve_clone_orchestration(self):
        serve = (ROOT / "video" / "sdcpp" / "serve.py").read_text()
        self.assertIn('COSY = SpeechWorker("/opt/venv-cosy", "cosy")', serve)
        self.assertIn('engine in ("cosyvoice", "qwen-clone")', serve)
        self.assertIn('"request": {"task": "asr", "input": {"uri": ref["uri"]}', serve)  # auto-transcribe the sample
        worker = (ROOT / "video" / "sdcpp" / "speech_worker.py").read_text()
        self.assertIn("speech_mod.run_clone(payload, storage)", worker)
        df = (ROOT / "video" / "sdcpp" / "Dockerfile").read_text()
        self.assertIn("COSYVOICE_REF=074ca6dc9e80a2f424f1f74b48bdd7d3fea531cc", df)
        self.assertIn('--no-deps --no-build-isolation "openai-whisper==20231117"', df)
        self.assertIn('"setuptools<81"', df)
        self.assertIn("cosyvoice deps ok", df)
        self.assertRegex(df, r"COPY [^\n]*video/sdcpp/cosy\.py[^\n]* /opt/program/")
        for line in df.splitlines():
            if "venv-cosy/bin/pip install" in line:
                for bad in ("deepspeed", "tensorrt", "vllm", "gradio"):
                    self.assertNotIn(bad, line)


class CutoutTests(unittest.TestCase):
    def test_validate_and_sizes(self):
        self.assertEqual(
            cutout.validate({"input": {"uri": "s3://b/x.png"}}), {"uri": "s3://b/x.png", "mode": "general"}
        )
        with self.assertRaises(ValueError):
            cutout.validate({"input": {"uri": "x"}, "mode": "hair"})
        self.assertEqual(cutout.infer_size(1920, 1080, "general"), (1920, 1088))
        self.assertEqual(cutout.infer_size(4096, 2048, "general"), (2048, 1024))
        self.assertEqual(cutout.infer_size(100, 80, "general"), (256, 256))
        self.assertEqual(cutout.infer_size(800, 600, "portrait"), (2048, 2048))
        for m in cutout.MODELS.values():
            self.assertEqual(len(m["rev"]), 40)

    def test_image_wiring(self):
        runner = (ROOT / "image" / "image_runner.py").read_text()
        self.assertIn('if task == "cutout":', runner)
        df = (ROOT / "image" / "byoc" / "Dockerfile").read_text()
        self.assertIn("COPY image/cutout.py /opt/program/code/cutout.py", df)
        import build_image

        self.assertIn("image/cutout.py", build_image.FLAVORS["image"]["files"])


if __name__ == "__main__":
    unittest.main()
