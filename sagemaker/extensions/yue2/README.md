# YuE2 扩展（私有，不随公开示例发布）

本目录提供音乐模块：[m-a-p/YuE2-3B](https://huggingface.co/m-a-p/YuE2-3B)（歌词 + 风格 → 带人声的完整歌曲，48kHz 立体声，可编辑 ABC 乐谱）。
公开导出会去掉整个 `sagemaker/extensions/`；目录存在时：

| 文件                   | 由谁加载                | 作用                                                                                                       |
| ---------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| `deploy_yue2.py`       | Studio / 手动           | 音乐部署脚本（原 `sagemaker/deploy.py`，参数不变）；Endpoint 名 `kiloframe-music-<时间>`，S3 前缀 `music/` |
| `deploy_ext.py`        | `music/deploy_music.py` | `music_main(argv)`：公开的音乐入口把命令行原样交给 `deploy_yue2.py`                                        |
| `flavors.py`           | `infra/build_image.py`  | 注册构建 flavor `yue2`（ECR `kiloframe-yue2`，CodeBuild `kiloframe-yue2-build`，源码前缀 `music/build/`）  |
| `code/`                | `deploy_yue2.py`        | PyTorch DLC 的 `inference.py` + `yue2_runner.py` + `requirements.txt`（打进 model.tar.gz）                 |
| `byoc/`                | flavor `yue2`           | 预装依赖的自建镜像                                                                                         |
| `local/worker.py`      | 手动                    | 本机 24GB CUDA GPU 跑一次任务                                                                              |
| `notebooks/`、`utils/` | 手动                    | 部署 / 调用示例 notebook（`python extensions/yue2/notebooks/_make_notebooks.py` 重新生成）                 |
| `tests/`               | `pnpm test:extensions`  | 扩展自己的测试                                                                                             |

```bash
python extensions/yue2/deploy_yue2.py --region us-west-2 \
  --success-topic-arn <success> --error-topic-arn <error> --autoscale-to-zero
# 或者：python music/deploy_music.py …（同样的参数）
```

默认 `ml.g7.2xlarge`（32GB 显存，内存 32GB）；备选 `ml.g7e.2xlarge`（96GB 显存）。g5 / g6 / g6e 容量紧张，不再默认使用。需 24GB 显存（BF16）和 ≥24GB 内存；ml.g5.xlarge 内存不够。
`--weights-s3-uri` 指向预存权重时读 `/opt/ml/model/YuE2-3B` + `YuE2-Vae`（离线，不需要 HF token）；改名前预存在旧前缀下的权重 `infra/stage_weights.py` 会直接复用。

各阶段在总进度中的区间：loading 0–5%，planning 5–25%，semantic 25–75%，synthesizing 75–90%，decoding 90–97%，uploading 97–100%。

### 音乐 YuE2

**Payload**

```json
{
  "task_id": "uuid",
  "mode": "generate|plan",
  "request": { "style": "...", "lyrics": "[Verse]\n...", "cot": "full|melody|off", "seed": 831001, "abc": null, "cfg_scale": null },
  "abc_sampling": null,
  "semantic_sampling": { "temperature": 1.0, "max_tokens": 9000 },
  "output_format": "flac|wav|mp3",
  "output": { "bucket": "b", "prefix": "music/outputs/<task_id>" },
  "progress": { "bucket": "b", "key": "music/progress/<task_id>.json" },
  "cancel": { "bucket": "b", "key": "music/cancel/<task_id>" }
}
```

采样字段可以只给一部分：`temperature, top_p, top_k, repetition_penalty, penalty_window, min_tokens, max_tokens`。默认值：abc 为 `0.7/0.9/30/1.005/100/32/4096`，semantic 为 `1.0/0.95/100/1.2/50/200/9000`。

**Result**

```json
{
  "task_id": "...",
  "mode": "generate",
  "status": "succeeded|failed|cancelled",
  "audio": { "s3_uri": "s3://b/music/outputs/<id>/audio.flac", "format": "flac", "sample_rate": 48000, "seconds": 214.8 },
  "abc": "X:1 ...",
  "artifacts_prefix": "s3://b/music/outputs/<id>/",
  "timing": {},
  "truncated": { "abc": false, "semantic": false },
  "error": null
}
```

请求 mp3 但容器内没有 ffmpeg 时，回落为 flac，`format` 字段写实际格式。

## 许可

YuE2-3B 权重：**CC BY-NC 4.0**（仅限非商业用途）。
