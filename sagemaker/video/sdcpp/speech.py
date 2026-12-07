"""Speech on the video endpoint: text-to-speech (Qwen3-TTS) and speech recognition with timestamps (Qwen3-ASR).

  tts: request = {"task": "tts", "text": "...", "voice": "Vivian", "speed": 1.0, "instruct": "in a gentle tone"}
       → result.audio (WAV) — feeds lip-sync directly on the same instance.
  asr: request = {"task": "asr", "input": {"uri": "s3://…/clip.mp4|wav|mp3"}, "language": "zh" | "en" | null}
       → result.transcript {"text", "srt", "language", "segments": [{start, end, text}]}

Model choice (benchmarks, Chinese first — see docs/models.md):
  * Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice — Seed-TTS-eval test-zh CER 0.77; 9 preset voices (5 Chinese incl. Beijing /
    Sichuan dialects), instruction control; Apache-2.0.
  * Qwen/Qwen3-ASR-1.7B + Qwen/Qwen3-ForcedAligner-0.6B — strong zh CER (WenetSpeech net 4.97), the only open model
    with published accompanied-song results (EntireSongs-zh 13.91); character-level timestamps; Apache-2.0.
These packages pin transformers 4.57, LatentSync pins 4.48, so speech runs in its own venv (/opt/venv-speech, sharing
torch from /opt/venv) inside speech_worker.py; serve.py talks to that worker over stdin/stdout.
Models are loaded per job and released afterwards so the GPU is free for sd-cli between jobs.
"""

from __future__ import annotations

import gc
import logging
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time

import studio_runtime as rt

logger = logging.getLogger("speech")
TTS_REPO, TTS_REV = "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice", "0c0e3051f131929182e2c023b9537f8b1c68adfe"
# Voice cloning (reference audio + transcript): Qwen3-TTS-12Hz-1.7B-Base (Apache-2.0); the other cloning engine, CosyVoice3, is in cosy.py
CLONE_REPO, CLONE_REV = "Qwen/Qwen3-TTS-12Hz-1.7B-Base", "fd4b254389122332181a7c3db7f27e918eec64e3"
ASR_REPO, ASR_REV = "Qwen/Qwen3-ASR-1.7B", "7278e1e70fe206f11671096ffdd38061171dd6e5"
ALIGN_REPO, ALIGN_REV = "Qwen/Qwen3-ForcedAligner-0.6B", "c7cbfc2048c462b0d63a45797104fc9db3ad62b7"
VOICES = ("Vivian", "Serena", "Uncle_Fu", "Dylan", "Eric", "Ryan", "Aiden", "Ono_Anna", "Sohee")
LANGS = {"zh": "Chinese", "en": "English", "ja": "Japanese", "ko": "Korean", "yue": "Cantonese"}
MAX_TTS_CHARS = int(os.environ.get("TTS_MAX_CHARS", "3000"))
MAX_ASR_SECONDS = float(os.environ.get("ASR_MAX_SECONDS", "900"))
LINE_CHARS = int(os.environ.get("SUBTITLE_LINE_CHARS", "18"))
PUNCT = "，。！？；：、,.!?;:…—「」『』“”\"'()（）《》〈〉【】[] \t\n"
_LOCK = threading.Lock()


# --------------------------------------------------------------------------------------------
# validation and subtitle grouping (pure; unit-tested)
# --------------------------------------------------------------------------------------------
def validate_tts(req: dict) -> dict:
    if req.get("engine") == "qwen-clone":
        return validate_clone(req)
    text = str(req.get("text") or "").strip()
    if not text:
        raise ValueError("text is required")
    if len(text) > MAX_TTS_CHARS:
        raise ValueError(f"text too long ({len(text)} > {MAX_TTS_CHARS} characters)")
    voice = str(req.get("voice") or VOICES[0])
    if voice not in VOICES:
        raise ValueError(f"unknown voice {voice}; choose one of {', '.join(VOICES)}")
    speed = float(req.get("speed") or 1.0)
    if not 0.5 <= speed <= 2.0:
        raise ValueError("speed must be within 0.5..2.0")
    instruct = str(req.get("instruct") or "").strip()[:200]
    return {"text": text, "voice": voice, "speed": speed, "instruct": instruct}


