# 内置模型

[English](models.md)

Kiloframe 只内置**权重**采用宽松许可证（Apache-2.0、MIT、BSD-3-Clause）发布的模型；另外对口型用的 LatentSync 1.6
采用 CreativeML OpenRAIL++-M，允许商用，但附带使用限制。模型权重**不在本仓库里**，而是从原发布方获取，通过以下三种方式进入你自己的 AWS 账号：

| 方式             | 时机                                                    | 模型                                                    |
| ---------------- | ------------------------------------------------------- | ------------------------------------------------------- |
| 缓存到你的 S3 桶 | 第一次部署前（CodeBuild 任务逐个文件复制）              | 生图模型、Wan2.2、InfiniteTalk、ACE-Step 1.5            |
| 由 Endpoint 下载 | 第一次使用时，从 Hugging Face 按固定 commit 下载        | 配音 / 识别 / 声音克隆、对口型、抠图、人声分离          |
| 构建进运行时镜像 | 在你的账号里构建镜像时（CodeBuild → ECR），SHA-256 校验 | Real-ESRGAN / SwinIR 超分、Demucs、MediaPipe 人脸关键点 |

**你部署的每个模型，都需要你自己阅读并接受其许可证。** 下面的许可证摘要仅供参考，不构成法律意见；以每行链接的模型卡为准。

模型目录以代码为准：[`shared/index.ts`](../shared/index.ts) 里的 `MODEL_VARIANTS`、`IMAGE_MODELS`、`ENDPOINT_PROFILES`，
[`sagemaker/infra/stage_weights.py`](../sagemaker/infra/stage_weights.py) 里的权重缓存键，
[`sagemaker/infra/build_image.py`](../sagemaker/infra/build_image.py) 和各运行时 Dockerfile 里固定的 commit，以及
`sagemaker/video/sdcpp/speech.py`、`cosy.py`、`lipsync.py`、`separate.py` 和 `sagemaker/image/cutout.py` 里为运行时下载固定的 Hugging Face 版本。

## 总览

