# Kiloframe · 千帧 AI 创作工作室

[English](README.md)

Kiloframe 是一个本地运行的 Web 创作工作室，把开源权重的图像、视频、语音、音乐和数字人模型整合在同一个工作区里。
你写下想法，AI Agent 在节点画布上为你搭好流程；每一步生成都在 **Amazon SageMaker 异步推理** 上执行——
Endpoint 由 Studio 帮你部署，空闲时**自动缩到 0**，只在生成时计费。

> **样例代码，不适用于生产环境。** 本项目演示如何在 Amazon SageMaker 上编排开源生成模型。用于生产前请自行评审、
> 测试并加固（身份认证、监控、成本控制、内容安全）。部署会在你的账号里创建计费的 AWS 资源。

## 能做什么

- **统一入口**：输入一句想法，自动新建画布，Agent（Claude Code / Codex / Gemini CLI / Kiro CLI，通过
  [Agent Client Protocol](https://agentclientprotocol.com) 接入）替你搭好工作流。在 Studio 内的对话里，会产生费用的操作（生成图像 / 视频 / 歌曲、运行工作流）
  每次都会先弹窗请你批准，并显示费用估算——这一点由 Studio 服务端强制执行，即使 Agent CLI 处于自动批准模式也一样（唯一的例外是外部 Agent 令牌，见 [Agent](#agent)）。
- **节点画布**：文本、图片、视频、音频、脚本五种节点；拖拽连线、`@` 引用上游结果、一键整理、撤销重做、分组、故事板视图、自动保存。
- **模板**：16 个常用场景（电商商品图、视频自动加字幕、配音 + 对口型、人声分离、长镜头、口播数字人……；其中一个需要本项目未内置的乐谱规划运行时，界面上会标注「需要运行时」）；Agent 搭出的流程自动存进「我的模板」。
- **SageMaker 上的能力**：文生图、超分、抠图、文 / 图生视频、视频续写、对口型、配音与声音克隆、语音识别与带时间轴字幕、
  人声 / 伴奏分离、数字人（一张人像 + 一段音频 → 说话视频）、根据歌词生成歌曲。
- **运维**：按能力在多个 Endpoint 间路由、缩容到 0 并主动缩容、冷启动与费用估算、项目预算、任务可续传（服务重启、断网都不丢）。

## 内置模型

内置的只有权重许可证宽松的模型（另有对口型用的 LatentSync，见下表）。权重**不随仓库分发**：部署时从原发布方（主要是 Hugging Face）
进入**你自己的** AWS 账号——缓存到你的 S3 桶、由 Endpoint 按固定 commit 下载，或者构建进你自己构建的运行时镜像。

#### Hugging Face 上的权重

下表的许可证取自每个 Hugging Face 仓库的 `license` 标签（2026-12-07 核对），以仓库里的许可证文件为准。

| 能力               | 模型                                | Hugging Face 仓库                                                                                     | 许可证                  |
| ------------------ | ----------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------- |
| 文生图             | Z-Image Turbo                       | [Tongyi-MAI/Z-Image-Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo)                           | Apache-2.0              |
| 文生图             | FLUX.2 klein 4B                     | [black-forest-labs/FLUX.2-klein-4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B)         | Apache-2.0              |
| 抠图               | BiRefNet（通用）                    | [ZhengPeng7/BiRefNet_dynamic](https://huggingface.co/ZhengPeng7/BiRefNet_dynamic)                     | MIT                     |
| 抠图               | BiRefNet（人像发丝）                | [ZhengPeng7/BiRefNet_HR-matting](https://huggingface.co/ZhengPeng7/BiRefNet_HR-matting)               | MIT                     |
| 超分               | SeedVR2 3B（ComfyUI 打包版）        | [numz/SeedVR2_comfyUI](https://huggingface.co/numz/SeedVR2_comfyUI)                                   | Apache-2.0              |
| 文生视频           | Wan2.2 T2V-A14B（GGUF）             | [QuantStack/Wan2.2-T2V-A14B-GGUF](https://huggingface.co/QuantStack/Wan2.2-T2V-A14B-GGUF)             | Apache-2.0              |
| 图生视频           | Wan2.2 I2V-A14B（GGUF）             | [QuantStack/Wan2.2-I2V-A14B-GGUF](https://huggingface.co/QuantStack/Wan2.2-I2V-A14B-GGUF)             | Apache-2.0              |
| 视频（文本编码器） | UMT5-XXL 编码器（GGUF）             | [city96/umt5-xxl-encoder-gguf](https://huggingface.co/city96/umt5-xxl-encoder-gguf)                   | Apache-2.0              |
| 视频（VAE）        | Wan 2.1 VAE                         | [Comfy-Org/Wan_2.1_ComfyUI_repackaged](https://huggingface.co/Comfy-Org/Wan_2.1_ComfyUI_repackaged) ¹ | Apache-2.0              |
| 对口型             | LatentSync 1.6                      | [ByteDance/LatentSync-1.6](https://huggingface.co/ByteDance/LatentSync-1.6)                           | CreativeML OpenRAIL++-M |
| 对口型（VAE）      | SD VAE ft-MSE                       | [stabilityai/sd-vae-ft-mse](https://huggingface.co/stabilityai/sd-vae-ft-mse)                         | MIT                     |
| 配音               | Qwen3-TTS 1.7B CustomVoice          | [Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice)   | Apache-2.0              |
| 声音克隆（兜底）   | Qwen3-TTS 1.7B Base                 | [Qwen/Qwen3-TTS-12Hz-1.7B-Base](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base)                 | Apache-2.0              |
| 声音克隆           | Fun-CosyVoice3 0.5B                 | [FunAudioLLM/Fun-CosyVoice3-0.5B-2512](https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512)   | Apache-2.0              |
| 语音识别           | Qwen3-ASR 1.7B                      | [Qwen/Qwen3-ASR-1.7B](https://huggingface.co/Qwen/Qwen3-ASR-1.7B)                                     | Apache-2.0              |
| 字幕时间轴         | Qwen3-ForcedAligner 0.6B            | [Qwen/Qwen3-ForcedAligner-0.6B](https://huggingface.co/Qwen/Qwen3-ForcedAligner-0.6B)                 | Apache-2.0              |
| 人声 / 伴奏分离    | Kim Mel-Band RoFormer               | [KimberleyJSN/melbandroformer](https://huggingface.co/KimberleyJSN/melbandroformer)                   | MIT                     |
| 数字人             | InfiniteTalk                        | [MeiGen-AI/InfiniteTalk](https://huggingface.co/MeiGen-AI/InfiniteTalk)                               | Apache-2.0              |
| 数字人（底模）     | Wan2.1 I2V 14B 480P                 | [Wan-AI/Wan2.1-I2V-14B-480P](https://huggingface.co/Wan-AI/Wan2.1-I2V-14B-480P)                       | Apache-2.0              |
| 数字人（音频编码） | chinese-wav2vec2-base               | [TencentGameMate/chinese-wav2vec2-base](https://huggingface.co/TencentGameMate/chinese-wav2vec2-base) | MIT                     |
| 歌曲生成           | ACE-Step 1.5（Turbo + 5Hz LM 1.7B） | [ACE-Step/Ace-Step1.5](https://huggingface.co/ACE-Step/Ace-Step1.5) ¹                                 | MIT                     |
| 歌曲生成           | ACE-Step 1.5 XL-sft                 | [ACE-Step/acestep-v15-xl-sft](https://huggingface.co/ACE-Step/acestep-v15-xl-sft) ¹                   | MIT                     |
| 歌曲生成           | ACE-Step 5Hz LM 4B                  | [ACE-Step/acestep-5Hz-lm-4B](https://huggingface.co/ACE-Step/acestep-5Hz-lm-4B) ¹                     | MIT                     |

¹ 这些仓库后来改了名，旧名会自动跳转：`Comfy-Org/Wan_2.1_ComfyUI_repackaged` → `Comfy-Org/Wan-2.1`，`ACE-Step/*` → `ACE-Music/*`。
代码里仍用旧名。

**LatentSync 1.6**（CreativeML OpenRAIL++-M）允许商用，但有使用限制：禁止冒充他人、禁止制造虚假信息、禁止未经同意使用他人肖像。
部署前请确认接受。

#### 不在 Hugging Face 上的权重

构建运行时镜像时下载，并做 SHA-256 校验。

| 能力                 | 模型                                                                      | 来源                                                                                                     | 许可证       |
| -------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------ |
| 超分                 | Real-ESRGAN x4plus、x4plus anime 6B、general v3（含降噪）、anime video v3 | [xinntao/Real-ESRGAN releases](https://github.com/xinntao/Real-ESRGAN/releases)                          | BSD-3-Clause |
| 超分                 | SwinIR-L x4（真实场景 GAN）                                               | [JingyunLiang/SwinIR releases](https://github.com/JingyunLiang/SwinIR/releases/tag/v0.0)                 | Apache-2.0   |
| 人声 / 伴奏分离      | Demucs v4 `htdemucs_ft`                                                   | [facebookresearch/demucs](https://github.com/facebookresearch/demucs)（权重在 `dl.fbaipublicfiles.com`） | MIT          |
| 对口型（人脸关键点） | MediaPipe Face Landmarker（float16）                                      | [Google MediaPipe 模型](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker)           | Apache-2.0   |

#### 许可受限的可选扩展

`sagemaker/extensions/` 另外提供两个模型，它们的许可证**不宽松**。只有你自己部署时才会用到。

| 能力         | 模型       | Hugging Face 仓库                                                                                                                                                                                                            | 许可证                                 |
| ------------ | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| 带音频的视频 | MiniMax-H3 | [MiniMaxAI/MiniMax-H3](https://huggingface.co/MiniMaxAI/MiniMax-H3)；GGUF [unsloth/MiniMax-H3-GGUF](https://huggingface.co/unsloth/MiniMax-H3-GGUF)；VAE [Comfy-Org/MiniMax-H3](https://huggingface.co/Comfy-Org/MiniMax-H3) | MiniMax H3 Community License（非 OSI） |
| 带人声的歌曲 | YuE2 3B    | [m-a-p/YuE2-3B](https://huggingface.co/m-a-p/YuE2-3B)，VAE [m-a-p/YuE2-Vae](https://huggingface.co/m-a-p/YuE2-Vae)                                                                                                           | CC BY-NC 4.0（仅限非商业）             |

- **MiniMax H3 Community License**：只在"排除地区"以外授权。排除地区是**欧盟、英国、韩国和美国**。在这些地区使用、复制或展示模型及其输出都不在授权范围内，使用前请确认你的使用地点和部署位置都在授权范围内。
  另外，年收入超过 2000 万美元要先取得 MiniMax 书面授权；商业产品界面上要显著标明"MiniMax H3"；还要遵守它的可接受使用政策（禁止军事用途、禁止冒充他人、机器生成内容必须标明等）。
  它的编码器 Qwen3-VL-32B 是 Apache-2.0。部署前请阅读 [LICENSE](https://huggingface.co/MiniMaxAI/MiniMax-H3/blob/main/LICENSE)。
- **YuE2**（CC BY-NC 4.0）：仅限非商业使用，并需署名。

#### 托管服务（不涉及权重）

以下按 API 调用，适用各服务商的条款，不是模型许可证：

- **Agent CLI**：Studio 的 Agent（Claude Code、Codex、Gemini CLI、Kiro CLI）以及质检节点里可选的 Agent 评审，用的是你给这些 CLI 配置的语言模型（例如经 Amazon Bedrock 或 Anthropic API 使用 Claude）。Studio 不附带也不指定这些模型。
- **Amazon Polly**：可选的文字转语音。
- **外部生成服务**（可选，`server/src/saas/`，使用你自己的 API key）：fal.ai、kie.ai、可灵、BytePlus ModelArk，提供 Seedream、Seedance、可灵 3.0 Omni、GPT Image 2、MiniMax H3、Suno、ElevenLabs 音乐等模型（完整列表见 `server/src/saas/catalog.json`）。

每个模型的 benchmark 和机型建议见 [docs/models.zh-CN.md](docs/models.zh-CN.md)。**你部署的每个模型，都需要你自己确认并遵守其许可证。**

### 接入自己的模型

模型目录是可插拔的：把 [`config/models.example.yaml`](config/models.example.yaml) 复制为 `config/models.local.yaml`（不会提交到 git），可以添加：

- `profiles`：能力组合，在部署页显示为 Endpoint 卡片（如「视频 · 生成 + 超分 + 对口型」）；
- `variants`：可部署的模型版本，包括要缓存的 Hugging Face 仓库和版本（`weights`）；
- `imageModels`：图像节点「模型」下拉框的选项；
- `guides`：Agent 为某个模型系列写提示词时参考的指南。

重启后新条目就会出现在部署向导里。模型版本必须是运行时镜像已经支持的架构（例如 Wan2.2 的其他 GGUF 量化版）；全新架构需要补推理代码。
同一能力部署了多个模型时，节点里可以指定用哪个版本。

## 快速开始

| 方式       | 命令                                                                                                     | 访问                            |
| ---------- | -------------------------------------------------------------------------------------------------------- | ------------------------------- |
| 本地       | `scripts/quickstart.sh`                                                                                  | http://localhost:8787           |
| 容器       | `docker compose up --build`（或 `scripts/container-run.sh`）                                             | http://localhost:8787           |
| Amazon EC2 | 部署 [`deploy/ec2/kiloframe-ec2.yaml`](deploy/ec2/kiloframe-ec2.yaml)，再用堆栈输出里的 SSM 端口转发命令 | http://localhost:8787（经隧道） |

详见 [docs/run-modes.zh-CN.md](docs/run-modes.zh-CN.md)。Node.js 依赖始终按提交的 `pnpm-lock.yaml` 安装（`pnpm install --frozen-lockfile`），各 `package.json` 里的版本范围只在重新生成锁文件时才起作用。

本地运行需要 Node.js 24+（推荐 26）、pnpm 10（`npm install -g pnpm@10.30.3`；Node.js 25 起不再自带 corepack）、Python 3.10+，部署模型需要 AWS 凭证；ffmpeg 可选。
首次登录 `admin` / `password`：系统会要求你修改密码，然后选择界面语言（中文或英文），界面、示例项目和模板都会使用这个语言。

没有 AWS 凭证时以**演示模式**运行（生成占位作品），可以先体验完整流程。有凭证后，在「设置 → AWS 与基础资源」一键配置 S3 桶、
最小权限的 SageMaker 执行角色和完成通知（SNS → SQS），再到「设置 → 模型部署」部署模型。桶用的是 SageMaker 默认桶
`sagemaker-<区域>-<账号>`；如果它已经存在，会被沿用**并修改**：打开全部四项「阻止公共访问」，没有默认加密时加上 SSE-S3，
在桶策略末尾追加一条只允许 TLS 访问的 `Deny` 语句，并为 Studio 的前缀添加 S3 智能分层生命周期规则（已有规则保留）。

## Agent

| Agent       | 命令                                                   |
| ----------- | ------------------------------------------------------ |
| Claude Code | `npx -y @agentclientprotocol/claude-agent-acp@0.100.0` |
| Codex       | `npx -y @agentclientprotocol/codex-acp@2.5.0`          |
| Gemini CLI  | `npx -y @google/gemini-cli@0.67.0 --experimental-acp`  |
| Kiro CLI    | `kiro-cli acp`（需先 `kiro-cli login`）                |

通过 npx 启动的适配器都固定了精确版本（`server/src/settings.ts` 里的 `AGENT_PACKAGES`），npm 上发布新版本不会被自动运行。
它们以你本机用户的权限运行：调高版本前请先看该适配器的发布说明。

使用前先在本机登录对应的 CLI。每个对话都有自己的 MCP 工具桥，使用只对当前用户和当前项目有效的短期令牌（生成作品、搭建和运行工作流、套用模板）。
在这些对话里，每个会产生费用的工具调用（生成图像 / 视频 / 歌曲、运行工作流）都会被 Studio 服务端拦下，直到你在显示费用估算和项目预算的弹窗里批准；
这不依赖 Agent 自己的权限设置。本机上的其他 Agent 可以在「设置 → 外部 Agent 接入」创建可吊销的令牌接入；这些令牌代表你操作一个项目，
只为你信任的 Agent 创建。这类令牌默认不能发起付费生成；如果创建时勾选了「允许直接发起付费生成」，它发起的付费生成**不会**弹窗确认
（外部 Agent 没有 Studio 对话可以显示弹窗）。

## 架构

```
浏览器 ──► Studio（Node.js，默认 127.0.0.1:8787，SQLite）
              ├─ ACP ──► 本机编码 Agent ──MCP (stdio)──► Studio 工具 API
              └─ 工作流引擎（DAG，可续传）
              ▼
   S3 输入 → InvokeEndpointAsync → SageMaker 异步 Endpoint（image | video + 语音 | avatar | music）
                                     └─ S3 输出 + 进度 ─► SNS → SQS ◄── Studio 长轮询（只出站）
```

运行时镜像用 AWS CodeBuild 在你的账号里构建（本机不需要 Docker），存在 Amazon ECR；大模型权重（生图、Wan2.2、InfiniteTalk、ACE-Step）只缓存到 S3 一次，由 Endpoint 只读挂载。
配音、对口型、抠图和人声分离模型在第一次使用时从 Hugging Face 按固定 commit 下载。

## 安全

- Studio **默认监听 127.0.0.1**（`KILOFRAME_HOST`；容器镜像在容器内监听 `0.0.0.0`，但端口只发布到宿主机的 127.0.0.1）。
  不要把 `KILOFRAME_HOST` 设成非回环地址。服务会校验 Host / Origin 头（额外允许的 Host 值来自 `KILOFRAME_ALLOWED_HOSTS`），
  会话 Cookie 为 `HttpOnly` + `SameSite=Strict`，登录有限流。从其他机器访问请用 SSH 隧道（`ssh -L 8787:127.0.0.1:8787 <主机>`）
  或 EC2 模板的 SSM 端口转发。
- 内置的账号密码只适合个人或小团队在一台机器上使用；要作为共享服务提供时，请在前面接入你所在组织的身份认证。
- 没有入站端口：完成通知通过长轮询 SQS 获取。
- EC2 模板：安全组没有入站规则、强制 IMDSv2、根卷加密、实例角色只能操作 Studio 自己的资源，Studio 创建的每个 IAM 角色都必须带权限边界。
- S3 桶开启全部四项「阻止公共访问」、默认加密（原来没有时）和只允许 TLS 访问的桶策略语句；生成的作品下载到 Studio，只对已登录用户提供，不会公开发布。

## 负责任地使用

声音克隆、对口型和数字人可能被滥用来冒充他人。只使用你有权使用、并已获得本人同意的声音和人像；遵守每个模型的许可证和使用限制
（例如 LatentSync 的许可证禁止冒充他人、制造虚假信息、未经同意使用他人肖像）；按要求为 AI 生成内容做标注。你要对自己生成的内容负责，
并遵守适用于你的法律法规。

## 开发

```bash
scripts/quickstart.sh --dev   # 前端 http://localhost:5173（热更新）+ API http://127.0.0.1:8787
pnpm check                    # 类型检查 + lint + 格式检查
pnpm test                     # server 测试 + SageMaker 侧 Python 测试（不需要 GPU / AWS）
```

## 费用

费用按 Studio 在你账号里创建的资源计：SageMaker Endpoint 实例运行期间（空闲时缩到 0，空闲后的第一个请求有几分钟冷启动）、
S3 上的权重和作品存储、Amazon ECR 上的运行时镜像存储、构建镜像和缓存权重的 CodeBuild 时长，以及少量 CloudWatch、SNS、SQS 用量。
GPU 实例很贵——每次部署和生成前请查看界面上的估算（Studio 内 Agent 对话发起的付费操作总要等你批准；创建时勾选了「允许直接发起付费生成」的外部 Agent 令牌除外），善用项目预算，不再使用的 Endpoint 在「设置 → 模型部署」里删除。
空闲策略选「工作时间常驻」或「始终常驻」时，实例会一直运行并按时计费。

## 许可

本项目代码采用 MIT-0 许可，见 [LICENSE](LICENSE)。第三方组件与模型权重各有许可证，见 [THIRD-PARTY-LICENSES](THIRD-PARTY-LICENSES)。

### 个人自用与 Remotion 许可

本仓库按**个人自用**维护。代码生成动画模块（`server/src/motion/`、`server/motion-runtime/`、`scripts/motion-p0/`）用
[Remotion](https://www.remotion.dev) 4.0.539 渲染。Remotion 采用 [Remotion License](https://github.com/remotion-dev/remotion/blob/main/LICENSE.md)，
是源码可见许可，不是开源许可。按这个许可，个人、不超过 3 名员工的营利组织、非营利组织，以及评估阶段可以免费使用；
其他组织要购买 [Remotion 公司许可](https://www.remotion.dev/docs/license/pricing)。本仓库的 MIT-0 许可不覆盖 Remotion，
也不授予任何与 Remotion 有关的权利。

如果你不符合免费条件，又没有公司许可，运行 Studio 前请删除 `server/src/motion/`。这个模块是可选的，Studio 的其他功能不受影响。