def validate_clone(req: dict) -> dict:
    text = str(req.get("text") or "").strip()
    if not text:
        raise ValueError("text is required")
    if len(text) > MAX_TTS_CHARS:
        raise ValueError(f"text too long ({len(text)} > {MAX_TTS_CHARS} characters)")
    ref = req.get("ref") or {}
    if not str(ref.get("uri") or "").strip():
        raise ValueError("ref.uri (reference voice sample) is required for cloning")
    if not str(ref.get("text") or "").strip():
        raise ValueError("ref.text (transcript of the reference sample) is required")
    speed = float(req.get("speed") or 1.0)
    if not 0.5 <= speed <= 2.0:
        raise ValueError("speed must be within 0.5..2.0")
    return {
        "text": text,
        "clone": True,
        "ref_uri": str(ref["uri"]),
        "ref_text": str(ref["text"])[:500],
        "speed": speed,
        "voice": "clone",
        "instruct": "",
    }


def validate_asr(req: dict) -> dict:
    uri = str((req.get("input") or {}).get("uri") or "").strip()
    if not uri:
        raise ValueError("input.uri is required")
    lang = req.get("language") or None
    if lang is not None and lang not in LANGS:
        raise ValueError(f"language must be one of {', '.join(LANGS)} (or empty for auto)")
    return {"uri": uri, "language": lang}


def split_paragraphs(text: str, limit: int = 200) -> list[str]:
    """Split long scripts into sentence groups (keeps generation stable; joined with short pauses)."""
    out: list[str] = []
    for para in re.split(r"\n\s*\n", text.strip()):
        buf = ""
        for s in re.split(r"(?<=[。！？!?；;.])\s*", para.strip()):
            if not s:
                continue
            if buf and len(buf) + len(s) > limit:
                out.append(buf)
                buf = s
            else:
                buf += s
        if buf:
            out.append(buf)
    return out


def _ts(s: float) -> str:
    ms = max(0, int(round(s * 1000)))
    return f"{ms // 3_600_000:02d}:{ms % 3_600_000 // 60_000:02d}:{ms % 60_000 // 1000:02d},{ms % 1000:03d}"


def to_srt(segments: list[dict]) -> str:
    return "\n".join(
        f"{i + 1}\n{_ts(s['start'])} --> {_ts(s['end'])}\n{s['text'].strip()}\n" for i, s in enumerate(segments)
    )


def group_segments(text: str, units: list[dict], line_chars: int = LINE_CHARS, gap: float = 0.8) -> list[dict]:
    """Aligner units ({text,start,end} per character / word, no punctuation) + the punctuated transcript →
    subtitle lines: break at sentence punctuation, at long pauses, or when a line gets too long."""
    segs: list[dict] = []
    cur: dict | None = None
    # character stream of the transcript with "break after" flags from punctuation
    breaks: list[bool] = []
    chars = []
    for ch in text:
        if ch in PUNCT:
            if breaks:
                breaks[-1] = breaks[-1] or ch not in " \t'\"“”「」『』()（）"
        else:
            chars.append(ch)
            breaks.append(False)
    pos = 0
    for u in units:
        t = str(u.get("text") or "").strip()
        if not t:
            continue
        n = len(t)
        brk = any(breaks[pos : pos + n]) if pos < len(breaks) else False
        pos += n
        start, end = float(u.get("start", 0)), float(u.get("end", 0))
        sep = " " if (cur and re.match(r"[A-Za-z0-9]", t) and re.search(r"[A-Za-z0-9]$", cur["text"])) else ""
        if cur and (start - cur["end"] > gap or len(cur["text"]) + n > line_chars):
            segs.append(cur)
            cur = None
        if cur is None:
            cur = {"start": start, "end": end, "text": t}
        else:
            cur["text"] += sep + t
            cur["end"] = end
        if brk:
            segs.append(cur)
            cur = None
    if cur:
        segs.append(cur)
    return [
        {"start": round(s["start"], 3), "end": round(max(s["end"], s["start"] + 0.3), 3), "text": s["text"]}
        for s in segs
    ]


# --------------------------------------------------------------------------------------------
# models (inside the speech venv)
# --------------------------------------------------------------------------------------------
_DL_LOCK = threading.Lock()


