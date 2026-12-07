# 开源模型选型（2026-11-04）

原则（用户要求）：**优先支持中文 → 再按公开 benchmark 选最好的 → 权重必须可商用**。分数大多是厂商自报、测试流程不完全一致，正式定型前用自己的中文样本做一次 A/B。

## 配音（TTS）→ Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice @ `0c0e3051`

| 模型                                                   | Seed-TTS-eval zh CER / SIM                      | en WER | 权重许可                               | 结论                                                                                                                             |
| ------------------------------------------------------ | ----------------------------------------------- | ------ | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Qwen3-TTS-12Hz-1.7B**                                | **0.77**（模型卡）；VoxCPM 统一重测 1.22 / 77.0 | 1.24   | Apache-2.0                             | **选用**：中文最好的一档；9 个预置音色（5 个中文，含京腔、川话）、语气指令；有 pip 包 `qwen-tts`，不锁 torch                     |
| Ming-3.0-tts-0.5B                                      | 0.80 / 0.758                                    | 1.58   | MIT                                    | Artificial Analysis 盲听开源可商用第一（Elo 1189）；但锁 torch 2.6（不支持 Blackwell sm_120），没有 pip 包 → 列为下一次 A/B 候选 |
| VoxCPM2 (2B)                                           | 0.97 / **79.5**（统一重测，中文相似度最高）     | 1.84   | Apache-2.0                             | 声音克隆优先时的候选                                                                                                             |
| Fun-CosyVoice3-0.5B                                    | 1.21（RL 版 0.81） / 78.0；test-hard 5.44 最好  | 2.24   | Apache-2.0                             | 依赖重（锁 torch 2.3、deepspeed / TensorRT）                                                                                     |
| IndexTTS-2                                             | 1.03 / 76.5                                     | 2.23   | B 站自定义协议（规模超阈值需另行授权） | 需法务评估                                                                                                                       |
| F5-TTS / Spark-TTS / MaskGCT / fish-speech / OmniVoice | —                                               | —      | CC-BY-NC 等非商用                      | 排除                                                                                                                             |
| Kokoro-82M-v1.1-zh                                     | 未报                                            | —      | Apache-2.0                             | 不能克隆，英文要靠 GPL 的 espeak-ng → 不选                                                                                       |

来源：Seed-TTS-eval 各模型卡、https://github.com/OpenBMB/VoxCPM 统一重测表、https://artificialanalysis.ai/text-to-speech/leaderboard

## 语音识别 / 字幕（ASR）→ Qwen/Qwen3-ASR-1.7B @ `7278e1e7` + Qwen/Qwen3-ForcedAligner-0.6B @ `c7cbfc20`

| 模型               | 中文 CER（AISHELL2 / WS-net / WS-meeting / KeSpeech） | 英文 WER（Open ASR 平均） | 歌声（带伴奏）                       | 时间戳                            | 许可       |
| ------------------ | ----------------------------------------------------- | ------------------------- | ------------------------------------ | --------------------------------- | ---------- |
| **Qwen3-ASR-1.7B** | 2.71 / 4.97 / 5.88 / 5.10                             | **6.14**（开源第 2）      | **EntireSongs-zh 13.91**（唯一公开） | 对齐器字 / 词级（中文误差 33 ms） | Apache-2.0 |
| FireRedASR2-AED    | 2.51 / 4.57 / 4.53 / 3.60（中文最好）                 | 未报                      | 只有清唱 Opencpop 1.17               | 词级                              | Apache-2.0 |
| Whisper large-v3   | 5.06 / 9.86 / 19.11 / 28.79                           | 8.18                      | M4Singer 13.58                       | 句级（词级靠 DTW）                | Apache-2.0 |
| Fun-ASR-Nano       | 2.75 / 6.01 / 6.60 / —                                | 8.23                      | 内部歌词集 30.85                     | 未完成                            | Apache-2.0 |

选 Qwen3-ASR：中文 CER 仅次于 FireRedASR2（差距 < 1 个点），英文更强，是唯一有「带伴奏整首歌」评测的开源模型——Muse 的主要素材是 YuE2 生成的歌曲和 MV。FireRedASR2 锁 torch 2.1，以后可作为纯口播场景的 A/B 候选。

