# Muse Studio · music (YuE2-3B) SageMaker image: every Python dependency is baked in, so a cold start never pip-installs.
# Built in-region by CodeBuild:  python infra/build_image.py --flavor yue2 --region <r>
# Build context = archive mirroring sagemaker/: common/studio_runtime.py, extensions/yue2/code/yue2_runner.py, extensions/yue2/byoc/*
# Model weights are NOT in the image: they come from S3 (ModelDataSource -> /opt/ml/model) or Hugging Face at startup.
# checkov:skip=CKV_DOCKER_2: SageMaker ignores Docker HEALTHCHECK; it health-checks the container with GET /ping on port 8080 (serve.py)
# checkov:skip=CKV_DOCKER_3: SageMaker BYOC runs the image as root by contract and mounts /opt/ml (model, input, output) at run time; a non-root USER could not write there
FROM nvcr.io/nvidia/cuda:12.8.1-cudnn-runtime-ubuntu22.04

# ---- pinned versions (YuE2 wheel 0.1.5 requirements) ----
ARG PYTHON=python3.11
ARG TORCH_VERSION=2.10.0
ARG TORCH_INDEX=https://download.pytorch.org/whl/cu128
ARG YUE2_REPO=m-a-p/YuE2-3B
ARG YUE2_WHEEL=yue2_infer-0.1.5-py3-none-any.whl

ENV DEBIAN_FRONTEND=noninteractive PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 HF_HOME=/tmp/hf
RUN apt-get update && apt-get install -y --no-install-recommends software-properties-common ca-certificates \
    && add-apt-repository -y ppa:deadsnakes/ppa && apt-get update \
    && apt-get install -y --no-install-recommends ${PYTHON} ${PYTHON}-venv ffmpeg libsndfile1 \
    && apt-get clean && rm -rf /var/lib/apt/lists/* \
    && ${PYTHON} -m venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH
# 依赖锁定（infra/lock_deps.py 从上一次成功构建生成）：Dockerfile 里改了固定版本就重新生成，否则构建会因冲突直接失败
COPY extensions/yue2/byoc/constraints/ /opt/constraints/
ENV PIP_CONSTRAINT=/opt/constraints/system.txt

RUN pip install --upgrade pip \
    && pip install "torch==${TORCH_VERSION}" --index-url ${TORCH_INDEX} \
    && pip install huggingface-hub==0.36.2 boto3 \
    && python -c "from huggingface_hub import hf_hub_download as d; print(d('${YUE2_REPO}', '${YUE2_WHEEL}', local_dir='/tmp/wheel'))" \
    && pip install /tmp/wheel/${YUE2_WHEEL} \
        transformers==4.57.6 safetensors==0.7.0 tiktoken==0.12.0 numpy==2.2.6 soundfile==0.13.1 accelerate==1.13.0 \
    && rm -rf /tmp/wheel /root/.cache \
    && python -c "import torch, yue2, soundfile, boto3; print('torch', torch.__version__)"

COPY common/studio_runtime.py /opt/program/code/studio_runtime.py
COPY extensions/yue2/code/yue2_runner.py /opt/program/code/yue2_runner.py
COPY extensions/yue2/byoc/serve.py /opt/program/serve.py

# SageMaker runs `docker run <image> serve`
RUN printf '#!/bin/sh\nexec python /opt/program/serve.py\n' > /usr/local/bin/serve && chmod +x /usr/local/bin/serve
EXPOSE 8080
ENTRYPOINT []
CMD ["serve"]
