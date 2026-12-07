"""Build flavor registered by the H3 extension (loaded by infra/build_image.py when this directory exists).

  h3-sglang  video (MiniMax-H3 BF16 on SGLang)  extensions/h3/byoc/  -> ECR kiloframe-h3-sglang, project kiloframe-h3-sglang-build

The H3 GGUF runner (sdcpp/ext_h3_runner.py) needs no flavor of its own: build_image.py merges extensions/*/sdcpp/ into
the public video / video-plus images (archive path video/sdcpp/ext/).
"""

DEFAULT_SGLANG_IMAGE = "lmsysorg/sglang:latest"  # TODO pin: a tag listed by the SGLang MiniMax-H3 cookbook

FLAVORS = {
    "h3-sglang": {
        "prefix": "video",
        "buildspec": "extensions/h3/byoc/buildspec.yml",
        "compute": "BUILD_GENERAL1_2XLARGE",
        "dirs": ["extensions/h3/byoc"],
        "files": ["common/studio_runtime.py", "extensions/h3/h3_runner.py"],
        "args": {"SGLANG_IMAGE": DEFAULT_SGLANG_IMAGE},
    },
}