来源：https://huggingface.co/spaces/hf-audio/open_asr_leaderboard 、https://huggingface.co/Qwen/Qwen3-ASR-1.7B 、https://arxiv.org/abs/2603.10420

## 抠图 → ZhengPeng7/BiRefNet_dynamic @ `28030604`（通用）/ BiRefNet_HR-matting @ `5d6b6f8a`（人像）

| 模型                 | DIS-VD Fβ / S / MAE                      | 许可   | 结论                               |
| -------------------- | ---------------------------------------- | ------ | ---------------------------------- |
| BiRefNet_dynamic     | 384²–2560² 平均 Fβ .896（HR 只有 .801）  | MIT    | **通用选用**：任意分辨率最稳       |
| BiRefNet_HR          | .925 / .927 / .026（2048²）              | MIT    | 只在 2048² 输入时最好              |
| BiRefNet_HR-matting  | P3M-500-NP S .979–.980                   | MIT    | **人像选用**：软边 alpha，头发细节 |
| BEN2 Base            | IoU ≈ .84（与 BiRefNet 持平）            | MIT    | 完整版是付费 API                   |
| MVANet               | DIS-TE Fβ .916（作者承认指标计算有 bug） | MIT    | 不选                               |
| RMBG-2.0 / MatAnyone | —                                        | 非商用 | 排除                               |

## 对口型 → 保留 LatentSync 1.6（人脸检测已换成 MediaPipe）

| 模型                                  | HDTF / X-DubBench（含普通话）Sync-C | 许可                      | 结论                                                                                                  |
| ------------------------------------- | ----------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------- |
| **LatentSync 1.6**                    | 8.16 / **6.28**                     | Apache-2.0 + OpenRAIL++-M | **保留**：1.5 起专门优化中文；上游用的 insightface 权重仅限非商用，我们已换成 MediaPipe（Apache-2.0） |
| MuseTalk 1.5                          | 6.41 / 2.21                         | MIT                       | 同步明显偏弱                                                                                          |
| X-Dub（公开 5B 版）                   | 公开版无指标（论文用内部 1B 模型）  | Apache-2.0                | 候选：用中文样本 A/B；mmcv 在 sm_120 上有构建风险                                                     |
| InfiniteTalk                          | Sync-C 9.35，但 FID 26.1、CSIM .775 | Apache-2.0                | 会重画整帧，不是「只改口型」                                                                          |
| Wav2Lip / Diff2Lip / Sonic / OmniSync | —                                   | 非商用 / 未发布           | 排除                                                                                                  |

## 其他已在用的模型（以后按同一原则复核）

超分 Real-ESRGAN 系列（BSD-3）/ SwinIR（Apache-2.0）、视频 MiniMax-H3、图像 Qwen-Image 2.1 等。音乐见下面「音乐」一节。

## 视频生成 → 保留 MiniMax-H3（画质最好，⚠️ 许可证），新增 Wan2.2 A14B（Apache-2.0）

| 模型                      | Artificial Analysis Elo（T2V / I2V）  | 中文             | 许可                                                                              | 结论                                                |
| ------------------------- | ------------------------------------- | ---------------- | --------------------------------------------------------------------------------- | --------------------------------------------------- |
| MiniMax-H3                | 1160 / 1131（开源第 1）               | 对白支持中文     | MiniMax H3 Community：**不覆盖美 / 欧 / 英 / 韩，年营收 > 2000 万美元需书面授权** | 画质最好；正式对外前请法务确认                      |
| LTX-2.5                   | 944 / 917（开源第 2）                 | 有               | 营收 > 1000 万美元需付费协议                                                      | 不选                                                |
| **Wan2.2 T2V / I2V-A14B** | 不在当前榜（Wan2.1-14B VBench 83.7%） | **原生中文最好** | **Apache-2.0**                                                                    | **新增**：GGUF Q8 + CPU 卸载，32GB 单卡 480p / 720p |
| Wan2.2-Animate-2-14B      | —                                     | 中文             | Apache-2.0                                                                        | 下一步：动作迁移（建议 96GB 实例）                  |
| LongCat-Video             | 内部 MOS T2V 3.38（Wan2.2 3.35）      | 有               | MIT                                                                               | 下一步：续写 / 长视频                               |
| HunyuanVideo 1.5          | —                                     | 有               | 不覆盖欧 / 英 / 韩                                                                | 不选                                                |
| Wan 2.5 / 2.6 / 3.0       | Wan 3.0 T2V 1172                      | —                | 只有 API，未开源                                                                  | 不可用                                              |

