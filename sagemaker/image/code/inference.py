"""SageMaker Async Inference handler for open-source text-to-image models (diffusers).

Same model_fn / input_fn / predict_fn / output_fn structure as the original MusicGen sample handler,
served by the AWS PyTorch inference DLC. deploy_image.py copies image_runner.py and studio_runtime.py
next to this file inside model.tar.gz.
"""

import json
import logging
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import image_runner  # noqa: E402
import studio_runtime as rt  # noqa: E402

logger = logging.getLogger(__name__)
logging.basicConfig(level=os.environ.get("IMAGE_LOG_LEVEL", "INFO"))


def model_fn(model_dir, context=None):
    """Pre-load the default model so the first request does not pay the load time."""
    model_id = image_runner.DEFAULT_MODEL
    preset = image_runner.default_preset()
    if os.environ.get("IMAGE_PRELOAD", "1") == "1":
        image_runner.load_pipeline(model_id, preset, image_runner.DEFAULT_QUANT)
    return {"default_model": model_id, "quant": image_runner.DEFAULT_QUANT}


def input_fn(request_body, request_content_type="application/json", context=None):
    if isinstance(request_body, (bytes, bytearray)):
        request_body = request_body.decode("utf-8")
    if request_content_type and "json" not in request_content_type:
        raise ValueError(f"Unsupported content type: {request_content_type}")
    return json.loads(request_body)


def predict_fn(data, model, context=None):
    task_id = str(data.get("task_id") or "unknown")
    try:
        storage = rt.S3Storage(data, default_prefix="image")
    except Exception as exc:
        logger.exception("invalid payload: %s", exc)
        return rt.failed_result(task_id, "image", "generate", f"{type(exc).__name__}: {exc}", images=[])
    result = image_runner.run_job(data, storage)
    logger.info("end predict_fn %s: %s", task_id, result["status"])
    return result


def output_fn(prediction, accept="application/json", context=None):
    return json.dumps(prediction, ensure_ascii=False, default=str)
