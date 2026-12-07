"""H3 extension for video/deploy_video.py (loaded automatically when sagemaker/extensions/h3/ exists).

Adds MiniMaxAI/MiniMax-H3 (text/frames/references -> video + stereo audio) to the video deploy script:

  --runtime sglang   official BF16 on SGLang (flavor h3-sglang, extensions/h3/byoc/). SGLang's MiniMax-H3 cookbook uses
                     4 GPUs per variant (--num-gpus 4 --ulysses-degree 4) with 80GB-class GPUs. Default ml.p5.48xlarge
                     (8x H100 80GB: fits both variants with --variants fl2va,ref2va); alternative ml.p4de.24xlarge.
  --runtime sdcpp --video-model h3
                     EXPERIMENTAL low-VRAM GGUF (unsloth/MiniMax-H3-GGUF) on the public video image: build_image.py merges
                     extensions/h3/sdcpp/ext_h3_runner.py into flavor video / video-plus, serve.py loads it for
                     MUSE_VIDEO_MODEL=h3. Default ml.g7.4xlarge, text-to-video only (first/last frame only if sd-cli
                     supports it), short edge capped at 544px, quantized weights (--gguf-quant).

Without --runtime / --video-model the script keeps its previous defaults (sglang, h3) while this extension is present.
Weights (~150GB+ BF16) are pulled from Hugging Face at startup unless --weights-s3-uri / --model-s3-uri points to an
uncompressed S3 copy, which SageMaker mounts at /opt/ml/model.
License: MiniMax H3 Community License Agreement (not an OSI license) — review before use. The GGUF files are Model
Derivatives under that license (see the unsloth repo NOTICE).
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "common"))
import cli_contract as cli  # noqa: E402

RUNTIMES = ("sglang",)
VIDEO_MODELS = ("h3",)
DEFAULTS = {"runtime": "sglang", "video_model": "h3", "gguf_quant": "Q4_K"}
DEFAULT_QUANT = "Q4_K"
DEFAULT_INSTANCE = {"sglang": "ml.p5.48xlarge"}
GGUF_QUANTS = ["Q2_K", "UD-Q2_K_XL", "Q3_K", "UD-Q3_K_XL", "Q4_K", "Q5_0", "Q6_K", "Q8_0"]


def add_args(p):
    p.add_argument("--variants", default="fl2va", help="sglang: fl2va (t2va+fl2va) | ref2va | fl2va,ref2va (8 GPUs)")
    p.add_argument("--gpus-per-variant", type=int, default=4)
    p.add_argument(
        "--condition-mode",
        default="path",
        choices=["path", "presigned", "dataurl"],
        help="how condition media are passed to SGLang (path is safest: same host)",
    )
    p.add_argument("--expected-seconds", type=int, default=600, help="for progress estimation when SGLang has none")
    p.add_argument("--sglang-extra", default="", help="extra args for `sglang serve`")
    p.add_argument("--sdcpp-steps", type=int, default=8, help="--video-model h3 on sdcpp: denoising steps")
    p.add_argument(
        "--sdcpp-max-short-edge", type=int, default=544, help="--video-model h3 on sdcpp: short edge cap (px)"
    )


def check_quant(quant):
    """H3 only ships the published quants."""
    if quant not in GGUF_QUANTS:
        raise cli.UsageError(f"--gguf-quant for H3 must be one of {', '.join(GGUF_QUANTS)}")


def variants(args):
    return [v.strip() for v in getattr(args, "variants", "fl2va").split(",") if v.strip()]


def validate(args):
    if args.runtime == "sdcpp" and "ref2va" in args.variants:
        raise cli.UsageError("--runtime sdcpp only serves the fl2va denoiser (text-to-video)")
    vs = variants(args)
    if not vs or any(v not in {"fl2va", "ref2va"} for v in vs):
        raise cli.UsageError("--variants must be fl2va, ref2va or fl2va,ref2va")


def result_extra(args):
    return {"variants": variants(args)}


def log_notes(args):
    if args.runtime == "sdcpp":
        return ["H3 GGUF on sdcpp is EXPERIMENTAL — text-to-video, lower resolution"]
    return ["WARNING: multi-GPU instances such as ml.p5.48xlarge are very expensive while running"]


def build_env(args, hf_token):
    if args.runtime == "sdcpp":
        env = {
            "MUSE_VIDEO_MODEL": "h3",  # video/sdcpp/serve.py → ext_h3_runner
            "H3_RUNTIME": "sdcpp",
            "H3_GGUF_QUANT": args.gguf_quant,
            "H3_SDCPP_STEPS": str(args.sdcpp_steps),
            "H3_SDCPP_MAX_SHORT_EDGE": str(args.sdcpp_max_short_edge),
            "H3_SDCPP_OFFLOAD": "1",
            "H3_TIMEOUT_SECONDS": "3500",
            "HF_HOME": "/tmp/hf",  # nosec B108 - same HF_HOME as the image's Dockerfile ENV; the container's own cache dir, not a shared temp file
        }
        if args.model_s3_uri:
            env["H3_SDCPP_WEIGHTS_DIR"] = "/opt/ml/model"
    else:
        env = {
            "H3_VARIANTS": args.variants,
            "H3_NUM_GPUS": str(args.gpus_per_variant),
            "H3_CONDITION_MODE": args.condition_mode,
            "H3_EXPECTED_SECONDS": str(args.expected_seconds),
            "H3_TIMEOUT_SECONDS": "3500",
            "H3_HEALTH_TIMEOUT": "120",
            "HF_HOME": "/tmp/hf",  # nosec B108 - same HF_HOME as the image's Dockerfile ENV; the container's own cache dir, not a shared temp file
        }
        if args.model_s3_uri:
            env["H3_MODEL_PATH"] = "/opt/ml/model"
        if args.sglang_extra:
            env["H3_SGLANG_EXTRA"] = args.sglang_extra
    if hf_token:
        env["HF_TOKEN"] = hf_token
    return env