## 数字人 → InfiniteTalk（Apache-2.0）

| 模型                                         | HDTF Sync-C / FID | EMTD Sync-C | 音频编码器              | 许可       | 结论                                                                        |
| -------------------------------------------- | ----------------- | ----------- | ----------------------- | ---------- | --------------------------------------------------------------------------- |
| **InfiniteTalk**                             | **9.18** / 27.1   | 8.34        | chinese-wav2vec2（MIT） | Apache-2.0 | **选用**（需 96GB g7e；依赖 xformers / FlashAttention-2，要为 sm_120 适配） |
| MultiTalk                                    | 9.02              | 8.13        | chinese-wav2vec2        | Apache-2.0 | 多人场景                                                                    |
| Wan2.2-S2V-14B                               | —                 | 4.51        | 英文 wav2vec2           | Apache-2.0 | sd.cpp 已支持，可作为低成本备选                                             |
| LongCat-Video-Avatar-1.5                     | 无数值            | —           | Whisper-v3              | MIT        | 中文 / 唱歌评测只有人评                                                     |
| Hallo3 / Sonic / Ditto（未替换 insightface） | —                 | —           | —                       | 非商用依赖 | 排除                                                                        |

## 人声分离 → Kim Mel-Band RoFormer（人声 / 伴奏）+ Demucs htdemucs_ft（四轨）

| 模型                          | Multisong 人声 SDR | MUSDB18-HQ SDR | 许可                 | 结论                |
| ----------------------------- | ------------------ | -------------- | -------------------- | ------------------- |
| **Kim Mel-Band RoFormer**     | **10.98**          | —              | MIT（代码 MIT）      | **人声 / 伴奏选用** |
| BS PolarFormer                | 11.00              | —              | 权重无单独许可声明   | 待确认后再用        |
| viperx BS-RoFormer 等社区权重 | 10.87              | —              | 无 LICENSE           | 不用于商用          |
| **Demucs v4 htdemucs_ft**     | 8.38               | 9.20           | MIT                  | **四轨选用**        |
| SCNet / 仅 MUSDB 训练的权重   | —                  | 9.70–10.08     | MUSDB18 限非商用研究 | 不选                |

## 音乐 → ACE-Step 1.5（代码 + 权重 MIT）@ 代码 `ca1e85fe`，权重 `ACE-Step/Ace-Step1.5` @ `19671f40`

公开样例要求权重**可商用**，而且要支持中文歌词。旧的音乐模型是 CC BY-NC，不能随样例发布。

### 候选与许可

| 模型                                                | 代码 / 权重许可                                                                           | 可商用    | 中文歌词                              | 结论                                                                                    |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------- | ------------------------------------- | --------------------------------------------------------------------------------------- |
| **ACE-Step 1.5**（2B / 4B XL DiT + 0.6B–4B 5Hz LM） | MIT / MIT；模型卡声明「Commercial-Ready」，训练数据为授权曲库、免版税曲库和 MIDI 合成音频 | ✅        | ✅ 支持 50 种语言，包括 zh 和粤语 yue | **选用**                                                                                |
| HeartMuLa-oss-3B（heartlib）                        | Apache-2.0 / Apache-2.0（2026-01-20 起）                                                  | ✅        | ✅ 支持 zh / en / ja / ko / es        | 质量分更高，但生成速度约为实时（RTF≈1），依赖和 ACE-Step 冲突，暂不放进同一镜像（见下） |
| DiffRhythm 2                                        | Apache-2.0 / Apache-2.0                                                                   | ✅        | ✅                                    | 两份测评都落后                                                                          |
| YuE 1（s1 / s2）                                    | Apache-2.0 / Apache-2.0                                                                   | ✅        | ✅                                    | 两份测评都明显落后                                                                      |
| YuE2-3B                                             | 权重 CC BY-NC 4.0（VAE 也是）                                                             | ❌        | ✅                                    | 自家测评排第一，但禁止商用，只能作为私有扩展                                            |
| MiniMax-Music3                                      | 自定义社区许可：界面必须标注模型名，年营收超过 2000 万美元需书面授权                      | ⚠️ 有条件 | ✅                                    | 不选                                                                                    |
| LeVo / SongGeneration、SongBloom                    | 原仓库 404，镜像上的许可互相矛盾（unknown / Apache / CC BY-NC-SA）                        | ❓        | —                                     | 许可证不清楚，不选                                                                      |
| MuLaCover（HeartMuLa 系列）                         | CC BY-NC 4.0                                                                              | ❌        | —                                     | 排除                                                                                    |

