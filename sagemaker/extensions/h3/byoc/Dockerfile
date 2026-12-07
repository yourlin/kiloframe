# MiniMax-H3 on SageMaker Async Inference: official SGLang image + a stdlib /ping,/invocations adapter.
# Build context: the sagemaker/ directory.  CodeBuild: extensions/h3/byoc/buildspec.yml (infra/build_image.py --flavor h3-sglang)
#   docker build -f extensions/h3/byoc/Dockerfile -t h3-sagemaker .
# SGLANG_IMAGE: pin a tag that the SGLang MiniMax-H3 cookbook lists as supported
# (https://docs.sglang.io/cookbook/diffusion/MiniMax/MiniMax-H3). "latest" is only a placeholder.
# checkov:skip=CKV_DOCKER_2: SageMaker ignores Docker HEALTHCHECK; it health-checks the container with GET /ping on port 8080 (serve.py)
# checkov:skip=CKV_DOCKER_3: SageMaker BYOC runs the image as root by contract and mounts /opt/ml (model, input, output) at run time; a non-root USER could not write there
# checkov:skip=CKV_DOCKER_7: SGLANG_IMAGE is set per build (buildspec / infra/build_image.py --sglang-image); no supported tag is pinned yet (TODO in flavors.py)
ARG SGLANG_IMAGE=lmsysorg/sglang:latest
# The base tag comes from the SGLANG_IMAGE build arg (see above); pin it there, not here
# nosemgrep: missing-image-version
FROM ${SGLANG_IMAGE}

ENV PYTHONUNBUFFERED=1 HF_HOME=/tmp/hf H3_VARIANTS=fl2va H3_NUM_GPUS=4 H3_CONDITION_MODE=path
RUN (command -v ffprobe >/dev/null || (apt-get update && apt-get install -y --no-install-recommends ffmpeg \
      && apt-get clean && rm -rf /var/lib/apt/lists/*)) && pip install --no-cache-dir boto3

COPY common/studio_runtime.py /opt/program/common/studio_runtime.py
COPY extensions/h3/h3_runner.py /opt/program/h3_runner.py
COPY extensions/h3/byoc/serve.py /opt/program/byoc/serve.py
COPY extensions/h3/byoc/entrypoint.sh /usr/local/bin/serve
RUN chmod +x /usr/local/bin/serve

EXPOSE 8080
ENTRYPOINT []
CMD ["serve"]
