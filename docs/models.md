# Built-in models

[中文](models.zh-CN.md)

Kiloframe only builds in models whose **weights** are published under permissive licences (Apache-2.0, MIT,
BSD-3-Clause) — plus LatentSync 1.6 for lip-sync, whose CreativeML OpenRAIL++-M licence allows commercial use but
adds use-based restrictions. Model weights are **not** part of this repository. They come from their original
publishers and land in your own AWS account in one of three ways:

| How                          | When                                                                            | Models                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Staged to your S3 bucket     | Before the first deployment (CodeBuild job, file by file)                       | image generation, Wan2.2, InfiniteTalk, ACE-Step 1.5                                       |
| Downloaded by the endpoint   | On first use, from Hugging Face at a pinned commit                              | speech (TTS / ASR / cloning), lip-sync, background removal, vocal split, SeedVR2 upscaling |
| Baked into the runtime image | When the image is built in your account (CodeBuild → ECR), checked with SHA-256 | Real-ESRGAN / SwinIR upscalers, Demucs, MediaPipe face landmarker                          |

**You are responsible for reading and accepting the licence of every model you deploy.** The licence summaries
below are informational, not legal advice; the model card linked in each row is authoritative.

The code that defines this catalogue is the source of truth: `MODEL_VARIANTS`, `IMAGE_MODELS` and
`ENDPOINT_PROFILES` in [`shared/index.ts`](../shared/index.ts), the staging keys in
[`sagemaker/infra/stage_weights.py`](../sagemaker/infra/stage_weights.py), the pinned commits in
[`sagemaker/infra/build_image.py`](../sagemaker/infra/build_image.py) and the runtime Dockerfiles, and the Hugging Face
revisions pinned for run-time downloads in `sagemaker/video/sdcpp/speech.py`, `cosy.py`, `lipsync.py`, `separate.py`
and `sagemaker/image/cutout.py`.

## Overview