### Benchmark

**① ACE-Step 1.5 论文 Table 1**（厂商自测；评测配置为 1.7B LM + 蒸馏 DiT；SongEval 满分 5，AudioBox 满分 10）

| 模型             | AudioBox CE / CU / PC / PQ        | SongEval Coh / Mus / Mem / Cla / Nat | Style / Lyric Align |
| ---------------- | --------------------------------- | ------------------------------------ | ------------------- |
| Suno-v5          | 7.69 / 7.87 / 6.51 / 8.29         | 4.72 / 4.62 / 4.71 / 4.63 / 4.56     | 46.8 / 34.2         |
| Suno-v4.5        | 7.63 / 7.85 / 6.22 / 8.25         | 4.64 / 4.51 / 4.63 / 4.53 / 4.49     | 40.5 / 32.7         |
| **ACE-Step 1.5** | 7.42 / **8.09** / 6.47 / **8.35** | **4.72 / 4.67 / 4.72 / 4.66 / 4.59** | 39.1 / 26.3         |
| HeartMuLa        | 7.66 / 7.89 / 6.15 / 8.25         | 4.68 / 4.55 / 4.69 / 4.55 / 4.45     | 31.7 / 28.6         |
| DiffRhythm 2     | 7.25 / 7.61 / 6.33 / 7.99         | 3.99 / 3.79 / 3.97 / 3.82 / 3.66     | 32.1 / 3.8          |
| LeVo             | 7.61 / 7.78 / 5.92 / 8.31         | 3.55 / 3.35 / 3.32 / 3.31 / 3.20     | 29.4 / -1.2         |
| YuE              | 6.58 / 7.29 / 4.95 / 7.39         | 3.01 / 2.80 / 2.85 / 2.79 / 2.82     | 26.8 / -4.6         |

来源：https://arxiv.org/abs/2602.00744（HTML 版 https://arxiv.org/html/2602.00744）。论文同时报告了 Music Arena 人工盲测：质量介于 Suno-v4.5 和 Suno-v5 之间。Align 两列用的是厂商自己的奖励模型。

**② WildSongBench**（m-a-p，2026-09-12，192 条 prompt；数据集 revision `e361b85a`）

⚠️ 这份测评由 m-a-p 发布，m-a-p 也就是 YuE / YuE2 的团队，所以它对 YuE 系列来说是**自家测评**。文档本身的目的就是论证 YuE2 能和 Suno 竞争，看数字时要考虑这一点。公开基线每条 prompt 生成 2 个候选，取 PER 较低的一个；ACE-Step 用的是哪个 DiT / LM 配置，文档里没写。

