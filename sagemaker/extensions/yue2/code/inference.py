"""SageMaker Async Inference handler for m-a-p/YuE2-3B.

Adapted from aws-samples/inference-audiocraft-musicgen-on-amazon-sagemaker (musicgen inference.py):
same model_fn / predict_fn structure, served by the AWS PyTorch inference DLC (TorchServe +
sagemaker-inference toolkit). The payload/result/progress contract is documented in README.md.
"""

import json
import logging
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import yue2_runner  # noqa: E402

logger = logging.getLogger(__name__)
logging.basicConfig(level=os.environ.get("YUE2_LOG_LEVEL", "INFO"))


def model_fn(model_dir, context=None):
    """Loads the YuE2 pipeline once per worker (weights are fetched from Hugging Face / HF_HOME cache)."""
    return yue2_runner.load_pipeline()


def input_fn(request_body, request_content_type="application/json", context=None):
    if isinstance(request_body, (bytes, bytearray)):
        request_body = request_body.decode("utf-8")
    if request_content_type and "json" not in request_content_type:
        raise ValueError(f"Unsupported content type: {request_content_type}")
    return json.loads(request_body)


def predict_fn(data, model, context=None):
    """Generates a song (or only the ABC plan) and uploads outputs to S3."""
    task_id = str(data.get("task_id") or "unknown")
    try:
        storage = yue2_runner.S3Storage(data)
    except Exception as exc:
        logger.exception("invalid payload: %s", exc)
        return {
            "task_id": task_id,
            "mode": data.get("mode", "generate"),
            "status": "failed",
            "audio": None,
            "abc": None,
            "artifacts_prefix": None,
            "timing": {},
            "truncated": {},
            "error": f"{type(exc).__name__}: {exc}",
        }
    result = yue2_runner.run_job(model, data, storage)
    logger.info("end predict_fn %s: %s", task_id, result["status"])
    return result


def output_fn(prediction, accept="application/json", context=None):
    return json.dumps(prediction, ensure_ascii=False, default=str)
