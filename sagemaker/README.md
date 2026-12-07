# Generation modules on Amazon SageMaker Asynchronous Inference (image · video · music)

Adapted from [aws-samples/inference-audiocraft-musicgen-on-amazon-sagemaker](https://github.com/aws-samples/inference-audiocraft-musicgen-on-amazon-sagemaker). Each module is deployed as its own SageMaker Async Endpoint, and all modules share one contract:

| Module | Models / runtime                                                                                                                                                                                                                                                                      | Directory          | Container                       | S3 prefix |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------- | --------- |
| Image  | diffusers: Z-Image-Turbo (default), FLUX.2 klein 4B, or any diffusers model; upscale (Real-ESRGAN / SwinIR) and cutout (BiRefNet)                                                                                                                                                     | `image/`           | PyTorch DLC or `image/byoc/`    | `image/`  |
| Video  | [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp) + Wan2.2 A14B GGUF (text-to-video / image-to-video); optional upscale, lip-sync (LatentSync), speech (Qwen3-TTS, Qwen3-ASR, Fun-CosyVoice3) and stems (Mel-Band RoFormer / Demucs); digital human InfiniteTalk | `video/` `avatar/` | BYOC: `video/sdcpp/`, `avatar/` | `video/`  |
| Music  | [ACE-Step 1.5](https://github.com/ace-step/ACE-Step-1.5) (MIT): lyrics + style tags → full song with vocals                                                                                                                                                                           | `music/`           | BYOC: `music/`                  | `music/`  |

The payload is written to S3; the endpoint writes outputs, a live progress JSON and the result to S3, and checks a cancel object to stop early. Completion is published to shared SNS topics, which fan out to one SQS queue that the local Studio long-polls. The Studio never opens an inbound port.

## Layout

```
sagemaker/
  common/       studio_runtime.py (storage / progress / cancel / ffprobe), deploy_common.py (naming, prefixes, DLC, extension loading), cli_contract.py
  infra/        prepare.py · build_image.py · stage_weights.py · adopt_endpoint.py · setup_notifications.py · lock_deps.py
  image/        deploy_image.py · image_runner.py · upscale.py · cutout.py · local_worker.py · code/ (DLC handler) · byoc/ (custom image)
  video/        deploy_video.py · sdcpp/ (Dockerfile, serve.py, sd_common.py, wan_runner.py, lipsync / speech / cosy / separate, ...)
  avatar/       digital-human image (InfiniteTalk)
  music/        deploy_music.py · Dockerfile, serve.py, runner.py, engines.py (ACE-Step 1.5), selftest.py, constraints/
  utils/        small boto3 helpers
  cleanup.py    deletes one endpoint and the resources that belong to it
  tests/        public tests (no dependency on extensions/)
```

## Architecture

```
Studio (local, binds 127.0.0.1 by default)
  │ 1. PUT  s3://<bucket>/<P>/input/<task_id>.json                      P = image | video | music
  │ 2. InvokeEndpointAsync(InputLocation=…, InferenceId=<task_id>)
  ▼
┌──────────── SageMaker Async Endpoints (each scales independently, down to 0) ────────────┐
│ image  ml.g7.2xlarge   image/code/inference.py → image_runner (diffusers)                 │
│ video  ml.g7.4xlarge   video/sdcpp/serve.py → wan_runner → sd-cli                         │
│        ml.g7e.4xlarge  avatar/serve.py → InfiniteTalk (digital human)                     │
│ music  ml.g7.2xlarge   music/serve.py → runner → ACE-Step 1.5                             │
└───────────────────────────────────────────────────────────────────────────────────────────┘
  ├─ PUT  <P>/progress/<task_id>.json     progress (about every 2 s, and immediately on stage changes)
  ├─ HEAD <P>/cancel/<task_id>            cancel signal (checked about every 5 s; the object existing means cancel)
  ├─ PUT  <P>/outputs/<task_id>/…         outputs (video / image / audio + request.json + result.json)
  └─ async result <P>/async/output/*.out (failures go to <P>/async/failure/)
        │
        ▼ NotificationConfig
  SNS kiloframe-success / -error ──(RawMessageDelivery)──▶ SQS kiloframe-notifications
                                                                  ▲
  Studio long-polls ReceiveMessage (outbound connections only) ───┘   (optional: e-mail subscription)
```

The raw SNS message is the JSON emitted by SageMaker; the main fields are `inferenceId` (the task_id), `invocationStatus` (`Completed` / `Failed`), `responseParameters.outputLocation` and `failureReason`. The Studio uses `inferenceId` to find the task and then reads the `.out` object. Progress objects are polled only while a task runs; completion is decided by the SQS notification, with S3 polling as a fallback.

## One-click deploy (Studio UI)

One-click deploy in the Studio settings runs the non-interactive scripts below on your machine (you can also run them in a terminal). Every script is idempotent (re-running reuses existing resources) and supports `--region` and `--profile`; all except `infra/adopt_endpoint.py` also support `--dry-run` (read-only checks plus the plan). Progress goes to STDERR (prefix `[kiloframe] `); STDOUT carries only the last line: `MUSE_RESULT {json}` on success or `MUSE_ERROR {"error","hint"}` on failure (exit code 1).

| Step              | Script                                           | Resources created / reused                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Base resources | `infra/prepare.py`                               | Private S3 bucket (default `sagemaker-<region>-<account>`; an existing bucket is reused and modified: all four Block Public Access settings, SSE-S3 only if it has no default encryption, a TLS-only `Deny` statement appended to its bucket policy, Intelligent-Tiering lifecycle rules for the Studio prefixes); execution role `KiloframeSageMakerRole` (policy version 4, see [IAM](#iam)); SNS + SQS |
| 2. Image          | `infra/build_image.py --flavor <flavor>`         | ECR repository `kiloframe-<flavor>`, CodeBuild project `kiloframe-<flavor>-build` and role `KiloframeCodeBuildRole`; an existing image is reused when the sources have not changed                                                                                                                                                                                                                        |
| 3. Weights        | `infra/stage_weights.py --key <key>`             | Copies Hugging Face weights file by file to `s3://<bucket>/<P>/weights/<key>/` from inside CodeBuild                                                                                                                                                                                                                                                                                                      |
| 4a. Image         | `image/deploy_image.py …`                        | Async endpoint `kiloframe-image-<timestamp>` (default `ml.g7.2xlarge`)                                                                                                                                                                                                                                                                                                                                    |
| 4b. Video         | `video/deploy_video.py --image-uri <image> …`    | Async endpoint `kiloframe-video-<timestamp>` (`--runtime sdcpp` default `ml.g7.4xlarge`, `--runtime avatar` default `ml.g7e.4xlarge`)                                                                                                                                                                                                                                                                     |
| 4c. Music         | `music/deploy_music.py --image-uri <image> …`    | Async endpoint `kiloframe-music-<timestamp>` (default `ml.g7.2xlarge`; `ml.g7e.2xlarge` for XL-sft)                                                                                                                                                                                                                                                                                                       |
| Adopt             | `infra/adopt_endpoint.py --endpoint-name <name>` | After a local interruption: waits for InService and finishes the scale-to-zero / keep-warm setup                                                                                                                                                                                                                                                                                                          |
| Delete            | `cleanup.py --endpoint-name <name> [--yes]`      | Without `--yes` only prints the plan; with `--yes` deletes only that endpoint and its config, models, autoscaling policies, scheduled actions and alarm                                                                                                                                                                                                                                                   |

Every Endpoint, EndpointConfig and Model is tagged `kiloframe:module = image|video|music`.

### Build flavors (`infra/build_image.py`)

| Flavor       | Module | ECR repository         | CodeBuild project            | Packaged directories / files                                                                                                                       |
| ------------ | ------ | ---------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `image`      | image  | `kiloframe-image`      | `kiloframe-image-build`      | `image/byoc/` + `image/image_runner.py` `upscale.py` `cutout.py` + `common/studio_runtime.py`; build arg `DIFFUSERS_REF` (pinned diffusers commit) |
| `video`      | video  | `kiloframe-video`      | `kiloframe-video-build`      | `video/sdcpp/` + `image/upscale.py` + `common/studio_runtime.py`                                                                                   |
| `video-plus` | video  | `kiloframe-video-plus` | `kiloframe-video-plus-build` | same as `video`, build arg `MUSE_EXTRAS=upscale,lipsync,speech,separate` (adds a PyTorch runtime)                                                  |
| `avatar`     | video  | `kiloframe-avatar`     | `kiloframe-avatar-build`     | `avatar/` + `common/studio_runtime.py`; build arg `INFINITETALK_REF` (pinned commit)                                                               |
| `music`      | music  | `kiloframe-music`      | `kiloframe-music-build`      | `music/` + `common/studio_runtime.py`; build arg `ACESTEP_REF` (pinned ACE-Step 1.5 commit)                                                        |

Image tags are `src-<first 12 hex chars of the sha256 of sources + build args>`. `SDCPP_REF` for `video/sdcpp/Dockerfile` is pinned to stable-diffusion.cpp commit `58bb3c1b1cd4749e94e39f537e9adfce295dcaee` (`DEFAULT_SDCPP_REF` in `infra/build_image.py`, verified with Wan2.2 A14B GGUF); override it with `--sdcpp-ref`.

> **Cost warning**: an endpoint is billed per instance for as long as it is InService. Always use `--autoscale-to-zero` (scale to 0 when idle), and delete endpoints you no longer need in the Studio or with `cleanup.py --yes`. CodeBuild builds are billed per minute.

## Deployment order

```bash
pip install boto3==1.43.123   # the version locked in the runtime images
# 0) Base resources: bucket, execution role, SNS topics + SQS queue (idempotent)
python infra/prepare.py --region us-west-2 [--email you@example.com]
#    → MUSE_RESULT {"bucket","role_arn","success_topic_arn","error_topic_arn","queue_url","policy_version","created","reused"}

# 1) Image (preloads Z-Image-Turbo by default; one endpoint can switch model_id per request, one model resident at a time)
python image/deploy_image.py --region us-west-2 \
  --default-model Tongyi-MAI/Z-Image-Turbo --success-topic-arn <success> --error-topic-arn <error> --autoscale-to-zero
#    Upscale / cutout need the custom image: build_image.py --flavor image, then pass --image-uri <image_uri>

# 2) Video Wan2.2 (image + weights + endpoint)
python infra/build_image.py --region us-west-2 --flavor video-plus           # → MUSE_RESULT {"image_uri",...}
python infra/stage_weights.py --region us-west-2 --key wan22-a14b-q8         # → MUSE_RESULT {"weights_s3_uri",...}
python video/deploy_video.py --region us-west-2 --runtime sdcpp --video-model wan22 --gguf-quant Q8_0 \
  --image-uri <image_uri> --weights-s3-uri <weights_s3_uri> \
  --success-topic-arn <success> --error-topic-arn <error> --autoscale-to-zero

# 3) Digital human (InfiniteTalk)
python infra/build_image.py --region us-west-2 --flavor avatar
python infra/stage_weights.py --region us-west-2 --key infinitetalk
python video/deploy_video.py --region us-west-2 --runtime avatar --image-uri <image_uri> --weights-s3-uri <weights_s3_uri> \
  --success-topic-arn <success> --error-topic-arn <error> --autoscale-to-zero

# 4) Music (ACE-Step 1.5; for XL-sft use --key ace-step-15-xl --dit-model acestep-v15-xl-sft --lm-model acestep-5Hz-lm-4B --instance-type ml.g7e.2xlarge)
python infra/build_image.py --region us-west-2 --flavor music
python infra/stage_weights.py --region us-west-2 --key ace-step-15
python music/deploy_music.py --region us-west-2 --runtime ace-step --image-uri <image_uri> --weights-s3-uri <weights_s3_uri> \
  --success-topic-arn <success> --error-topic-arn <error> --autoscale-to-zero
```

The last STDOUT line of every deploy script is `MUSE_RESULT {"model","module","endpoint_name","bucket","region","s3_prefix","instance_type","autoscale_to_zero","status",…}` (a readable summary goes to STDERR). The Studio's auto-detect and one-click deploy fill the settings in from it.
Execution role resolution: `--role-arn` > `KiloframeSageMakerRole` (created by prepare.py) > pre-rename role > `sagemaker_execution_role`.

Common flags: `--instance-type`, `--instance-count`, `--endpoint-name`, `--bucket` (default `sagemaker-<region>-<account>`), `--s3-prefix`, `--include-inference-response`, `--max-capacity`, `--no-wait`, `--weights-s3-uri`, `--keep-warm`.
The **Hugging Face token** is read from the `HF_TOKEN` environment variable, then `~/.cache/huggingface/token` (never from a command-line flag, so it stays out of process lists and shell history), and is written to the Model environment. It is always masked in logs, but anyone with `sagemaker:DescribeModel` can read it.

### Image deploy flags (`image/deploy_image.py`)

| Flag                           | Description                                                                                                                                                                 |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--default-model`              | Model preloaded at start (default `Tongyi-MAI/Z-Image-Turbo`; built-in presets: `Tongyi-MAI/Z-Image-Turbo`, `black-forest-labs/FLUX.2-klein-4B`; any diffusers model works) |
| `--pipeline`                   | diffusers pipeline class of `--default-model` when it has no built-in preset, e.g. `ModularPipeline`                                                                        |
| `--quant bf16\|fp8\|int8\|nf4` | Weight quantization of transformer + text encoder (default `bf16`; `fp8` needs L4 / L40S / H100)                                                                            |
| `--cpu-offload`                | `enable_model_cpu_offload()` (slower, less VRAM)                                                                                                                            |
| `--image-uri`                  | Override the container (default: AWS PyTorch inference DLC)                                                                                                                 |

### Video deploy flags (`video/deploy_video.py`)

| Flag                                              | Description                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--runtime sdcpp`                                 | stable-diffusion.cpp image (flavor `video` / `video-plus`); the container env `MUSE_VIDEO_MODEL` selects the runner                                                                                                                                                                                    |
| `--runtime avatar` / `--video-model infinitetalk` | Digital-human image (flavor `avatar`)                                                                                                                                                                                                                                                                  |
| `--video-model wan22`                             | Wan2.2 A14B (default): `wan-t2v` / `wan-i2v`, 16 fps, up to 81 frames (about 5 s), 480p / 720p                                                                                                                                                                                                         |
| `--gguf-quant`                                    | Denoiser quantization (default `Q8_0`); must match the files in the staged weights, e.g. `Q8_0`, `Q4_K_M`                                                                                                                                                                                              |
| `--wan-steps`                                     | Sampling steps (default 20)                                                                                                                                                                                                                                                                            |
| `--weights-s3-uri` / `--model-s3-uri`             | Staged weights, mounted at `/opt/ml/model`                                                                                                                                                                                                                                                             |
| `--volume-size-gb`                                | EBS size. Default 500, but when left at 500 the `sdcpp` and `avatar` runtimes use 200. Not sent at all on NVMe-only instance types (`ml.g5`, `ml.g6e`, `ml.g7`, `ml.g7e`, `ml.p4d`, `ml.p4de`, `ml.p5`, `ml.p5e`, `ml.p5en`), so the defaults `ml.g6e.2xlarge` / `ml.g7e.4xlarge` use instance storage |

### Music deploy flags (`music/deploy_music.py`)

| Flag                           | Description                                                                                                                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--runtime ace-step`           | Public music image (flavor `music`)                                                                                                                                    |
| `--dit-model`                  | `acestep-v15-turbo` (default, 8 steps) / `acestep-v15-sft` / `acestep-v15-base` / `acestep-v15-xl-turbo` / `acestep-v15-xl-sft`; must be present in the staged weights |
| `--lm-model`                   | 5Hz LM planner: `acestep-5Hz-lm-1.7B` (default) / `acestep-5Hz-lm-0.6B` / `acestep-5Hz-lm-4B` (XL key) / `none`                                                        |
| `--memory auto\|full\|offload` | `auto` (default): offload idle models to CPU when the GPU has less memory than the selected configuration needs                                                        |
| `--max-seconds`                | Upper bound for `duration_seconds` (default 600; ACE-Step supports 10–600 s)                                                                                           |
| `--weights-s3-uri`             | Required: `infra/stage_weights.py --key ace-step-15` (about 10 GB) or `ace-step-15-xl` (about 38 GB); the container never downloads weights at startup                 |

Request / result: `request.style` (→ ACE-Step caption / tags), `request.lyrics`, optional `request.duration_seconds`, `seed`, `variations` (1–4) and `output_format` (flac / wav / mp3). The result has `model: "music"`, `audio` + `audios` (one entry per variation) and `warnings`. Score-planning fields (`cot` / `abc` / `cfg_scale` / `*_sampling`) are ignored with a note in `warnings`; `mode: "plan"` fails (this runtime has no `score` capability, and `/ping` reports `capabilities: ["generate"]`). Progress: loading → planning (LM) → denoising (per diffusion step, `unit: "steps"`) → decoding → uploading; the cancel signal is checked at every step.

Dependency locks: `music/constraints/system.txt` is a full lock (`pkg==version`) produced by `infra/lock_deps.py` from the log of a successful CodeBuild build; do not edit it by hand. After intentionally changing a pin in a Dockerfile, run `python infra/lock_deps.py --flavor music --region <r>` again and rebuild. The other images use the same mechanism (`<dir>/constraints/`).

`video/sdcpp/serve.py` selects the generation runner from `MUSE_VIDEO_MODEL` (`KILOFRAME_VIDEO_MODEL` is accepted too): `wan22` (default) → `wan_runner.py`. If the requested runner is not in the image, the container fails at startup with the reason. Shared sd-cli helpers (locating sd-cli, probing flags, parsing progress, explaining failures, webm→mp4, ffprobe) live in `video/sdcpp/sd_common.py`.

## Optional extensions (`sagemaker/extensions/`, if present)

The deploy and build scripts have an optional extension mechanism: if a `sagemaker/extensions/<name>/` directory is present, an extension there can register extra build flavors (`flavors.py`), add runner files to the video image (`sdcpp/`), and add runtimes, video models, flags and defaults to `video/deploy_video.py` and `music/deploy_music.py` (`deploy_ext.py`). Its tests run with `pnpm test:extensions`, which skips when the directory is absent. This sample does not include any extension; the code and tests work unchanged without the directory.

## Instance sizing

| Module        | Default instance                   | Alternative            | Notes                                                                                                                                                 |
| ------------- | ---------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Image         | ml.g7.2xlarge (32 GB)              | ml.g7e.2xlarge (96 GB) | 32 GB is enough for Z-Image-Turbo / FLUX.2 klein 4B; larger models need the 96 GB g7e or `--cpu-offload`                                              |
| Video         | ml.g7.4xlarge (32 GB, 64 GB RAM)   | ml.g7e.4xlarge         | Wan2.2 A14B Q8_0: two experts of about 15.4 GB each with `--offload-to-cpu`; the `video-plus` capabilities share the GPU sequentially with generation |
| Digital human | ml.g7e.4xlarge (96 GB, 128 GB RAM) |                        | InfiniteTalk (Wan2.1-I2V-14B-480P base), weights about 93 GB                                                                                          |
| Music         | ml.g7.2xlarge (32 GB)              | ml.g7e.2xlarge         | ACE-Step 1.5 turbo + LM 1.7B (weights about 10 GB); XL-sft + LM 4B (about 38 GB) on the 96 GB g7e                                                     |

Only the ml.g7 / ml.g7e families are used by default (`DEPLOY_INSTANCE_FAMILIES` in `shared/index.ts`): g5 / g6 / g6e capacity for async endpoints is often unavailable. Any instance type can still be passed with `--instance-type`.

## Interface contract (used by the Studio)

All modules share these S3 keys (`P` is the module prefix): `P/input/<task_id>.json`, `P/outputs/<task_id>/…`, `P/progress/<task_id>.json`, `P/cancel/<task_id>`.

### Progress (all modules)

```json
{
  "task_id": "...",
  "model": "image|video|music",
  "status": "running|succeeded|failed|cancelled",
  "stage": "…",
  "stage_label": "…",
  "progress": 0.43,
  "completed": 12,
  "total": 40,
  "unit": "steps|tokens|null",
  "tokens_per_second": null,
  "elapsed": 31.2,
  "message": "...",
  "updated_at": "2026-11-02T12:00:00.000Z"
}
```

Stage ranges within the overall progress:

- Video (Wan2.2): loading 0–5%, encoding 5–10%, denoising 10–90% (steps of the high-noise + low-noise experts combined), decoding 90–97%, uploading 97–100%.
- Image: loading 0–15%, denoising 15–95% (per step), uploading 95–100%.

Overall progress never decreases.

### Video (Wan2.2, stable-diffusion.cpp)

**Payload**

```json
{
  "task_id": "uuid",
  "model": "video",
  "request": {
    "task": "wan-t2v|wan-i2v",
    "prompt": "…",
    "negative_prompt": null,
    "target": { "short_edge": 480, "aspect_ratio": "16:9|9:16|1:1|4:3|3:4|21:9|3:2|2:3", "duration_seconds": 5 },
    "conditions": [{ "type": "image", "role": "keyframe", "frame_index": 0, "uri": "s3://…" }],
    "steps": 20,
    "seed": 42
  },
  "output": { "bucket": "b", "prefix": "video/outputs/<task_id>" },
  "progress": { "bucket": "b", "key": "video/progress/<task_id>.json" },
  "cancel": { "bucket": "b", "key": "video/cancel/<task_id>" }
}
```

- `wan-i2v` needs a first-frame image with `frame_index: 0`. Short edge 480 or 720, width and height are multiples of 16; frames = duration × 16 rounded to 4k+1, at most 81.
- The same endpoint also accepts `task` = `upscale` / `lipsync` / `tts` / `asr` / `separate` (only the `video-plus` image; `capabilities` on `/ping` lists what is available). The request fields are documented at the top of `image/upscale.py`, `video/sdcpp/lipsync.py`, `speech.py`, `cosy.py` and `separate.py`. The digital-human endpoint takes `task: "avatar"` (see `avatar/runner.py`).

**Result**

```json
{
  "task_id": "...",
  "model": "video",
  "mode": "wan-t2v|wan-i2v",
  "status": "succeeded|failed|cancelled",
  "video": { "s3_uri": "s3://b/video/outputs/<id>/video.mp4", "format": "mp4", "seconds": 5.06, "width": 848, "height": 480, "fps": 16 },
  "artifacts_prefix": "s3://b/video/outputs/<id>/",
  "variant": { "runtime": "sdcpp", "model": "wan2.2-a14b", "quant": "Q8_0" },
  "timing": { "e2e_seconds": 412.3 },
  "error": null
}
```

### Image (diffusers)

**Payload**

```json
{
  "task_id": "uuid",
  "model": "image",
  "request": {
    "model_id": "Tongyi-MAI/Z-Image-Turbo",
    "prompt": "...",
    "negative_prompt": null,
    "width": 1024,
    "height": 1024,
    "steps": 9,
    "guidance_scale": null,
    "seed": 42,
    "num_images": 1,
    "image": null
  },
  "output": { "bucket": "b", "prefix": "image/outputs/<task_id>" },
  "progress": { "bucket": "b", "key": "image/progress/<task_id>.json" },
  "cancel": { "bucket": "b", "key": "image/cancel/<task_id>" }
}
```

- Width and height must be multiples of 16 within 256–2048 (default 1024); `num_images` is 1–4. Without `steps` / `guidance_scale` the preset defaults apply: Z-Image-Turbo 9 steps, guidance 0; FLUX.2 klein 4 steps. Models without a built-in preset can pass `"pipeline": {"pipeline": "<diffusers class>", "modular": false}`.
- Passing `image` (s3 / https / data URI) switches to edit mode, where the output size follows the source image.
- `task: "upscale"` and `task: "cutout"` run Real-ESRGAN / SwinIR and BiRefNet instead (custom `image` flavor only; see `image/upscale.py` and `image/cutout.py`).

**Result**

```json
{
  "task_id": "...",
  "model": "image",
  "mode": "generate|edit",
  "model_id": "Tongyi-MAI/Z-Image-Turbo",
  "status": "succeeded",
  "images": [{ "s3_uri": "s3://b/image/outputs/<id>/image_0.png", "format": "png", "width": 1024, "height": 1024 }],
  "seed": 42,
  "artifacts_prefix": "s3://b/image/outputs/<id>/",
  "timing": {},
  "error": null
}
```

## IAM

**Endpoint execution role** `KiloframeSageMakerRole` (created by `infra/prepare.py`, role policy version 4; the Studio re-applies the policy before deploying when its recorded version is older):

- Trust policy: `sagemaker.amazonaws.com` with an `aws:SourceAccount` condition for your account (confused-deputy protection; added to an existing role when the caller is allowed to update it).
- S3 objects: `s3:GetObject` / `s3:PutObject` / `s3:AbortMultipartUpload` / `s3:ListMultipartUploadParts` on the Studio prefixes of the bucket only — `image/`, `video/`, `music/` and also the legacy prefixes `h3/` and `yue2/`, which hold weights and outputs created before the rename (the grant is kept so that data stays readable; it is not needed for new data).
- `s3:ListBucket` and `s3:GetBucketLocation` on that one bucket. `ListBucket` makes a HEAD on a missing cancel object return 404 instead of 403; it carries no `s3:prefix` condition because SageMaker validates the role with an unprefixed ListBucket on CreateEndpoint.
- ECR: `ecr:GetAuthorizationToken`, and image pull only from `repository/kiloframe-*` and the legacy `repository/muse-*` (images built before the rename) in your account, plus any repository of the AWS Deep Learning Containers account of the region (`763104351884` in most regions, see `DLC_ACCOUNTS` in `common/deploy_common.py`).
- CloudWatch Logs for `/aws/sagemaker/*`, `cloudwatch:PutMetricData`, and `sns:Publish` on the two notification topics.
- The bucket itself (not the role) gets a `KiloframeDenyInsecureTransport` statement appended to its bucket policy that denies any request without TLS; other statements are kept. Default encryption SSE-S3 is set only if the bucket has none (an existing, e.g. KMS, configuration is left as it is).

**IAM user / role used by the Studio** (least privilege):

- `sagemaker:InvokeEndpointAsync`, `sagemaker:DescribeEndpoint`, `sagemaker:DescribeEndpointConfig`, `sagemaker:UpdateEndpointWeightsAndCapacities`: limited to the module endpoint / endpoint-config ARNs; `sagemaker:ListEndpoints` (not resource-scoped).
- `s3:GetObject` (also used for HEAD requests), `s3:PutObject`, `s3:DeleteObject`: `arn:aws:s3:::<bucket>/image/*`, `/video/*`, `/music/*` (plus `/h3/*`, `/yue2/*` for data created before the rename), and `s3:ListBucket` on the bucket. `HeadBucket` (used by auto-detect) is authorized by `s3:ListBucket` and fails if that permission carries an `s3:prefix` condition.
- `sqs:ReceiveMessage`, `sqs:DeleteMessage` (also covers `DeleteMessageBatch`), `sqs:GetQueueAttributes`: limited to the `kiloframe-notifications` queue; `sqs:ListQueues` (auto-detect, not resource-scoped).
- `application-autoscaling:DescribeScalingActivities`, `cloudwatch:GetMetricStatistics`, `servicequotas:ListServiceQuotas`: not resource-scoped.
- `sts:GetCallerIdentity` (needs no policy; always allowed).

The deploy scripts need broader permissions (create Model / EndpointConfig / Endpoint, `iam:PassRole`, S3, SNS / SQS, Application Auto Scaling, CloudWatch, and ECR / CodeBuild for images); keep them separate from the Studio's day-to-day credentials.

## Cleanup

```bash
python cleanup.py --region us-west-2 --endpoint-name <name>                 # plan: MUSE_RESULT {"plan":[...]}, deletes nothing
python cleanup.py --region us-west-2 --endpoint-name <name> --yes           # delete endpoint, config, model, autoscaling
python cleanup.py --region us-west-2 --notifications-prefix kiloframe --yes # delete the shared SNS topics and SQS queue
```

The shared topics are deleted only with `--notifications-prefix`; deleting a single endpoint never touches them. Data in S3 and the IAM role / bucket from `infra/prepare.py` are never deleted.

## Local worker (optional; the Studio uses the cloud by default)

- `python image/local_worker.py --payload job.json --out-dir out/`: image jobs on a local GPU.

STDOUT is JSON lines: several `{"type":"progress",…}` lines, then one `{"type":"result",…}`. Exit code 0 means success, 2 cancelled, 1 failed. To cancel, create `<out-dir>/CANCEL` or send SIGTERM.

## Licences

- Wan2.2 A14B, InfiniteTalk, Z-Image-Turbo, FLUX.2 klein 4B: Apache-2.0. ACE-Step 1.5: MIT. Check the licence of any other model you deploy.
- The licences of the additional models in the video and image images (LatentSync, Qwen3-TTS / ASR, Fun-CosyVoice3, Mel-Band RoFormer, Demucs, Real-ESRGAN, SwinIR, BiRefNet) are described at the top of their files.
- The code in this directory is adapted from aws-samples (MIT-0).

## Tests

```bash
pnpm test:sagemaker     # public tests: cd /tmp && python3 -I sagemaker/tests/<test>.py, one at a time
pnpm test:extensions    # optional extensions, if present: sagemaker/extensions/*/tests/test_*.py (skipped when the directory is absent)
```

The tests use fake boto3 / sd-cli / diffusers and need no GPU, network or AWS; all tests pass without the optional `sagemaker/extensions/` directory.

## Cold-start optimizations (default)

With scale-to-zero enabled, every start from 0 has to prepare a fresh instance. The figures below are rough
estimates from this sample's own deployments in us-west-2 (2026-10/11, g7 / g7e instances, weights of 10–93 GB); they
are not benchmarks and vary with instance type, image size, weights size and region:

| Phase                     | Before                                    | After          | How                                                                                                         |
| ------------------------- | ----------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------- |
| Trigger scale-out         | 2–3 min                                   | about 1–2 min  | The `HasBacklogWithoutCapacity` alarm fires on 1 datapoint (60 s); scale-out cooldown 120 s                 |
| Pull image / install deps | 10–20 min (DLC + pip install at startup)  | 3–8 min        | Custom images with dependencies preinstalled (`infra/build_image.py`)                                       |
| Download weights          | 3–20 min (Hugging Face over the internet) | about 1–5 min  | Weights staged in same-region S3, copied to `/opt/ml/model` via ModelDataSource before the container starts |
| Quantization              | at load time                              | pre-quantized  | GGUF files are pre-quantized; diffusers fp8 / int8 / nf4 still quantize from local BF16 at load time        |
| Total                     | about 15–30 min                           | about 5–10 min | Use `--keep-warm` when you need zero wait                                                                   |

### Staging weights in S3: `infra/stage_weights.py`

```bash
python infra/stage_weights.py --region us-west-2 --key zimage               # built-in: zimage flux2-klein wan22-a14b-q8 infinitetalk ace-step-15 ace-step-15-xl
python infra/stage_weights.py --region us-west-2 --key my-model --spec-file weights.json   # weights list from a model config
python infra/stage_weights.py --region us-west-2 --key custom-my-model --repo org/model --module image \
    --allow-patterns "*.json,*.safetensors"                                  # custom model
python infra/stage_weights.py --region us-west-2 --list                     # list staged weights (read-only)
python infra/stage_weights.py --region us-west-2 --delete --key zimage [--yes]
```

- Layout: `s3://<bucket>/<image|video|music>/weights/<key>/`; on completion `_MUSE_COMPLETE.json` is written (repos, commits, size, time). Re-running with unchanged revisions is skipped (`--force` copies again). Complete copies under pre-rename prefixes are reused too.
- The copy runs **inside AWS**: CodeBuild project `kiloframe-stage-weights` (BUILD_GENERAL1_LARGE), file by file (download → upload to S3 → delete), never through your machine and never filling the build disk.
- New resources: IAM role `KiloframeWeightsStagingRole` (only: `s3:PutObject` / `s3:GetObject` / `s3:AbortMultipartUpload` on `<prefix>/weights/*` and `s3:ListBucket` limited to that prefix, its own CodeBuild logs, `ssm:GetParameter(s)` on the parameter below, and `kms:Decrypt` restricted with `kms:ViaService` to SSM in the region so the SecureString can be decrypted); SSM SecureString `/kiloframe/hf-token` (written when an HF token is available and handed to CodeBuild as PARAMETER_STORE, so it never appears in plaintext environment variables or logs).
- Deploy with `--weights-s3-uri s3://…/weights/<key>/`: the image module serves that model from the local directory (other model_ids still come from Hugging Face); video reads the GGUF files under `/opt/ml/model` (`VIDEO_WEIGHTS_DIR`); digital human reads `AVATAR_WEIGHTS_DIR`; music reads `MUSIC_WEIGHTS_DIR` (with a writable symlinked copy under `/tmp`, because ACE-Step rewrites model code in the checkpoint directory).
- Gated models need their licence accepted on the Hugging Face model page first; otherwise the script fails with a hint.
- Cost: S3 storage (tens of GB, a few dollars per month) plus the CodeBuild minutes of each copy.

### Keeping instances warm: `--keep-warm`

Supported by every deploy script and by `infra/adopt_endpoint.py`:

| Value            | Behaviour                                                                                                                                                                                                                  | Cost                                                         |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `none` (default) | Scale to 0 when idle                                                                                                                                                                                                       | Close to 0 when unused; the first request needs a cold start |
| `workhours`      | Keep 1 instance during `--work-hours 9-19 --work-days MON-FRI --timezone Asia/Shanghai` (the defaults), scale to 0 otherwise (Application Auto Scaling scheduled actions `kiloframe-<endpoint>-warm-start` / `-warm-stop`) | Billed during working hours only                             |
| `always`         | Keep at least 1 instance (MinCapacity=1)                                                                                                                                                                                   | Billed 24×7                                                  |

`--keep-warm` turns on `--autoscale-to-zero` automatically; `cleanup.py` also deletes these scheduled actions.
