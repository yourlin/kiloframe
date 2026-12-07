# Muse Studio 路线图（借鉴 LibTV 调研，2026-11-04）

依据：`docs/research/liblib-features.md`。排序原则：先做纯前端 / 本地 ffmpeg（不需要新模型、不涉及部署），再做引擎能力，最后做需要新云端模型的功能。工作量按 1 人估算（d = 天）。

## 优先级分层

| 层级            | 特点                                     | 包含                                                                                 |
| --------------- | ---------------------------------------- | ------------------------------------------------------------------------------------ |
| P0 · 快速见效   | 纯前端或纯数据，零部署                   | A1 节点工具条、A2 `@` 引用、A3 预设 / 运镜 / 摄像机库、A4 宫格切分                   |
| P1 · 本地能力   | ffmpeg / CPU 本地运行，或只改引擎、Agent | B1 视频帧工具、B2 视频续写、B3 Agent 手动模式 + 成本预算 + 导演 .md、B4 对外开放 MCP |
| P2 · 成片链路   | 引擎新机制 + 轻量模型                    | C1 成片节点、C2 字幕（Qwen3-ASR）、C3 分镜脚本 + foreach 展开、C4 角色库             |
| P3 · 新云端模型 | 要改镜像、重新部署 Endpoint              | D1 TTS 配音、D2 图像编辑工具组                                                       |
| 暂缓            | 成本高或缺少可商用模型                   | 3D 导演台、动作迁移 / 深度动作捕捉、视频去字幕 / 主体消除、音效生成                  |

## 依赖 DAG

```mermaid
flowchart LR
  T0[T0 对口型部署验证<br/>进行中]:::doing

  subgraph P0[P0 · 快速见效]
    A1[A1 节点上下文工具条<br/>1.5d]
    A2[A2 提示词 @ 引用<br/>2d]
    A3[A3 预设/运镜/摄像机库<br/>1.5d]
    A4[A4 宫格切分节点<br/>1d]
  end

  subgraph P1[P1 · 本地能力]
    B1[B1 video.frame / video.trim<br/>1d]
    B2[B2 video.extend 续写<br/>2d]
    B3[B3 Agent 手动模式+成本预算+导演.md<br/>2.5d]
    B4[B4 MCP 开放给外部 Agent<br/>1.5d]
  end

  subgraph P2[P2 · 成片链路]
    C1[C1 edit.compose 成片<br/>拼接+转场+BGM 3d]
    C2[C2 字幕 Qwen3-ASR<br/>2d]
    C3[C3 agent.storyboard + foreach 展开<br/>4d]
    C4[C4 角色库 + input.character<br/>3.5d]
  end

  subgraph P3[P3 · 新云端模型]
    D1[D1 audio.tts 配音<br/>Qwen3-TTS 4d]
    D2[D2 图像编辑工具组<br/>BiRefNet 抠图/扩图/擦除 5d]
  end

  T0 --> A1
  B1 --> A1
  B1 --> B2
  B1 --> C1
  A3 --> A4
  A4 --> C3
  A2 --> C3
  A2 --> C4
  B3 --> C3
  C2 --> C1
  C3 --> C1
  C4 --> C3
  D1 --> C4
  D1 --> C1
  T0 --> D1
  D2 --> C4
  A1 --> D2

  classDef doing fill:#fde68a,stroke:#b45309
```

关键路径（做出「一句话 → 多镜头成片」）：**B1 → A2 → C3 → C1**，另加 C2 字幕。D1 / C4 / D2 是增强项，可以和关键路径并行。

## TODO

### T0 · 进行中

- [x] video-plus 重新部署（生成 + 超分 + 对口型）
- [ ] 真机验证（第一次失败：镜像缺 ffmpeg-python，且构建时的依赖检查失败被 `fi; rm` 吞掉；已修复，重新构建中）：生成视频 → 接歌曲对口型 → 超分 4K；确认主动缩容到 0 生效
- [ ] 核对 MediaPipe 三点映射的对齐效果（嘴部是否偏移），必要时微调 `NOSE_MID`

### P0 · 快速见效（约 6 天）

- [x] **A1 节点上下文工具条**：`NodeTypeSpec.quickActions`；选中节点浮出工具条，一键新建下游节点并连线（图片：超分 / 做首帧生视频 / 宫格切分；视频：超分 / 对口型 / 截首尾帧 / 续写）
- [x] **A2 提示词 `@` 引用**：提示词编辑器支持 `@节点` 芯片；运行时文本内联，图片 / 视频作为参考输入（ref2va、图像编辑）；接入 Agent 导演
- [x] **A3 预设库**：`PROMPT_PRESETS`（角色三视图、多机位九宫格、四宫格剧情推演、电影光影…）、`CAMERA_MOVES`（推拉摇移、环绕、希区柯克变焦…）、`CAMERA_RIG`（机身 / 镜头 / 焦距 / 光圈）；生成节点加三个插入按钮；导演 Agent 把运镜库当词表
- [x] **A4 `image.grid-split`**：本地切 2×2 / 3×3 / 4×4 / 5×5；输出列表，可批量送进视频节点

