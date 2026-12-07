# H3 扩展（私有，不随公开示例发布）

本目录给视频模块加上 [MiniMaxAI/MiniMax-H3](https://huggingface.co/MiniMaxAI/MiniMax-H3)（文本/首尾帧/多模态参考 → 4–15s 视频 + 32kHz 立体声音频）。
公开导出会去掉整个 `sagemaker/extensions/`；目录存在时，公开脚本会自动加载这里的钩子：

| 文件                     | 由谁加载                | 作用                                                                                                                                                              |
| ------------------------ | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flavors.py`             | `infra/build_image.py`  | 注册构建 flavor `h3-sglang`（ECR `kiloframe-h3-sglang`，CodeBuild `kiloframe-h3-sglang-build`，源码前缀 `video/build/`）                                          |
| `sdcpp/ext_h3_runner.py` | `infra/build_image.py`  | flavor `video` / `video-plus` 构建时打进归档 `video/sdcpp/ext/`，镜像里是 `/opt/program/ext_h3_runner.py`；`video/sdcpp/serve.py` 在 `MUSE_VIDEO_MODEL=h3` 时加载 |
| `deploy_ext.py`          | `video/deploy_video.py` | 增加 `--runtime sglang`、`--video-model h3`、`--variants` 等参数，H3 的量化列表、默认值（不带参数时仍是 `sglang` + `h3`）和容器环境变量                           |
| `h3_runner.py`、`byoc/`  | flavor `h3-sglang`      | SGLang 官方 BF16 运行时 + `/ping` `/invocations` 适配器                                                                                                           |
| `local_worker.py`        | 手动                    | 连接自己运行的 SGLang 跑一次任务                                                                                                                                  |
| `tests/`                 | `pnpm test:extensions`  | 扩展自己的测试                                                                                                                                                    |

```bash
python infra/build_image.py --region us-west-2 --flavor h3-sglang            # → MUSE_RESULT {"image_uri",...}
python video/deploy_video.py --region us-west-2 --runtime sglang \
  --image-uri <acct>.dkr.ecr.us-west-2.amazonaws.com/kiloframe-h3-sglang:<tag> \
  --weights-s3-uri s3://<bucket>/video/weights/<key>/ --variants fl2va \
  --success-topic-arn <success> --error-topic-arn <error> --autoscale-to-zero
```

| 模块 | 默认实例                      | 备选                            | 说明                                                                                                                                                                    |
| ---- | ----------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H3   | ml.p5.48xlarge（8×H100 80GB） | ml.p4de.24xlarge（8×A100 80GB） | 33B Omni Transformer + Qwen3-VL-32B 编码器（BF16）；SGLang 每个变体至少 4×80GB GPU（`--num-gpus 4 --ulysses-degree 4`）。8 卡机器可以同时运行 `--variants fl2va,ref2va` |

> 💰 p5.48xlarge 每小时费用非常高，务必加 `--autoscale-to-zero`；H3 加载 150GB+ 权重的冷启动可能需要 20–40 分钟，建议先用 `infra/stage_weights.py` 预存到同区域 S3。

## H3 量化版（GGUF，实验性）

`sdcpp/ext_h3_runner.py` 在公开的视频镜像里提供低显存的 H3 运行时：[stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp)（`sd-cli --mode vid_gen`）加载 [unsloth/MiniMax-H3-GGUF](https://huggingface.co/unsloth/MiniMax-H3-GGUF) 的量化权重，VAE 取自 [Comfy-Org/MiniMax-H3](https://huggingface.co/Comfy-Org/MiniMax-H3)。payload / result / 进度契约与 SGLang 版完全一致，result 额外带 `"variant": {"runtime": "sdcpp", "quant": "Q4_K"}`。

```bash
python infra/build_image.py --region us-west-2 --flavor video [--sdcpp-ref <已验证的 commit>]   # 本扩展存在时自动带上 ext_h3_runner.py
python video/deploy_video.py --region us-west-2 --runtime sdcpp --video-model h3 --gguf-quant Q4_K \
  --image-uri <上一步的 image_uri> --success-topic-arn <arn> --error-topic-arn <arn> --autoscale-to-zero
```

| 量化（`--gguf-quant`）                 | 去噪器大小    | 文本编码器（自动搭配，跑在 CPU） | 建议机型                                      |
| -------------------------------------- | ------------- | -------------------------------- | --------------------------------------------- |
| `Q2_K` / `UD-Q2_K_XL`                  | 6.3–7.5 GiB   | `Q2_K_M` 12.2 GiB                | ml.g7.4xlarge（32GB 显存，64GB 内存，默认）   |
| `Q3_K` / `UD-Q3_K_XL` / `Q4_K`（默认） | 8.2–10.6 GiB  | `Q4_K_M` 17.0 GiB                | ml.g7.4xlarge                                 |
| `Q5_0` / `Q6_K` / `Q8_0`               | 13.0–20.0 GiB | `Q4_K_M` 17.0 GiB                | ml.g7.4xlarge 或 ml.g7e.4xlarge（内存更宽裕） |

固定参数：`--cfg-scale 1.0`（蒸馏模型，超过 1.0 会中止）、`--backend te=cpu`（文本编码器不占显存）、`--offload-to-cpu`、`--diffusion-fa`。环境变量：`H3_GGUF_QUANT`、`H3_SDCPP_STEPS`（默认 8）、`H3_SDCPP_MAX_SHORT_EDGE`（默认 544）、`H3_SDCPP_OFFLOAD`（默认 1）。

能力限制：

- 只加载 `fl2va` 去噪器：支持文生视频；首帧 / 尾帧仅在打包的 `sd-cli --help` 中存在 `--init-img` / `--end-img` 时可用（启动时自动检测）。参考视频 / 音频（ref2va）不支持，会直接返回「该量化版本暂不支持首尾帧/参考输入，请使用原版 SGLang 部署」。
- 分辨率默认短边上限 544px（原版 768p），帧数 = 时长 × 24（取 4 的倍数），输出 webm 后转码为 H.264 + AAC 的 mp4（缺 ffmpeg 时直接返回 webm）。
- 量化会改变数值，画质低于官方 BF16 部署；`video/sdcpp/Dockerfile` 的 `SDCPP_REF` 默认 `master` 只是占位，**必须** 换成已验证支持 MiniMax-H3 `vid_gen`（含 `--audio-vae`）的 stable-diffusion.cpp 版本。
- 许可：unsloth 的 GGUF 文件属于 MiniMax H3 Community License 下的 Model Derivatives（量化改变了权重数值），使用前请阅读该仓库的 `LICENSE` 与 `NOTICE`，并遵守许可中关于适用地区与用途的限制。

### 视频 MiniMax-H3

**Payload**

```json
{
  "task_id": "uuid",
  "model": "h3",
  "request": {
    "task": "auto|t2va|fl2va|ref2va",
    "prompt": "integrated_multimodal_description: [Shot 1] …\n\noverall_soundscape: …\n\nnon_diegetic_music: …",
    "conditions": [{ "type": "image|video|audio", "uri": "s3://…|https://…|data:…", "role": "keyframe|reference", "frame_index": 0 }],
    "target": { "short_edge": 768, "aspect_ratio": "16:9|9:16|1:1|4:3|21:9|auto", "duration_seconds": 8 },
    "seed": 0
  },
  "output": { "bucket": "b", "prefix": "video/outputs/<task_id>" },
  "progress": { "bucket": "b", "key": "video/progress/<task_id>.json" },
  "cancel": { "bucket": "b", "key": "video/cancel/<task_id>" }
}
```

- `task=auto` 的判定：没有 conditions → `t2va`；全部是 keyframe 图片 → `fl2va`；其余情况 → `ref2va`。`ref2va` 需要部署 `--variants` 里包含 `ref2va`。
- 参考素材的限制（来自官方）：图片最多 9 张，视频最多 3 段，音频最多 3 段（每段 2–15s，总时长 ≤15s），合计不超过 12 个文件。
- 条件素材传给 SGLang 的方式由 `H3_CONDITION_MODE` 决定：BYOC 默认用 `path`（先下载到本地再传绝对路径）；`presigned` 传预签名 https URL；`dataurl` 传 base64。SGLang 的 H3 接口具体接受哪些 URI 形式，官方文档没有写全，如果遇到问题可以切换模式试试。
- 提示词质量对结果影响很大。官方推荐使用 H3-Context-IR 结构化格式（见 MiniMax-H3 仓库的 `h3-prompt-writing` skill）；Studio 的「AI 导演」Agent 会把需求改写成这种格式。

**Result**

```json
{
  "task_id": "...",
  "model": "h3",
  "mode": "t2va|fl2va|ref2va",
  "status": "succeeded|failed|cancelled",
  "video": { "s3_uri": "s3://b/video/outputs/<id>/video.mp4", "format": "mp4", "seconds": 8.0, "width": 1365, "height": 768, "fps": 24 },
  "artifacts_prefix": "s3://b/video/outputs/<id>/",
  "sglang_id": "…",
  "timing": { "e2e_seconds": 412.3 },
  "error": null
}
```

## 许可

MiniMax-H3：**MiniMax H3 Community License Agreement**，不是 OSI 开源许可，有使用限制，使用前请阅读其 LICENSE。