| Capability                    | Endpoint profile      | Model                                                                             | Hugging Face repo                                                                                                                                                                                                                                                                                                                                                                               | Weights licence                   | Code licence                                       |
| ----------------------------- | --------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | -------------------------------------------------- |
| Text-to-image                 | Image                 | Z-Image Turbo                                                                     | [Tongyi-MAI/Z-Image-Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo)                                                                                                                                                                                                                                                                                                                     | Apache-2.0                        | diffusers, Apache-2.0                              |
| Text-to-image                 | Image                 | FLUX.2 klein 4B                                                                   | [black-forest-labs/FLUX.2-klein-4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B)                                                                                                                                                                                                                                                                                                   | Apache-2.0                        | diffusers, Apache-2.0                              |
| Upscaling (image)             | Image                 | Real-ESRGAN x4plus / anime 6B / general v3 (+ denoise) / anime video v3, SwinIR-L | GitHub releases ([Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN), [SwinIR](https://github.com/JingyunLiang/SwinIR))                                                                                                                                                                                                                                                                       | BSD-3-Clause (SwinIR: Apache-2.0) | spandrel, MIT                                      |
| Upscaling (video)             | Video · Wan2.2        | Real-ESRGAN x4plus / general v3 (+ denoise) / anime video v3                      | GitHub releases ([Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN))                                                                                                                                                                                                                                                                                                                         | BSD-3-Clause                      | spandrel, MIT                                      |
| Background removal            | Image                 | BiRefNet_dynamic (general), BiRefNet_HR-matting (portrait)                        | [ZhengPeng7/BiRefNet_dynamic](https://huggingface.co/ZhengPeng7/BiRefNet_dynamic), [ZhengPeng7/BiRefNet_HR-matting](https://huggingface.co/ZhengPeng7/BiRefNet_HR-matting)                                                                                                                                                                                                                      | MIT                               | MIT                                                |
| Text / image-to-video         | Video · Wan2.2        | Wan2.2 T2V-A14B + I2V-A14B, GGUF Q8_0                                             | [QuantStack/Wan2.2-T2V-A14B-GGUF](https://huggingface.co/QuantStack/Wan2.2-T2V-A14B-GGUF), [QuantStack/Wan2.2-I2V-A14B-GGUF](https://huggingface.co/QuantStack/Wan2.2-I2V-A14B-GGUF), [city96/umt5-xxl-encoder-gguf](https://huggingface.co/city96/umt5-xxl-encoder-gguf), Wan 2.1 VAE from [Comfy-Org/Wan_2.1_ComfyUI_repackaged](https://huggingface.co/Comfy-Org/Wan_2.1_ComfyUI_repackaged) | Apache-2.0                        | stable-diffusion.cpp, MIT                          |
| Lip-sync                      | Video · Wan2.2        | LatentSync 1.6                                                                    | [ByteDance/LatentSync-1.6](https://huggingface.co/ByteDance/LatentSync-1.6), VAE [stabilityai/sd-vae-ft-mse](https://huggingface.co/stabilityai/sd-vae-ft-mse)                                                                                                                                                                                                                                  | CreativeML OpenRAIL++-M; VAE MIT  | Apache-2.0 (face landmarks: MediaPipe, Apache-2.0) |
| Text-to-speech                | Video · Wan2.2        | Qwen3-TTS-12Hz-1.7B-CustomVoice                                                   | [Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice)                                                                                                                                                                                                                                                                                             | Apache-2.0                        | `qwen-tts`, Apache-2.0                             |
| Voice cloning                 | Video · Wan2.2        | Fun-CosyVoice3-0.5B-2512 (fallback: Qwen3-TTS-12Hz-1.7B-Base)                     | [FunAudioLLM/Fun-CosyVoice3-0.5B-2512](https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512), [Qwen/Qwen3-TTS-12Hz-1.7B-Base](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base)                                                                                                                                                                                                      | Apache-2.0                        | CosyVoice, Apache-2.0                              |
| Speech recognition, subtitles | Video · Wan2.2        | Qwen3-ASR-1.7B + Qwen3-ForcedAligner-0.6B                                         | [Qwen/Qwen3-ASR-1.7B](https://huggingface.co/Qwen/Qwen3-ASR-1.7B), [Qwen/Qwen3-ForcedAligner-0.6B](https://huggingface.co/Qwen/Qwen3-ForcedAligner-0.6B)                                                                                                                                                                                                                                        | Apache-2.0                        | `qwen-asr`, Apache-2.0                             |
| Vocal / instrumental split    | Video · Wan2.2        | Kim Mel-Band RoFormer (2 stems), Demucs v4 `htdemucs_ft` (4 stems)                | [KimberleyJSN/melbandroformer](https://huggingface.co/KimberleyJSN/melbandroformer); Demucs weights from [facebookresearch/demucs](https://github.com/facebookresearch/demucs)                                                                                                                                                                                                                  | MIT                               | Music-Source-Separation-Training, MIT; Demucs, MIT |
| Digital human                 | Video · digital human | InfiniteTalk + Wan2.1-I2V-14B-480P, chinese-wav2vec2-base                         | [MeiGen-AI/InfiniteTalk](https://huggingface.co/MeiGen-AI/InfiniteTalk), [Wan-AI/Wan2.1-I2V-14B-480P](https://huggingface.co/Wan-AI/Wan2.1-I2V-14B-480P), [TencentGameMate/chinese-wav2vec2-base](https://huggingface.co/TencentGameMate/chinese-wav2vec2-base)                                                                                                                                 | Apache-2.0; wav2vec2 MIT          | InfiniteTalk, Apache-2.0                           |
| Song generation               | Music                 | ACE-Step 1.5 (Turbo + 5Hz LM 1.7B, or XL-sft + 5Hz LM 4B)                         | [ACE-Step/Ace-Step1.5](https://huggingface.co/ACE-Step/Ace-Step1.5), [ACE-Step/acestep-v15-xl-sft](https://huggingface.co/ACE-Step/acestep-v15-xl-sft), [ACE-Step/acestep-5Hz-lm-4B](https://huggingface.co/ACE-Step/acestep-5Hz-lm-4B)                                                                                                                                                         | MIT                               | ACE-Step 1.5, MIT                                  |

The **Video · Wan2.2** profile is one endpoint that serves video generation together with upscaling, lip-sync,
speech, transcription and stem separation (runtime image `video-plus`). Its upscalers are only the ones baked into
`sagemaker/video/sdcpp/Dockerfile` (Real-ESRGAN x4plus, general v3 and its denoise variant, anime video v3) plus
SeedVR2 3B / 7B. The
**Image** profile serves image generation, upscaling with the full list above (including anime 6B and SwinIR-L) and
background removal (runtime image `image`).

## Why these models

Selection rules, in order: good support for Chinese as well as English → the best public benchmark results we
could find → weights licensed for commercial use. Most numbers below are reported by the model authors and the
evaluation set-ups are not identical, so treat them as indicative and run your own A/B test on your own content.

### Text-to-image — Z-Image Turbo, FLUX.2 klein 4B

Both are Apache-2.0, few-step distilled models (Z-Image Turbo: 8 NFEs (9 scheduler steps); FLUX.2 klein 4B: 4 steps) that fit a single
24 GB GPU, so the image endpoint runs on the cheapest GPU instances. We did not record third-party benchmark
scores for them. Neither checkpoint supports instruction-based editing in the built-in presets
(`supportsEdit: false`); you can add other diffusers models through your own model configuration (see below).

### Text / image-to-video — Wan2.2 A14B (GGUF Q8_0)

Chosen for its native Chinese prompt understanding, its Apache-2.0 licence and the fact that the GGUF Q8_0
quantisation (two 14B experts, high-noise and low-noise, only one active per step) runs on a single 32–48 GB GPU
with CPU offload through [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp). We did not
record a leaderboard score for Wan2.2 A14B. Limits: 16 fps, at most about 5 s (81 frames) per clip, 480p / 720p,
no native audio — longer videos use the _Extend_ node. Upstream:
[Wan-Video/Wan2.2](https://github.com/Wan-Video/Wan2.2).

### Digital human — InfiniteTalk

| Benchmark (paper) | Sync-C ↑ | FID ↓ |
| ----------------- | -------- | ----- |
| HDTF              | 9.18     | 27.1  |
| EMTD              | 8.34     | —     |

InfiniteTalk had the highest HDTF lip-sync score (Sync-C) among the permissively licensed talking-video models we
compared, and it uses a Chinese audio encoder (chinese-wav2vec2-base, MIT). It animates head and upper body from a
single portrait and handles long audio; the runtime caps the audio at 60 s per run (`AVATAR_MAX_SECONDS`). Source: [InfiniteTalk paper](https://arxiv.org/abs/2508.14033),
[MeiGen-AI/InfiniteTalk](https://github.com/MeiGen-AI/InfiniteTalk). The runtime replaces xformers / flash-attn
with a PyTorch SDPA shim so it runs on Blackwell GPUs (ml.g7 / ml.g7e).

### Lip-sync — LatentSync 1.6

LatentSync 1.6 reached Sync-C 8.16 on HDTF and 6.28 on X-DubBench (which includes Mandarin) in the comparison we
collected, and versions 1.5+ were tuned for Chinese. It changes only the mouth region, unlike full-frame
talking-video models. The upstream face detector uses insightface weights that are restricted to non-commercial
use; Kiloframe replaces it with MediaPipe Face Landmarker (Apache-2.0). Source:
[LatentSync paper](https://arxiv.org/abs/2412.09262), [bytedance/LatentSync](https://github.com/bytedance/LatentSync).

> **Licence:** the LatentSync 1.6 weights are under CreativeML OpenRAIL++-M. Commercial use is allowed, but the
> licence forbids, among other things, impersonating people, generating disinformation and using someone's likeness
> without consent. You must accept these use restrictions before deploying, and pass them on to your users.

### Text-to-speech and voice cloning — Qwen3-TTS, Fun-CosyVoice3

| Model                               | Seed-TTS-eval test-zh CER ↓ | test-zh SIM ↑ | test-en WER ↓ | Notes                                      |
| ----------------------------------- | --------------------------- | ------------- | ------------- | ------------------------------------------ |
| Qwen3-TTS-12Hz-1.7B (model card)    | 0.77                        | —             | 1.24          | VoxCPM unified re-test: CER 1.22, SIM 77.0 |
| Fun-CosyVoice3-0.5B (RL checkpoint) | 0.81 (base: 1.21)           | 78.0          | 2.24          | best test-hard CER (5.44)                  |

Qwen3-TTS is among the strongest permissively licensed models for Chinese and ships nine preset voices (five
Chinese, including Beijing and Sichuan dialect speakers) with tone instructions. Fun-CosyVoice3 is used for voice
cloning because of its high Chinese speaker similarity; if it cannot be installed in the image, cloning falls back
to Qwen3-TTS-12Hz-1.7B-Base. Sources: [Qwen3-TTS model card](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice),
[Fun-CosyVoice3 model card](https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512),
[VoxCPM unified re-test](https://github.com/OpenBMB/VoxCPM).

### Speech recognition and timed subtitles — Qwen3-ASR + ForcedAligner

| Qwen3-ASR-1.7B                            | Result                                    |
| ----------------------------------------- | ----------------------------------------- |
| Chinese CER — AISHELL-2                   | 2.71                                      |
| Chinese CER — WenetSpeech net / meeting   | 4.97 / 5.88                               |
| Chinese CER — KeSpeech                    | 5.10                                      |
| English WER — Open ASR Leaderboard avg    | 6.14                                      |
| Songs with accompaniment — EntireSongs-zh | 13.91                                     |
| Timestamps (ForcedAligner-0.6B)           | character / word level, ~33 ms error (zh) |

It is close to the best open model on Chinese, stronger on English, and the only open model we found with a
published result on full songs with accompaniment — useful because many inputs are generated songs. Sources:
[Open ASR Leaderboard](https://huggingface.co/spaces/hf-audio/open_asr_leaderboard),
[Qwen3-ASR model card](https://huggingface.co/Qwen/Qwen3-ASR-1.7B), comparison tables in
[arXiv:2603.10420](https://arxiv.org/abs/2603.10420).

### Background removal — BiRefNet

| Model               | Result                                                       |
| ------------------- | ------------------------------------------------------------ |
| BiRefNet_dynamic    | DIS-VD mean Fβ 0.896 over 384²–2560² inputs (any resolution) |
| BiRefNet_HR-matting | P3M-500-NP S-measure 0.979–0.980 (soft alpha, hair detail)   |

`general` mode (objects, products) uses BiRefNet_dynamic; `portrait` mode uses BiRefNet_HR-matting. Sources:
[BiRefNet paper](https://arxiv.org/abs/2401.03407), [ZhengPeng7/BiRefNet](https://github.com/ZhengPeng7/BiRefNet)
and the model cards linked above.

### Vocal / instrumental separation — Mel-Band RoFormer, Demucs v4

| Model                 | Multisong vocals SDR ↑ | MUSDB18-HQ SDR ↑ |
| --------------------- | ---------------------- | ---------------- |
| Kim Mel-Band RoFormer | 10.98                  | —                |
| Demucs v4 htdemucs_ft | 8.38                   | 9.20             |

Mel-Band RoFormer gives a high-quality two-stem split (vocals / instrumental) among weights with a clear permissive
licence; Demucs `htdemucs_ft` provides the four-stem split (vocals, drums, bass, other). Community checkpoints
without a licence file, and checkpoints trained only on MUSDB18 (non-commercial research licence), are not used.
Sources: [KimberleyJSN/melbandroformer](https://huggingface.co/KimberleyJSN/melbandroformer),
[ZFTurbo/Music-Source-Separation-Training](https://github.com/ZFTurbo/Music-Source-Separation-Training),
[facebookresearch/demucs](https://github.com/facebookresearch/demucs).

### Upscaling — Real-ESRGAN, SwinIR

Real-ESRGAN (BSD-3-Clause) covers photos, illustrations, anime and fast temporally stable video upscaling;
SwinIR-L (Apache-2.0) gives more natural textures for photos at lower speed. The checkpoints are downloaded from the
projects' GitHub releases when the runtime image is built and verified with SHA-256.

SeedVR2 (ByteDance-Seed, Apache-2.0, code and weights) is a one-step diffusion restoration model for images and
video: much stronger on soft, compressed or low-resolution sources and temporally consistent, but about an order of
magnitude slower than Real-ESRGAN. Both the image and the Wan2.2 endpoint offer `seedvr2-3b` (FP16) and `seedvr2-7b`
(FP8), capped at a 4096 px long edge for images and 2560 / 1920 px for video. It runs the standalone inference CLI of
[numz/ComfyUI-SeedVR2_VideoUpscaler](https://github.com/numz/ComfyUI-SeedVR2_VideoUpscaler) (Apache-2.0, pinned
commit, SDPA attention, so no flash-attn / apex) in its own venv as a subprocess. The 3B weights and the VAE (~7.5
GB) are prefetched at start; the 7B weights (~8 GB) download on first use. The image endpoint drops its resident
generation pipeline before a SeedVR2 job when less than `SEEDVR2_MIN_FREE_GB` (default 20) of VRAM is free; the next
generation job reloads it. Tuning: `SEEDVR2_BATCH_SIZE` (temporal batch, 4n+1, default 21),
`SEEDVR2_BLOCKS_TO_SWAP`, `SEEDVR2_CHUNK_FRAMES`, `SEEDVR2_PREFETCH=0`.

### Song generation — ACE-Step 1.5

ACE-Step 1.5 is MIT for both code and weights; its model card states it is ready for commercial use and describes the
training data (licensed and royalty-free catalogues plus MIDI-rendered audio). It supports lyrics in 50 languages,
including Mandarin and Cantonese.

**ACE-Step 1.5 paper, Table 1** (author-reported; 1.7B LM + distilled DiT; SongEval out of 5, AudioBox out of 10):

| AudioBox CE / CU / PC / PQ | SongEval Coh / Mus / Mem / Cla / Nat | Style / Lyric alignment |
| -------------------------- | ------------------------------------ | ----------------------- |
| 7.42 / 8.09 / 6.47 / 8.35  | 4.72 / 4.67 / 4.72 / 4.66 / 4.59     | 39.1 / 26.3             |

The paper also reports a Music Arena blind test that places it between Suno v4.5 and Suno v5. Source:
[arXiv:2602.00744](https://arxiv.org/abs/2602.00744).

**WildSongBench** (third-party, m-a-p, 2026-09-12, 192 prompts, dataset revision `e361b85a`):

| SongBench avg ↑ | SongEval avg ↑ | AudioBox PQ ↑ | MuLan ↑ | AllMusicCaps ↑ | Q3O ↑  | PER ↓ |
| --------------- | -------------- | ------------- | ------- | -------------- | ------ | ----- |
| 6.0118          | 3.8465         | 8.0518        | 0.4372  | 0.3869         | 4.5809 | 7.46% |

On this benchmark ACE-Step 1.5 had one of the lowest lyric error rates (PER) and strong prompt adherence (Q3O), but
lower overall quality scores than some other open models. Source:
[WildSongBench results](https://huggingface.co/datasets/m-a-p/WildSongBench/blob/main/benchmark/results.md).

Why it was chosen: code and weights are both MIT-licensed; it is fast (the upstream README reports under 2 s per full song on an A100 and under 10 s on an RTX 3090 for Turbo at 8 steps,
without the LM) — which matters because asynchronous endpoints bill per instance-hour — control over duration
(10–600 s), BPM, key, language and section tags, and an official Python API. It does not support ABC score
planning. Source: [ace-step/ACE-Step-1.5](https://github.com/ace-step/ACE-Step-1.5).

## VRAM and instance guidance

The deployment wizard picks the cheapest instance that satisfies a variant's VRAM per GPU, host RAM, GPU
architecture and instance-family constraints (`fitInstances` / `recommendInstance` in `shared/index.ts`), from the ml.g7 /
ml.g7e families only (`DEPLOY_INSTANCE_FAMILIES`; g5 / g6 / g6e capacity for async endpoints is often unavailable). Prices are
us-west-2 on-demand SageMaker Hosting prices recorded in the code (2026-11-02); they are not refreshed, and other
regions may differ (check the SageMaker pricing page). Endpoints scale to zero when idle, so you pay only while an instance is running.

| Variant id           | Model                             | VRAM / GPU | Host RAM | Constraints                   | Cheapest fit (USD/h)          | Weights   |
| -------------------- | --------------------------------- | ---------- | -------- | ----------------------------- | ----------------------------- | --------- |
| `zimage-fp8`         | Z-Image Turbo · FP8               | 13 GB      | 16 GB    | FP8: Ada / Hopper / Blackwell | ml.g7.2xlarge, 32 GB (~3.15)  | ~ 33 GB   |
| `zimage-bf16`        | Z-Image Turbo · BF16              | 21 GB      | 32 GB    | —                             | ml.g7.2xlarge, 32 GB (~3.15)  | ~ 33 GB   |
| `flux2-klein-bf16`   | FLUX.2 klein 4B · BF16            | 17 GB      | 16 GB    | —                             | ml.g7.2xlarge, 32 GB (~3.15)  | ~ 24 GB   |
| `wan22-a14b-q8`      | Wan2.2 A14B · GGUF Q8 (T2V + I2V) | 30 GB      | 64 GB    | —                             | ml.g7.4xlarge, 32 GB (~3.80)  | ~ 68 GB   |
| `infinitetalk-14b`   | InfiniteTalk 14B                  | 32 GB      | 128 GB   | ml.g7e / ml.g7 only           | ml.g7e.4xlarge, 96 GB (~5.00) | ~ 93 GB   |
| `ace-step-15-turbo`  | ACE-Step 1.5 · Turbo + LM 1.7B    | 16 GB      | 24 GB    | ml.g7 / ml.g7e only           | ml.g7.2xlarge, 32 GB (~3.15)  | ~ 10 GB   |
| `ace-step-15-xl-sft` | ACE-Step 1.5 · XL-sft + LM 4B     | 40 GB      | 48 GB    | ml.g7e / ml.g7 only           | ml.g7e.2xlarge, 96 GB (~4.20) | ~ 38.5 GB |

Weight sizes are the staged S3 copy (image keys stage the whole repository except `assets/`). Notes:

- InfiniteTalk is fastest with everything in VRAM on ml.g7e (96 GB). On ml.g7 (32 GB) it switches to its own
  offloading and works, but several times slower.
- The Wan2.2 endpoint also hosts upscaling, lip-sync (up to 60 s per run), speech, transcription and stem
  separation; these load on demand and share the GPU, so leave headroom when you choose a larger instance.
- ACE-Step XL-sft runs 50 steps with CFG and is several times slower than Turbo; the 40 GB requirement leaves room
  for 10-minute songs and several candidates.
- Cold start after scale-to-zero is roughly 5–10 minutes for image and music endpoints and 8–15 minutes for video
  (rough estimates from this sample's own deployments in us-west-2, 2026-10/11, on g7 / g7e instances — not
  benchmarks; they assume prebuilt images and staged weights and vary with instance type, image and weights size and
  region).

## Pinned versions

| Component                                              | Source                                       | Revision                                   |
| ------------------------------------------------------ | -------------------------------------------- | ------------------------------------------ |
| ACE-Step/Ace-Step1.5                                   | HF, staged (`ace-step-15`, `ace-step-15-xl`) | `19671f406d603126926c1b7e2adc169acbcade22` |
| ACE-Step/acestep-v15-xl-sft                            | HF, staged (`ace-step-15-xl`)                | `d06de46b4622f781cf07f4a013a67d591ca52819` |
| ACE-Step/acestep-5Hz-lm-4B                             | HF, staged (`ace-step-15-xl`)                | `0a3ec94b557aea7d508da38b31cfe7341f6ff737` |
| Tongyi-MAI/Z-Image-Turbo                               | HF, staged (`zimage`)                        | `f332072aa78be7aecdf3ee76d5c247082da564a6` |
| black-forest-labs/FLUX.2-klein-4B                      | HF, staged (`flux2-klein`)                   | `e7b7dc27f91deacad38e78976d1f2b499d76a294` |
| QuantStack/Wan2.2-T2V-A14B-GGUF                        | HF, staged (`wan22-a14b-q8`)                 | `73eafba53a1a8f29254e4c77f92e74ea27d7cd6f` |
| QuantStack/Wan2.2-I2V-A14B-GGUF                        | HF, staged (`wan22-a14b-q8`)                 | `6c6717459277b9cd1f72579d78a0fd62a79e57dc` |
| city96/umt5-xxl-encoder-gguf                           | HF, staged (`wan22-a14b-q8`)                 | `b535255bee98c2b0a59ea7c0ae2dcd0c6657b3b7` |
| Comfy-Org/Wan_2.1_ComfyUI_repackaged (Wan 2.1 VAE)     | HF, staged (`wan22-a14b-q8`)                 | `123acf1cc74bccbb9bfff8ac1ee72edc08c2341d` |
| Wan-AI/Wan2.1-I2V-14B-480P                             | HF, staged (`infinitetalk`)                  | `6b73f84e66371cdfe870c72acd6826e1d61cf279` |
| TencentGameMate/chinese-wav2vec2-base                  | HF, staged (`infinitetalk`)                  | `3991242c806928916fff4a8c0e4f76acf661b743` |
| MeiGen-AI/InfiniteTalk                                 | HF, staged (`infinitetalk`)                  | `d59847ebdacf19245bfca3fb23311c0cada8378a` |
| Qwen3-TTS-12Hz-1.7B-CustomVoice / -Base                | HF, runtime                                  | `0c0e3051…` / `fd4b2543…`                  |
| Qwen3-ASR-1.7B / Qwen3-ForcedAligner-0.6B              | HF, runtime                                  | `7278e1e7…` / `c7cbfc20…`                  |
| Fun-CosyVoice3-0.5B-2512                               | HF, runtime                                  | `29e01c4e…`                                |
| LatentSync-1.6 / sd-vae-ft-mse                         | HF, runtime                                  | `c42c7e6c…` / `31f26fde…`                  |
| BiRefNet_dynamic / BiRefNet_HR-matting                 | HF, runtime                                  | `28030604…` / `5d6b6f8a…`                  |
| Kim Mel-Band RoFormer                                  | HF, runtime                                  | `ac9b0614…`                                |
| Real-ESRGAN, SwinIR, Demucs, MediaPipe Face Landmarker | release files, baked into the image          | fixed URLs + SHA-256                       |

Staged copies are skipped while these revisions are unchanged; the S3 completion marker records the repositories and
commits that were copied. `Comfy-Org/Wan_2.1_ComfyUI_repackaged` is the name used in the code (weights staged under
it are reused); the Hub may redirect it to the repository's current name.

Upstream source code fetched when the runtime images are built is listed, with commits and licences, in
[THIRD-PARTY-LICENSES](../THIRD-PARTY-LICENSES).

## Bring your own model

The catalogue is pluggable. Copy [`config/models.example.yaml`](../config/models.example.yaml) to
`config/models.local.yaml` (ignored by git), or point `KILOFRAME_MODELS_FILE` at one or more comma-separated files,
and restart the studio. You can add:

- `profiles` — capability combinations, shown as endpoint cards in the deployment wizard;
- `variants` — deployable model versions, with the Hugging Face repositories and revisions to stage (`weights`),
  the runtime image and S3 key (`deploy`) and the weights licence (`license`);
- `imageModels` — entries for the image node's model dropdown, including the diffusers pipeline class to use;
- `guides` — prompt-writing guidance the agent uses for a model family.

A new variant must use an architecture that one of the runtime images already supports (for example another GGUF
quantisation of Wan2.2, or a diffusers text-to-image pipeline); a new architecture needs inference code. Pin every
source to a 40-character commit so each deployment gets the same weights. **You are responsible for checking the
licence of every model you add**, including any restrictions on commercial use, regions, revenue or purpose.