### P1 · 本地能力（约 7 天）

- [x] **B1 `video.frame` / `video.trim`**：ffmpeg 截首帧 / 尾帧 / 指定时间、片段截取；作品详情和播放器上也加入口
- [x] **B2 `video.extend`**：截尾帧 → H3 i2va（可选 fl2va）→ 拼接；支持多次续写形成长视频
- [x] **B3 Agent 协作**：Chat 加「手动（先出计划再提交）/ 自动」开关；按实例单价 × 预计时长估算成本，项目预算超阈值提醒；导入 `.md` 作为导演角色 / skill
- [x] **B4 MCP 对外开放**：给外部 Claude Code / Codex 用的 MCP server（只监听 127.0.0.1，保留登录鉴权，按用户 token）

### P2 · 成片链路（约 12.5 天）

- [x] **C2 字幕**：`audio.transcribe` 节点，Qwen3-ASR-1.7B + ForcedAligner（字级时间戳 → SRT，可接成片），在 video-plus 上运行（选型见 docs/research/models.md）
- [x] **C1 `edit.compose`**：多段视频按序拼接、转场（硬切 / 叠化）、BGM（接 YuE2，人声段落自动 ducking）、烧录字幕；简易时间线页面 `/edit/:id`
- [x] **C3 `agent.storyboard` + foreach**：故事 / 角色 / 总时长 → 结构化镜头表（时长、景别、运镜、画面、台词）；引擎支持 foreach 按镜头派生「首帧 → 视频」支路并汇入 C1；前置人工审核（先审脚本再生成）
- [x] **C4 角色库**：角色 = 人设 + 参考图 + 三视图 + 表情九宫格（+ 音色，依赖 D1）；`input.character` 同时输出参考图和描述文本；跨项目复用

### P3 · 新云端模型（约 9 天，需要重新部署）

- [x] **D1 `audio.tts`**：Qwen3-TTS-12Hz-1.7B-CustomVoice，9 个预置音色 + 语气指令，角色可绑定音色；和对口型同一台实例
- [x] **D2 图像编辑工具组**：抠图 BiRefNet_dynamic / HR-matting（图像 Endpoint 新能力 cutout）；扩图 = 本地补画布 + Qwen-Image 编辑；擦除 = 工具条一键生成编辑指令（LaMa 需要手绘蒙版，暂不做）
- [x] 接入前逐个核对 benchmark 与许可证（docs/research/models.md）

### 暂缓

- 3D 导演台（先用「多机位九宫格」预设代替）
- 动作迁移 / 深度动作捕捉（Video-Depth-Anything 只有 Small 版可商用）
- 视频去字幕 / 主体消除、音效生成（缺少可商用模型）

## 第二轮：缩小与 LibTV 的差距（2026-11-04）

选型原则：中文优先 → 公开 benchmark 最好 → 权重可商用（见 docs/research/models.md）。

- [x] 声音克隆：CosyVoice3（音色最像，默认）+ Qwen3-TTS-Base（发音最准）；角色可上传声音样本，原文自动识别
- [x] 抠图（BiRefNet）—— 已在云端验证
- [ ] **E1 Wan2.2 A14B 视频**（Apache-2.0，中文最好）：新能力配置「视频 · Wan2.2」，sd.cpp GGUF Q8 + CPU 卸载；文生 / 图生；同一台实例带超分、对口型、语音、分离 —— 代码完成，镜像构建 + 权重暂存中
- [ ] **E2 人声分离**：Mel-Band RoFormer（人声 / 伴奏）+ Demucs htdemucs_ft（四轨）—— 代码完成，随 video-plus 镜像构建
- [ ] **E3 数字人 InfiniteTalk**（Apache-2.0，HDTF Sync-C 9.18）：新镜像，ml.g7e（96GB）；需为 sm_120 适配 xformers / FlashAttention-2（或改用 SDPA）
- [ ] E4 Wan2.2-Animate 动作迁移、Wan VACE 视频编辑（96GB）
- [ ] E5 LongCat-Video 续写 / 长视频（MIT）
- [ ] ⚠️ MiniMax-H3 许可证（不覆盖美 / 欧 / 英 / 韩，营收 > 2000 万美元需授权）待法务确认；部署界面已提示