| 模型                    | SongBench Avg ↑ | SongEval Avg ↑ | AudioBox PQ ↑ | MuLan ↑ | AllMusicCaps ↑ |      Q3O ↑ |     PER ↓ |
| ----------------------- | --------------: | -------------: | ------------: | ------: | -------------: | ---------: | --------: |
| YuE2（best-of-8，自家） |          6.9632 |         4.2960 |        8.2714 |  0.5051 |         0.3980 |     4.7009 |     9.79% |
| Suno v5                 |          6.8721 |         4.3579 |        8.1698 |  0.5428 |         0.4353 |     4.5907 |     8.10% |
| YuE2（自家）            |          6.7316 |         4.2625 |        8.2598 |  0.5068 |         0.4054 |     4.6819 |     8.44% |
| HeartMuLa               |          6.2483 |     **4.5519** |        8.2933 |  0.3823 |         0.2786 |     3.4907 |    10.71% |
| ACE-Step 1.5            |          6.0118 |         3.8465 |        8.0518 |  0.4372 |         0.3869 | **4.5809** | **7.46%** |
| DiffRhythm 2            |          5.2428 |         3.5245 |        7.9782 |  0.3782 |         0.3255 |     4.0870 |    18.41% |
| YuE 1（自家）           |          4.9165 |         3.2150 |        7.8683 |  0.2623 |         0.2882 |     3.7301 |    36.38% |
| SongBloom               |          4.2350 |         3.2051 |        8.1539 |  0.2697 |         0.1926 |     3.0287 |    19.19% |

来源：https://huggingface.co/datasets/m-a-p/WildSongBench/blob/main/benchmark/results.md。完整表格有 17 个设置，还包括 Mureka 9、Suno v4.5–v6、LeVo 2、MiniMax Music 2.6 / 3、Muse。

**怎么读这两份测评：**

- 两份测评对「ACE-Step 1.5 vs HeartMuLa」的结论相反。论文（ACE-Step 厂商自测）里 ACE 的 SongEval 更高；WildSongBench（第三方，但对 YuE 是自家）里 HeartMuLa 的 SongBench / SongEval 更高。
- 两份测评一致的地方：ACE-Step 1.5 的歌词错误率更低（PER 7.46% 对 10.71%），prompt 遵循度更高（Q3O 4.58 对 3.49），文本对齐更好（MuLan 0.437 对 0.382）。
- 正式定型前，用自己的中文歌词样本做一次 A/B。

### 为什么选 ACE-Step 1.5

1. **许可最干净。** 代码和权重都是 MIT，模型卡明确写了可商用，也写明了训练数据来源。
2. **速度快一到两个数量级。** README 和论文写的是「A100 上整首歌不到 2 秒，RTX 3090 不到 10 秒」（turbo 8 步，不含 LM 思考；开 LM 和多步时在 A100 上是 0.5–10 秒）。HeartMuLa 是 RTF≈1，也就是 4 分钟的歌要生成约 4 分钟。异步 Endpoint 按实例时长计费，速度直接决定单曲成本。
3. **中文。** 支持 50 种语言，其中有普通话 zh 和粤语 yue。论文的评测集是中英双语。
4. **可控。** 支持时长（10–600 秒）、BPM、调性、语言参数，有段落标签，LM 可以把歌曲结构和元数据补全。两份测评里它的 PER 和 prompt 遵循度都靠前。
5. **API 和依赖。** 有官方 Python API（`AceStepHandler` + `LLMHandler` + `generate_music`）。依赖是 torch 2.10 + transformers 4.57 + diffusers 0.37，和本项目其他镜像同一代；flash-attn 是可选的。

**弱点：** 在 WildSongBench 上，整体质量分低于 HeartMuLa 和 YuE2；不过 YuE2 不能商用。

### 采用的配置（`shared` 的 MODEL_VARIANTS 和 `stage_weights.py` 的 KEYS）

| 版本                                           | DiT / LM                                                                           | 权重键（S3）     | 权重大小                                             | 显存（README 档位）                                                       | 推荐机型               | 单曲耗时（估计，未实测）                          |
| ---------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------- |
| `ace-step-15-turbo`（默认，适合 24–48GB 单卡） | `acestep-v15-turbo`（2B，8 步）+ `acestep-5Hz-lm-1.7B`                             | `ace-step-15`    | 10.09 GB                                             | 8–16GB 档就能放下，不用卸载                                               | ml.g7.2xlarge（32GB）  | 十几秒到几十秒（LM 用 pt 后端，主要耗在 LM 规划） |
| `ace-step-15-xl-sft`（大显存）                 | `acestep-v15-xl-sft`（4B，50 步 + CFG，官方标注「最高质量」）+ `acestep-5Hz-lm-4B` | `ace-step-15-xl` | 38.47 GB（主仓库 10.09 + XL-sft 19.95 + LM 4B 8.43） | README 写 ≥24GB 时全部常驻；这里按 10 分钟长歌和多个候选留余量，要求 40GB | ml.g7e.2xlarge（96GB） | 约 1–2 分钟                                       |