| 能力            | 能力组合（Endpoint） | 模型                                                                             | Hugging Face 仓库                                                                                                                                                                                                                                                                                                                                                                               | 权重许可证                         | 代码许可证                                         |
| --------------- | -------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | -------------------------------------------------- |
| 文生图          | 图像                 | Z-Image Turbo                                                                    | [Tongyi-MAI/Z-Image-Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo)                                                                                                                                                                                                                                                                                                                     | Apache-2.0                         | diffusers，Apache-2.0                              |
| 文生图          | 图像                 | FLUX.2 klein 4B                                                                  | [black-forest-labs/FLUX.2-klein-4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B)                                                                                                                                                                                                                                                                                                   | Apache-2.0                         | diffusers，Apache-2.0                              |
| 超分（图片）    | 图像                 | Real-ESRGAN x4plus / anime 6B / general v3（含降噪版）/ anime video v3、SwinIR-L | GitHub Release（[Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN)、[SwinIR](https://github.com/JingyunLiang/SwinIR)）                                                                                                                                                                                                                                                                       | BSD-3-Clause（SwinIR：Apache-2.0） | spandrel，MIT                                      |
| 超分（视频）    | 视频 · Wan2.2        | Real-ESRGAN x4plus / general v3（含降噪版）/ anime video v3                      | GitHub Release（[Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN)）                                                                                                                                                                                                                                                                                                                         | BSD-3-Clause                       | spandrel，MIT                                      |
| 抠图            | 图像                 | BiRefNet_dynamic（通用）、BiRefNet_HR-matting（人像）                            | [ZhengPeng7/BiRefNet_dynamic](https://huggingface.co/ZhengPeng7/BiRefNet_dynamic)、[ZhengPeng7/BiRefNet_HR-matting](https://huggingface.co/ZhengPeng7/BiRefNet_HR-matting)                                                                                                                                                                                                                      | MIT                                | MIT                                                |
| 文 / 图生视频   | 视频 · Wan2.2        | Wan2.2 T2V-A14B + I2V-A14B，GGUF Q8_0                                            | [QuantStack/Wan2.2-T2V-A14B-GGUF](https://huggingface.co/QuantStack/Wan2.2-T2V-A14B-GGUF)、[QuantStack/Wan2.2-I2V-A14B-GGUF](https://huggingface.co/QuantStack/Wan2.2-I2V-A14B-GGUF)、[city96/umt5-xxl-encoder-gguf](https://huggingface.co/city96/umt5-xxl-encoder-gguf)、Wan 2.1 VAE 来自 [Comfy-Org/Wan_2.1_ComfyUI_repackaged](https://huggingface.co/Comfy-Org/Wan_2.1_ComfyUI_repackaged) | Apache-2.0                         | stable-diffusion.cpp，MIT                          |
| 对口型          | 视频 · Wan2.2        | LatentSync 1.6                                                                   | [ByteDance/LatentSync-1.6](https://huggingface.co/ByteDance/LatentSync-1.6)，VAE [stabilityai/sd-vae-ft-mse](https://huggingface.co/stabilityai/sd-vae-ft-mse)                                                                                                                                                                                                                                  | CreativeML OpenRAIL++-M；VAE MIT   | Apache-2.0（人脸关键点：MediaPipe，Apache-2.0）    |
| 配音            | 视频 · Wan2.2        | Qwen3-TTS-12Hz-1.7B-CustomVoice                                                  | [Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice)                                                                                                                                                                                                                                                                                             | Apache-2.0                         | `qwen-tts`，Apache-2.0                             |
| 声音克隆        | 视频 · Wan2.2        | Fun-CosyVoice3-0.5B-2512（备选：Qwen3-TTS-12Hz-1.7B-Base）                       | [FunAudioLLM/Fun-CosyVoice3-0.5B-2512](https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512)、[Qwen/Qwen3-TTS-12Hz-1.7B-Base](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base)                                                                                                                                                                                                      | Apache-2.0                         | CosyVoice，Apache-2.0                              |
| 语音识别、字幕  | 视频 · Wan2.2        | Qwen3-ASR-1.7B + Qwen3-ForcedAligner-0.6B                                        | [Qwen/Qwen3-ASR-1.7B](https://huggingface.co/Qwen/Qwen3-ASR-1.7B)、[Qwen/Qwen3-ForcedAligner-0.6B](https://huggingface.co/Qwen/Qwen3-ForcedAligner-0.6B)                                                                                                                                                                                                                                        | Apache-2.0                         | `qwen-asr`，Apache-2.0                             |
| 人声 / 伴奏分离 | 视频 · Wan2.2        | Kim Mel-Band RoFormer（两轨）、Demucs v4 `htdemucs_ft`（四轨）                   | [KimberleyJSN/melbandroformer](https://huggingface.co/KimberleyJSN/melbandroformer)；Demucs 权重来自 [facebookresearch/demucs](https://github.com/facebookresearch/demucs)                                                                                                                                                                                                                      | MIT                                | Music-Source-Separation-Training，MIT；Demucs，MIT |
| 数字人          | 视频 · 数字人        | InfiniteTalk + Wan2.1-I2V-14B-480P、chinese-wav2vec2-base                        | [MeiGen-AI/InfiniteTalk](https://huggingface.co/MeiGen-AI/InfiniteTalk)、[Wan-AI/Wan2.1-I2V-14B-480P](https://huggingface.co/Wan-AI/Wan2.1-I2V-14B-480P)、[TencentGameMate/chinese-wav2vec2-base](https://huggingface.co/TencentGameMate/chinese-wav2vec2-base)                                                                                                                                 | Apache-2.0；wav2vec2 MIT           | InfiniteTalk，Apache-2.0                           |
| 歌曲生成        | 音乐                 | ACE-Step 1.5（Turbo + 5Hz LM 1.7B，或 XL-sft + 5Hz LM 4B）                       | [ACE-Step/Ace-Step1.5](https://huggingface.co/ACE-Step/Ace-Step1.5)、[ACE-Step/acestep-v15-xl-sft](https://huggingface.co/ACE-Step/acestep-v15-xl-sft)、[ACE-Step/acestep-5Hz-lm-4B](https://huggingface.co/ACE-Step/acestep-5Hz-lm-4B)                                                                                                                                                         | MIT                                | ACE-Step 1.5，MIT                                  |

**视频 · Wan2.2** 是一个 Endpoint，同时提供视频生成、超分、对口型、配音、字幕和人声分离（运行时镜像 `video-plus`）。
它的超分模型是 `sagemaker/video/sdcpp/Dockerfile` 里构建进镜像的那几个（Real-ESRGAN x4plus、general v3 及其降噪版、anime video v3），外加 SeedVR2 3B / 7B。
**图像** 能力组合提供生图、超分（上表的完整列表，包括 anime 6B 和 SwinIR-L）和抠图（运行时镜像 `image`）。

## 选型依据

原则依次是：中英文都支持好 → 公开 benchmark 尽量最好 → 权重可商用。下面的分数大多是模型作者自报，评测流程并不完全一致，
只能作为参考；正式使用前请用自己的素材做一次 A/B。

### 文生图：Z-Image Turbo、FLUX.2 klein 4B

两者都是 Apache-2.0 的少步数蒸馏模型（Z-Image Turbo 8 次 NFE（调度器 9 步），FLUX.2 klein 4B 4 步），24GB 单卡就能放下，所以图像 Endpoint
可以跑在最便宜的 GPU 实例上。我们没有记录它们的第三方评测分数。内置预设都不支持指令编辑（`supportsEdit: false`）；
其他 diffusers 模型可以通过自己的模型配置添加（见下文）。

### 文 / 图生视频：Wan2.2 A14B（GGUF Q8_0）

选择它是因为：原生中文提示词理解好、Apache-2.0 许可，而且 GGUF Q8_0 量化版（高噪声 / 低噪声两个 14B 专家，每一步只激活一个）
借助 [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp) 和 CPU 卸载，在 32–48GB 单卡上就能跑。
我们没有记录 Wan2.2 A14B 的排行榜分数。限制：16fps，单段最长约 5 秒（81 帧），480p / 720p，没有原生声音；更长的视频用「续写」节点。
上游：[Wan-Video/Wan2.2](https://github.com/Wan-Video/Wan2.2)。

### 数字人：InfiniteTalk

| 评测（论文） | Sync-C ↑ | FID ↓ |
| ------------ | -------- | ----- |
| HDTF         | 9.18     | 27.1  |
| EMTD         | 8.34     | —     |

在我们比较过的宽松许可说话视频模型里，InfiniteTalk 的 HDTF 口型同步分（Sync-C）最高，并且使用中文音频编码器
（chinese-wav2vec2-base，MIT）。它从一张人像生成头部和上身的自然动作，能处理较长的音频；运行时每次最多处理 60 秒音频（`AVATAR_MAX_SECONDS`）。来源：
[InfiniteTalk 论文](https://arxiv.org/abs/2508.14033)、[MeiGen-AI/InfiniteTalk](https://github.com/MeiGen-AI/InfiniteTalk)。
运行时用 PyTorch SDPA 替代了 xformers / flash-attn，以便在 Blackwell GPU（ml.g7 / ml.g7e）上运行。

### 对口型：LatentSync 1.6

在我们收集的对比里，LatentSync 1.6 在 HDTF 上 Sync-C 8.16，在 X-DubBench（含普通话）上 6.28；1.5 版起专门针对中文做了优化。
它只修改嘴部区域，不像说话视频模型那样重画整帧。上游的人脸检测用的是仅限非商用的 insightface 权重，Kiloframe 已换成
MediaPipe Face Landmarker（Apache-2.0）。来源：[LatentSync 论文](https://arxiv.org/abs/2412.09262)、
[bytedance/LatentSync](https://github.com/bytedance/LatentSync)。

> **许可证：** LatentSync 1.6 的权重采用 CreativeML OpenRAIL++-M。允许商用，但禁止冒充他人、制造虚假信息、未经同意使用他人肖像等。
> 部署前你必须接受这些使用限制，并把它们传达给你的用户。

### 配音与声音克隆：Qwen3-TTS、Fun-CosyVoice3

| 模型                          | Seed-TTS-eval test-zh CER ↓ | test-zh SIM ↑ | test-en WER ↓ | 备注                                |
| ----------------------------- | --------------------------- | ------------- | ------------- | ----------------------------------- |
| Qwen3-TTS-12Hz-1.7B（模型卡） | 0.77                        | —             | 1.24          | VoxCPM 统一重测：CER 1.22，SIM 77.0 |
| Fun-CosyVoice3-0.5B（RL 版）  | 0.81（基础版 1.21）         | 78.0          | 2.24          | test-hard CER 最好（5.44）          |

Qwen3-TTS 是宽松许可模型里中文最好的一档，带 9 个预置音色（5 个中文，包括京腔和川话）和语气指令。声音克隆用 Fun-CosyVoice3，
因为它的中文音色相似度高；如果镜像里装不上，克隆会退回 Qwen3-TTS-12Hz-1.7B-Base。来源：
[Qwen3-TTS 模型卡](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice)、
[Fun-CosyVoice3 模型卡](https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512)、
[VoxCPM 统一重测](https://github.com/OpenBMB/VoxCPM)。

### 语音识别与带时间轴字幕：Qwen3-ASR + ForcedAligner

| Qwen3-ASR-1.7B                      | 结果                        |
| ----------------------------------- | --------------------------- |
| 中文 CER：AISHELL-2                 | 2.71                        |
| 中文 CER：WenetSpeech net / meeting | 4.97 / 5.88                 |
| 中文 CER：KeSpeech                  | 5.10                        |
| 英文 WER：Open ASR Leaderboard 平均 | 6.14                        |
| 带伴奏的整首歌：EntireSongs-zh      | 13.91                       |
| 时间戳（ForcedAligner-0.6B）        | 字 / 词级，中文误差约 33 ms |

中文接近最好的开源模型，英文更强，而且是我们找到的唯一公开了「带伴奏整首歌」评测结果的开源模型——很多输入正是生成的歌曲。来源：
[Open ASR Leaderboard](https://huggingface.co/spaces/hf-audio/open_asr_leaderboard)、
[Qwen3-ASR 模型卡](https://huggingface.co/Qwen/Qwen3-ASR-1.7B)、[arXiv:2603.10420](https://arxiv.org/abs/2603.10420) 中的对比表。

### 抠图：BiRefNet

| 模型                | 结果                                                     |
| ------------------- | -------------------------------------------------------- |
| BiRefNet_dynamic    | DIS-VD 在 384²–2560² 输入上平均 Fβ 0.896（任意分辨率）   |
| BiRefNet_HR-matting | P3M-500-NP S-measure 0.979–0.980（软边 alpha，头发细节） |

`general` 模式（物体、商品）用 BiRefNet_dynamic，`portrait` 模式用 BiRefNet_HR-matting。来源：
[BiRefNet 论文](https://arxiv.org/abs/2401.03407)、[ZhengPeng7/BiRefNet](https://github.com/ZhengPeng7/BiRefNet) 以及上面链接的模型卡。

### 人声 / 伴奏分离：Mel-Band RoFormer、Demucs v4

| 模型                  | Multisong 人声 SDR ↑ | MUSDB18-HQ SDR ↑ |
| --------------------- | -------------------- | ---------------- |
| Kim Mel-Band RoFormer | 10.98                | —                |
| Demucs v4 htdemucs_ft | 8.38                 | 9.20             |

在许可证明确宽松的权重里，Mel-Band RoFormer 的两轨分离（人声 / 伴奏）质量高；Demucs `htdemucs_ft` 负责四轨分离
（人声、鼓、贝斯、其他）。没有 LICENSE 的社区权重、只用 MUSDB18（限非商用研究）训练的权重都不使用。来源：
[KimberleyJSN/melbandroformer](https://huggingface.co/KimberleyJSN/melbandroformer)、
[ZFTurbo/Music-Source-Separation-Training](https://github.com/ZFTurbo/Music-Source-Separation-Training)、
[facebookresearch/demucs](https://github.com/facebookresearch/demucs)。

### 超分：Real-ESRGAN、SwinIR

Real-ESRGAN（BSD-3-Clause）覆盖照片、插画、动漫，以及快速且时序稳定的视频超分；SwinIR-L（Apache-2.0）的照片纹理更自然，但更慢。

SeedVR2（ByteDance-Seed，代码和权重均为 Apache-2.0）是单步扩散的图片 / 视频修复模型：对模糊、压缩、低清素材提升明显，时序一致，但比 Real-ESRGAN 慢约一个数量级。
图像和 Wan2.2 两个 Endpoint 都提供 `seedvr2-3b`（FP16）和 `seedvr2-7b`（FP8）；图片长边上限 4096，视频 2560 / 1920。
推理代码用 [numz/ComfyUI-SeedVR2_VideoUpscaler](https://github.com/numz/ComfyUI-SeedVR2_VideoUpscaler) 的独立 CLI（Apache-2.0，固定 commit，SDPA 注意力，不需要 flash-attn / apex），在独立 venv 里以子进程运行。
3B 权重和 VAE（约 7.5 GB）在启动时后台预取，7B 权重（约 8 GB）首次使用时下载。图像 Endpoint 在空闲显存少于 `SEEDVR2_MIN_FREE_GB`（默认 20）时会先释放常驻的生图管线，下一次生图任务再重新加载。
可调环境变量：`SEEDVR2_BATCH_SIZE`（时序批大小，4n+1，默认 21）、`SEEDVR2_BLOCKS_TO_SWAP`、`SEEDVR2_CHUNK_FRAMES`、`SEEDVR2_PREFETCH=0`。
这些权重在构建运行时镜像时从项目的 GitHub Release 下载，并做 SHA-256 校验。

### 歌曲生成：ACE-Step 1.5

ACE-Step 1.5 的代码和权重都是 MIT；模型卡声明可商用，并说明了训练数据来源（授权曲库、免版税曲库和 MIDI 合成音频）。
支持 50 种语言的歌词，包括普通话和粤语。

**ACE-Step 1.5 论文 Table 1**（作者自测；1.7B LM + 蒸馏 DiT；SongEval 满分 5，AudioBox 满分 10）：

| AudioBox CE / CU / PC / PQ | SongEval Coh / Mus / Mem / Cla / Nat | Style / Lyric 对齐 |
| -------------------------- | ------------------------------------ | ------------------ |
| 7.42 / 8.09 / 6.47 / 8.35  | 4.72 / 4.67 / 4.72 / 4.66 / 4.59     | 39.1 / 26.3        |

论文还报告了 Music Arena 人工盲测，结果介于 Suno v4.5 和 Suno v5 之间。来源：[arXiv:2602.00744](https://arxiv.org/abs/2602.00744)。

**WildSongBench**（第三方，m-a-p，2026-09-12，192 条 prompt，数据集 revision `e361b85a`）：

| SongBench 平均 ↑ | SongEval 平均 ↑ | AudioBox PQ ↑ | MuLan ↑ | AllMusicCaps ↑ | Q3O ↑  | PER ↓ |
| ---------------- | --------------- | ------------- | ------- | -------------- | ------ | ----- |
| 6.0118           | 3.8465          | 8.0518        | 0.4372  | 0.3869         | 4.5809 | 7.46% |

在这份评测里，ACE-Step 1.5 的歌词错误率（PER）是最低的一档，prompt 遵循度（Q3O）也靠前，但整体质量分低于另一些开源模型。来源：
[WildSongBench 结果](https://huggingface.co/datasets/m-a-p/WildSongBench/blob/main/benchmark/results.md)。

选择它的原因：代码和权重都是 MIT 许可证；速度快（上游 README 写的是 Turbo 8 步、不含 LM 时，A100 上整首歌不到
2 秒，RTX 3090 上不到 10 秒）——异步 Endpoint 按实例时长计费，速度直接决定单曲成本；可以控制时长（10–600 秒）、BPM、调性、
语言和段落标签；有官方 Python API。不支持 ABC 乐谱规划。来源：[ace-step/ACE-Step-1.5](https://github.com/ace-step/ACE-Step-1.5)。

## 显存与机型建议

部署向导会选出满足模型版本显存（每卡）、主机内存、GPU 架构和机型系列要求的最便宜实例（`shared/index.ts` 里的
`fitInstances` / `recommendInstance`），只在 ml.g7 / ml.g7e 系列里选（`DEPLOY_INSTANCE_FAMILIES`；g5 / g6 / g6e 的异步端点容量经常不足）。价格是代码里记录的 us-west-2 SageMaker Hosting 按需价（2026-11-02），不会自动刷新，其他区域价格可能不同（以 SageMaker 价格页为准）。
Endpoint 空闲时缩到 0，只在实例运行时计费。

| 版本 id              | 模型                                 | 显存 / 卡 | 主机内存 | 限制                          | 最便宜的可用机型（美元/小时）   | 权重       |
| -------------------- | ------------------------------------ | --------- | -------- | ----------------------------- | ------------------------------- | ---------- |
| `zimage-fp8`         | Z-Image Turbo · FP8                  | 13 GB     | 16 GB    | FP8：Ada / Hopper / Blackwell | ml.g7.2xlarge，32GB（约 3.15）  | 约 33 GB   |
| `zimage-bf16`        | Z-Image Turbo · BF16                 | 21 GB     | 32 GB    | —                             | ml.g7.2xlarge，32GB（约 3.15）  | 约 33 GB   |
| `flux2-klein-bf16`   | FLUX.2 klein 4B · BF16               | 17 GB     | 16 GB    | —                             | ml.g7.2xlarge，32GB（约 3.15）  | 约 24 GB   |
| `wan22-a14b-q8`      | Wan2.2 A14B · GGUF Q8（文生 + 图生） | 30 GB     | 64 GB    | —                             | ml.g7.4xlarge，32GB（约 3.80）  | 约 68 GB   |
| `infinitetalk-14b`   | InfiniteTalk 14B                     | 32 GB     | 128 GB   | 只用 ml.g7e / ml.g7           | ml.g7e.4xlarge，96GB（约 5.00） | 约 93 GB   |
| `ace-step-15-turbo`  | ACE-Step 1.5 · Turbo + LM 1.7B       | 16 GB     | 24 GB    | 只用 ml.g7 / ml.g7e           | ml.g7.2xlarge，32GB（约 3.15）  | 约 10 GB   |
| `ace-step-15-xl-sft` | ACE-Step 1.5 · XL-sft + LM 4B        | 40 GB     | 48 GB    | 只用 ml.g7e / ml.g7           | ml.g7e.2xlarge，96GB（约 4.20） | 约 38.5 GB |

权重大小指缓存到 S3 的副本（图像的缓存键会复制整个仓库，`assets/` 除外）。补充说明：

- InfiniteTalk 在 ml.g7e（96GB）上全部放进显存时最快；在 ml.g7（32GB）上会自动启用它自带的卸载，能跑但慢几倍。
- Wan2.2 Endpoint 同时承担超分、对口型（单次最长 60 秒）、配音、字幕和人声分离；这些按需加载、共用 GPU，选更大的实例时要留余量。
- ACE-Step XL-sft 是 50 步 + CFG，比 Turbo 慢数倍；40GB 的要求为 10 分钟长歌和多个候选留了余量。
- 缩到 0 之后的冷启动大约是：图像和音乐 5–10 分钟，视频 8–15 分钟（粗略估计，来自本样例 2026-10/11 在 us-west-2 用 g7 / g7e 机型的部署，未做基准测试；前提是镜像已预构建、权重已缓存，随机型、镜像与权重大小和区域变化）。

## 固定版本

| 组件                                                   | 来源                                             | 版本                                       |
| ------------------------------------------------------ | ------------------------------------------------ | ------------------------------------------ |
| ACE-Step/Ace-Step1.5                                   | HF，缓存到 S3（`ace-step-15`、`ace-step-15-xl`） | `19671f406d603126926c1b7e2adc169acbcade22` |
| ACE-Step/acestep-v15-xl-sft                            | HF，缓存到 S3（`ace-step-15-xl`）                | `d06de46b4622f781cf07f4a013a67d591ca52819` |
| ACE-Step/acestep-5Hz-lm-4B                             | HF，缓存到 S3（`ace-step-15-xl`）                | `0a3ec94b557aea7d508da38b31cfe7341f6ff737` |
| Tongyi-MAI/Z-Image-Turbo                               | HF，缓存到 S3（`zimage`）                        | `f332072aa78be7aecdf3ee76d5c247082da564a6` |
| black-forest-labs/FLUX.2-klein-4B                      | HF，缓存到 S3（`flux2-klein`）                   | `e7b7dc27f91deacad38e78976d1f2b499d76a294` |
| QuantStack/Wan2.2-T2V-A14B-GGUF                        | HF，缓存到 S3（`wan22-a14b-q8`）                 | `73eafba53a1a8f29254e4c77f92e74ea27d7cd6f` |
| QuantStack/Wan2.2-I2V-A14B-GGUF                        | HF，缓存到 S3（`wan22-a14b-q8`）                 | `6c6717459277b9cd1f72579d78a0fd62a79e57dc` |
| city96/umt5-xxl-encoder-gguf                           | HF，缓存到 S3（`wan22-a14b-q8`）                 | `b535255bee98c2b0a59ea7c0ae2dcd0c6657b3b7` |
| Comfy-Org/Wan_2.1_ComfyUI_repackaged（Wan 2.1 VAE）    | HF，缓存到 S3（`wan22-a14b-q8`）                 | `123acf1cc74bccbb9bfff8ac1ee72edc08c2341d` |
| Wan-AI/Wan2.1-I2V-14B-480P                             | HF，缓存到 S3（`infinitetalk`）                  | `6b73f84e66371cdfe870c72acd6826e1d61cf279` |
| TencentGameMate/chinese-wav2vec2-base                  | HF，缓存到 S3（`infinitetalk`）                  | `3991242c806928916fff4a8c0e4f76acf661b743` |
| MeiGen-AI/InfiniteTalk                                 | HF，缓存到 S3（`infinitetalk`）                  | `d59847ebdacf19245bfca3fb23311c0cada8378a` |
| Qwen3-TTS-12Hz-1.7B-CustomVoice / -Base                | HF，运行时                                       | `0c0e3051…` / `fd4b2543…`                  |
| Qwen3-ASR-1.7B / Qwen3-ForcedAligner-0.6B              | HF，运行时                                       | `7278e1e7…` / `c7cbfc20…`                  |
| Fun-CosyVoice3-0.5B-2512                               | HF，运行时                                       | `29e01c4e…`                                |
| LatentSync-1.6 / sd-vae-ft-mse                         | HF，运行时                                       | `c42c7e6c…` / `31f26fde…`                  |
| BiRefNet_dynamic / BiRefNet_HR-matting                 | HF，运行时                                       | `28030604…` / `5d6b6f8a…`                  |
| Kim Mel-Band RoFormer                                  | HF，运行时                                       | `ac9b0614…`                                |
| Real-ESRGAN、SwinIR、Demucs、MediaPipe Face Landmarker | 发布文件，构建进镜像                             | 固定 URL + SHA-256                         |

这些版本不变时，已缓存的副本不会重复复制；S3 的完成标记里记录了实际复制的仓库和 commit。`Comfy-Org/Wan_2.1_ComfyUI_repackaged`
是代码里使用的名字（按这个名字缓存过的权重可以直接复用）；Hugging Face 可能会把它重定向到仓库现在的名字。

构建运行时镜像时拉取的上游源码（含 commit 和许可证）见 [THIRD-PARTY-LICENSES](../THIRD-PARTY-LICENSES)。

## 接入自己的模型

模型目录是可插拔的。把 [`config/models.example.yaml`](../config/models.example.yaml) 复制为 `config/models.local.yaml`（不会提交到 git），
或者用 `KILOFRAME_MODELS_FILE` 指定一个或多个文件（逗号分隔），然后重启 Studio。可以添加：

- `profiles`：能力组合，在部署向导里显示为 Endpoint 卡片；
- `variants`：可部署的模型版本，包括要缓存的 Hugging Face 仓库和版本（`weights`）、运行时镜像和 S3 缓存键（`deploy`），以及权重许可证（`license`）；
- `imageModels`：图像节点「模型」下拉框的选项，包括要用的 diffusers 流水线类；
- `guides`：Agent 为某个模型系列写提示词时参考的指南。

新版本必须使用某个运行时镜像已经支持的架构（例如 Wan2.2 的其他 GGUF 量化版，或 diffusers 的文生图流水线）；全新架构需要补推理代码。
每个来源都请固定到 40 位 commit，保证每次部署拿到同一份权重。**你添加的每个模型，都需要你自己确认许可证**，包括是否允许商用，
以及有无地区、营收或用途限制。
