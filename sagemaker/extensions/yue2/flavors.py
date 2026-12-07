"""Build flavor registered by the YuE2 extension (loaded by infra/build_image.py when this directory exists).

yue2  music (YuE2-3B)  extensions/yue2/byoc/  -> ECR kiloframe-yue2, project kiloframe-yue2-build, build source under music/build/
"""

FLAVORS = {
    "yue2": {
        "prefix": "music",
        "buildspec": "extensions/yue2/byoc/buildspec.yml",
        "compute": "BUILD_GENERAL1_LARGE",
        "dirs": ["extensions/yue2/byoc"],
        "files": ["common/studio_runtime.py", "extensions/yue2/code/yue2_runner.py"],
        "args": {},
    },
}