权重 revision（全部是 MIT）：

| 仓库                          | revision                                   | 大小                                           |
| ----------------------------- | ------------------------------------------ | ---------------------------------------------- |
| `ACE-Step/Ace-Step1.5`        | `19671f406d603126926c1b7e2adc169acbcade22` | 10.09 GB                                       |
| `ACE-Step/acestep-v15-xl-sft` | `d06de46b4622f781cf07f4a013a67d591ca52819` | 19.95 GB（按 fp32 存储，按 bf16 加载约 10 GB） |
| `ACE-Step/acestep-5Hz-lm-4B`  | `0a3ec94b557aea7d508da38b31cfe7341f6ff737` | 8.43 GB                                        |

`Ace-Step1.5` 主仓库里包含 turbo DiT、VAE、Qwen3-Embedding-0.6B 和 LM 1.7B。上游初始化时要求这四个组件都在，所以 XL 键也包含主仓库。

**依赖：**

- Python 3.11–3.12，`torch==2.10.0+cu128`，transformers 4.57.6，diffusers 0.37.1，accelerate 1.12.0，peft 0.18.1，vector-quantize-pytorch 1.27.20，torchao 0.16。版本取自上游 `uv.lock`。
- flash-attn 是可选的；镜像里不装，nano-vllm 会退回 SDPA，LM 默认用 pt 后端。

**来源：**

- https://github.com/ace-step/ACE-Step-1.5（`README.md` 的「Which Model Should I Choose?」、`docs/en/GPU_COMPATIBILITY.md`、`docs/en/INFERENCE.md`、`docs/en/Tutorial.md`）
- https://huggingface.co/ACE-Step/Ace-Step1.5
- https://huggingface.co/ACE-Step/acestep-v15-xl-sft

### HeartMuLa-oss-3B：评估过，暂不放进同一镜像

**基本信息：**

- 代码：https://github.com/HeartMuLa/heartlib @ `5858ca8f`，Apache-2.0。
- 权重：`HeartMuLa/HeartMuLa-oss-3B-happy-new-year` @ `41f6fc68`（15.75 GB）、`HeartCodec-oss-20260123` @ `f889dab0`（6.64 GB）、`HeartMuLaGen` @ `2e18e017`（tokenizer / 配置），都是 Apache-2.0。
- API：`HeartMuLaGenPipeline.from_pretrained(path, device, dtype, version)`，调用 `pipe({"lyrics", "tags"}, max_audio_length_ms, temperature, topk, cfg_scale, save_path)`。

**不放进同一镜像的原因：**

1. **依赖直接冲突。** heartlib 钉死了 `torchao==0.9.0`，ACE-Step 要求 `>=0.16,<0.17`。它还钉死了 `numpy==2.0.2`、`transformers==4.57.0`、`torchtune==0.4.0`，而 torchtune 在 import 时就需要 torchao。所以只能用第二个 venv 加子进程，或者单独做一个镜像，做不到低成本。
2. **速度慢。** RTF≈1，一首 4 分钟的歌约 4 分钟（ACE-Step turbo 是秒级），按实例时长计费时单曲成本高出一个数量级以上。
3. **集成成本。** 没有 seed 参数，进度只有逐帧的 tqdm，没有回调；只能写文件；官方没给显存数字（粗估要 16–24GB 以上）。
4. **权重。** 多出约 22.4 GB。

**以后的做法：** 如果中文 A/B 证明 HeartMuLa 明显更好，单独做一个 flavor（例如 `music-heartmula`，独立 venv）。payload 已经预留了 `engine` 字段，`music/serve.py` 也支持按名字选引擎，所以 TS 侧和结果格式都不用改。来源：https://huggingface.co/HeartMuLa/HeartMuLa-oss-3B-happy-new-year、https://arxiv.org/abs/2601.10547。
