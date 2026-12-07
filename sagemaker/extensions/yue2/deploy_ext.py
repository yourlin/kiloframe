"""YuE2 extension hooks (loaded by music/deploy_music.py when sagemaker/extensions/yue2/ exists).

music_main(argv) runs deploy_yue2.py with the same command line, so the studio can call either
music/deploy_music.py or extensions/yue2/deploy_yue2.py. music/deploy_music.py strips its own --runtime flag first.

MUSIC_RUNTIMES          runtimes this extension serves (music/deploy_music.py --runtime yue2 hands off here)
MUSIC_DEFAULT_RUNTIME   default --runtime of music/deploy_music.py while this extension is present, so model configs
                        written before the public music runtime existed (no --runtime in deployArgs) keep deploying YuE2
"""

import importlib.util
from pathlib import Path

_DEPLOY = Path(__file__).resolve().parent / "deploy_yue2.py"
MUSIC_RUNTIMES = ("yue2",)
MUSIC_DEFAULT_RUNTIME = "yue2"


def _load():
    spec = importlib.util.spec_from_file_location("deploy_yue2", _DEPLOY)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def music_main(argv=None):
    return _load().main(argv)