def _snapshot(repo, rev):
    """Serialised: the background prefetch and a job may ask for the same repo at the same time."""
    import huggingface_hub as hf  # noqa: PLC0415

    cache = os.environ.get("HF_HOME")
    with _DL_LOCK:
        return hf.snapshot_download(repo, revision=rev, cache_dir=f"{cache}/hub" if cache else None)


def prefetch():
    """Download weights in the background at container start (does not gate /ping)."""

    def go():
        for repo, rev in ((TTS_REPO, TTS_REV), (ASR_REPO, ASR_REV), (ALIGN_REPO, ALIGN_REV), (CLONE_REPO, CLONE_REV)):
            try:
                _snapshot(repo, rev)
            except Exception:  # noqa: BLE001 — retried by the job itself
                logger.exception("prefetch %s failed", repo)

    threading.Thread(target=go, daemon=True, name="speech-prefetch").start()


def _free(*objs):
    import torch  # noqa: PLC0415

    for o in objs:
        del o
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()


def _dtype():
    import torch  # noqa: PLC0415

    return torch.bfloat16 if torch.cuda.is_available() else torch.float32


def run_tts(payload: dict, storage, reporter=None) -> dict:
    task_id = str(payload.get("task_id") or "unknown")
    reporter = reporter or rt.ProgressReporter(
        task_id,
        storage,
        stage_ranges={"loading": (0, 0.3), "speaking": (0.3, 0.95), "uploading": (0.95, 1)},
        model="video",
    )
    result = {
        "task_id": task_id,
        "model": "video",
        "mode": "tts",
        "status": "failed",
        "images": [],
        "video": None,
        "audio": None,
        "artifacts_prefix": None,
        "timing": {},
        "error": None,
    }
    start = time.perf_counter()
    workdir = tempfile.mkdtemp(prefix="tts-")
    model = None
    try:
        r = validate_tts(payload.get("request") or {})
        reporter.set_stage("loading", label="Loading Qwen3-TTS")
        import numpy as np  # noqa: PLC0415
        import soundfile as sf  # noqa: PLC0415
        from qwen_tts import Qwen3TTSModel  # noqa: PLC0415

        ref = None
        if r.get("clone"):
            src = rt.fetch_uri(r["ref_uri"], workdir, storage.s3_client(), "in_ref")
            ref = os.path.join(workdir, "ref.wav")
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-loglevel",
                    "error",
                    "-nostdin",
                    "-i",
                    src,
                    "-vn",
                    "-ac",
                    "1",
                    "-ar",
                    "24000",
                    "-t",
                    "30",
                    ref,
                ],
                check=True,
                timeout=300,
            )
        with _LOCK:
            repo, rev = (CLONE_REPO, CLONE_REV) if ref else (TTS_REPO, TTS_REV)
            model = Qwen3TTSModel.from_pretrained(_snapshot(repo, rev), device_map="cuda:0", dtype=_dtype())
            result["timing"]["load_seconds"] = round(time.perf_counter() - start, 3)
            chunks = split_paragraphs(r["text"])
            reporter.set_stage("speaking", label=f"Speaking · {r['voice']}", total=len(chunks), unit="sentences")
            pieces, sr = [], 24000
            prompt = model.create_voice_clone_prompt(ref_audio=ref, ref_text=r["ref_text"]) if ref else None
            for i, chunk in enumerate(chunks):
                if reporter.cancelled():
                    raise InterruptedError("cancelled")
                if ref:
                    wavs, sr = model.generate_voice_clone(text=chunk, language="Auto", voice_clone_prompt=prompt)
                else:
                    wavs, sr = model.generate_custom_voice(
                        text=chunk, language="Auto", speaker=r["voice"], instruct=r["instruct"] or None
                    )
                pieces.append(np.asarray(wavs[0], dtype=np.float32))
                pieces.append(np.zeros(int(sr * 0.25), dtype=np.float32))
                reporter.set_count(i + 1, len(chunks))
        audio = np.concatenate(pieces) if pieces else np.zeros(0, dtype=np.float32)
        if not audio.size:
            raise RuntimeError("TTS produced no audio")
        raw = os.path.join(workdir, "raw.wav")
        sf.write(raw, audio, sr)
        out = os.path.join(workdir, "voice.wav")
        if abs(r["speed"] - 1.0) > 0.01:  # pitch-preserving tempo change
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-filter:a", f"atempo={r['speed']:.3f}", out],
                check=True,
                timeout=300,
            )
        else:
            shutil.move(raw, out)
        info = sf.info(out)
        reporter.set_stage("uploading", label="Uploading")
        uri = storage.write_file("voice.wav", out, "audio/wav")
        result["audio"] = {
            **storage.ref(uri),
            "format": "wav",
            "seconds": round(info.duration, 3),
            "sample_rate": info.samplerate,
        }
        result["tts"] = {
            "engine": "qwen-clone" if ref else "qwen",
            "voice": r["voice"],
            "speed": r["speed"],
            "instruct": r["instruct"],
            "chars": len(r["text"]),
        }
        result["status"] = "succeeded"
    except InterruptedError:
        result["status"], result["error"] = "cancelled", "cancelled"
    except Exception as exc:  # noqa: BLE001
        logger.exception("tts job %s failed", task_id)
        result["error"] = f"{type(exc).__name__}: {exc}"
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
        if model is not None:
            _free(model)
    result["timing"]["e2e_seconds"] = round(time.perf_counter() - start, 3)
    result["artifacts_prefix"] = storage.artifacts_prefix()
    reporter.finish(result["status"], result["error"] or "done")
    return result


def run_asr(payload: dict, storage, reporter=None) -> dict:
    task_id = str(payload.get("task_id") or "unknown")
    reporter = reporter or rt.ProgressReporter(
        task_id,
        storage,
        stage_ranges={"loading": (0, 0.3), "transcribing": (0.3, 0.97), "uploading": (0.97, 1)},
        model="video",
    )
    result = {
        "task_id": task_id,
        "model": "video",
        "mode": "asr",
        "status": "failed",
        "images": [],
        "video": None,
        "audio": None,
        "transcript": None,
        "artifacts_prefix": None,
        "timing": {},
        "error": None,
    }
    start = time.perf_counter()
    workdir = tempfile.mkdtemp(prefix="asr-")
    model = None
    try:
        r = validate_asr(payload.get("request") or {})
        reporter.set_stage("loading", label="Loading Qwen3-ASR")
        src = rt.fetch_uri(r["uri"], workdir, storage.s3_client(), "source")
        wav = os.path.join(workdir, "audio.wav")
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-nostdin",
                "-i",
                src,
                "-vn",
                "-ac",
                "1",
                "-ar",
                "16000",
                "-t",
                str(MAX_ASR_SECONDS),
                wav,
            ],
            check=True,
            timeout=600,
        )
        from qwen_asr import Qwen3ASRModel  # noqa: PLC0415

        with _LOCK:
            model = Qwen3ASRModel.from_pretrained(
                _snapshot(ASR_REPO, ASR_REV),
                dtype=_dtype(),
                device_map="cuda:0",
                max_new_tokens=4096,
                forced_aligner=_snapshot(ALIGN_REPO, ALIGN_REV),
                forced_aligner_kwargs={"dtype": _dtype(), "device_map": "cuda:0"},
            )
            result["timing"]["load_seconds"] = round(time.perf_counter() - start, 3)
            if reporter.cancelled():
                raise InterruptedError("cancelled")
            reporter.set_stage("transcribing", label="Transcribing + aligning")
            out = model.transcribe(
                audio=wav, language=LANGS.get(r["language"]) if r["language"] else None, return_time_stamps=True
            )
        res = out[0]
        units = [
            {"text": getattr(u, "text", ""), "start": getattr(u, "start_time", 0), "end": getattr(u, "end_time", 0)}
            for u in (res.time_stamps or [])
        ]
        segments = group_segments(res.text or "", units)
        srt = to_srt(segments)
        reporter.set_stage("uploading", label="Uploading")
        storage.write_bytes("transcript.srt", srt.encode(), "application/x-subrip")
        result["transcript"] = {"text": res.text or "", "srt": srt, "language": res.language, "segments": segments}
        result["status"] = "succeeded"
    except InterruptedError:
        result["status"], result["error"] = "cancelled", "cancelled"
    except Exception as exc:  # noqa: BLE001
        logger.exception("asr job %s failed", task_id)
        result["error"] = f"{type(exc).__name__}: {exc}"
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
        if model is not None:
            _free(model)
    result["timing"]["e2e_seconds"] = round(time.perf_counter() - start, 3)
    result["artifacts_prefix"] = storage.artifacts_prefix()
    reporter.finish(result["status"], result["error"] or "done")
    return result
