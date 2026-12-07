# 微游戏快闪 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/microgame/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图；`demo/D1/games.tsx` 是关卡内容的示范写法。

**"每关一种画风"是怎么实现的**：这个画风**不**依赖或 import 其他画风 skill 的 kit（Skill 之间互不依赖）。它自己在 `kit/` 里按 7 种媒介各写了一套**极简版**的本地组件（`CrayonPage`/`InkPage`/`Terminal`/`PixelScreen`/`RisoPrint`/`BlueprintPage`/`SwissPage`，对应蜡笔、水墨、终端、像素、Riso 孔版、蓝图、瑞士网格），每种只实现该媒介最具识别度的几个视觉特征（纸纹+蜡笔抖线、宣纸+湿墨、CRT 扫描线、像素网格、三版叠印、蓝图网格线、12 栏网格），比完整画风 kit 轻得多。写新关卡时只能从这 7 种媒介外框里选，不能自创第 8 种，也不能去搬其他 skill 目录下的真实 kit 代码。

## 每镜怎么拼：一关的标准写法

- 每关一个组件，用 `MicroGame` 包住，里面放一个媒介外框：

```tsx
import React from "react";
import { MicroGame, CrayonPage, CrayonHero, CrayonHatch } from "../../kit/microgame";

export default function Level05() {
  return (
    <MicroGame cmd="接住！" bpm={120} hold={0.75}>
      <CrayonPage>
        <CrayonHatch d="M100,200 L400,200" box={[0, 0, 1920, 1080]} col="#2b2b2b" gap={6} angle={30} w={3} />
        <CrayonHero x={960} y={700} s={1} arms="up" face="happy" ant={0.3} />
      </CrayonPage>
    </MicroGame>
  );
}
```

- `MicroGame`（`cmd/bpm/hold/dur?/beats?/at?/fuseP?/hideFuse?/boss?`）= 媒介画面 + 引线（`Fuse`，进度 = t/dur）+ 命令词（`CommandWord`，第一帧就在砸），不用自己拼这三层。
- 主舞台（关与关之间的"主持人+生命值"画面）用 `HomeStage`，不要和关卡内容混在同一个组件里——`HomeStage` 的 `screen` 参数直接接上一关/下一关的镜头（常配 `Freeze` 定格）。
- 坐标一律用 `useDesign()` 给的设计画布像素（横屏 1920×1080、竖屏 1080×1920 自动判断），不要写死某个方向的尺寸。
- 时间一律用 `useT()`（`{f, fps, t, dur, s(sec)}`），不手算帧数；放进 `<Sequence>` 子组件里时 `dur` 仍是整镜时长，关长要显式传。
- **不放任何声音组件**（所有动画只由 `useCurrentFrame()` 驱动，没有 `Math.random`、没有外部地址）。
- 图层顺序：`<MicroShot>` 最外层 → 媒介外框（`Box`/`Layer` 铺满画布）→ 角色（`<Scaled>` 内画，局部缩放但描边线宽保持屏幕恒定）→ HUD（`Fuse`/`CommandWord`/`LivesBoard`/`Stamp`）→ `MicroCaptions`（字幕牌，最上层）。

## 风格规则 → 组件

### 节奏与速度阶梯

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 节奏、关卡时长和帧率一起提速 | `LADDER.r1`/`r2`/`boss`（速度阶梯：bpm、关拍数、舞台停留拍数、口令停留、角色帧率、推进/缩回时长），后面的关直接取更快的阶梯档，不要手调单个数字 |
| 角色按老式游戏帧率卡顿播放 | `Stepped fps`（只包角色，帧按 8/12/24 帧/秒走），配合各媒介自己的英雄组件（`PIXEL_HERO`/`TERM_HERO` 等） |
| 一个口令词兼做台词、字幕和重拍 | `CommandWord`（砸入动画 + 停留 `hold` + 缩成左上角标）；`beatAt(bpm, k, t0)`/`beatOf(bpm, t, t0)` 算拍点 |

### 主舞台（关与关之间）

| 风格规则 | 实现 |
|---|---|
| 有主持人和生命值的主舞台 | `HomeStage`（`cam`/`screen`/`lives`/`crack`/`marquee`/`host`/`hero?` 等），内部用 `stageCam` 控制"全景 → 推进电视满屏"的机位曲线 |
| 主持人、主角 | `Host`（`pose: idle/present/slap/shout/facepalm/serious/cheer/point/press`）、`Hero`（`pose: stand/pump/pumpDn/salute/jump/proud/reach/panic/pull`），都只有正面视图 |
| 生命值、关卡号 | `LivesBoard`（`crack`=裂开弹起掉落的那一个）、`StageBadge` |

### 每关内的判定与结果

| 风格规则 | 实现 |
|---|---|
| 引线、火花正好在拍点过结 | `Fuse p beats`（`beats` = 拍数，和节拍对齐） |
| 结果判定 | `Stamp ok x y lt`（绿 OK / 红 ✗，带弹出动画） |
| 失败后的即时回放 | `InstantReplay`（定格→0.5 倍速重放失败前一段→回到当前→继续，配 `replayClock` 算时间） |

### 关与关之间的转场

| 风格规则 | 实现 |
|---|---|
| 一个口令词、几秒钟、一个动作 | `ButtonInsert`（大红按钮特写：速度线 + 手套砸下 + 白闪 + 横幅字）、`TileFlip`（翻牌拼出下一关画面）、`SlotReels`（老虎机滚过前几关缩略） |
| 切换本身就是笑点 | 媒介外框从一关到下一关整体替换（不是淡入淡出渐变），配 `Flash level`（白闪，最多 60%） |

### 主角在各种画风里保留同样标记

| 风格规则 | 实现 |
|---|---|
| 主角标记不变 | 每种媒介外框各有自己的英雄组件（`CrayonHero`/`InkHero`/`TERM_HERO`/`PIXEL_HERO`/`RisoHero`/`BpHero`/`SwissHero`），但统一保留同一套简化造型特征（圆头/简单四肢），不要让主角在不同媒介里变成完全不同的角色设计 |

### 字幕

| 风格规则 | 实现 |
|---|---|
| 字幕牌常驻 | `MicroCaptions captions icon="host"/"hero" inGame?`（金色圆角牌 + 硬阴影 + 图标；第一句两步弹入，之后常驻只换字），`captions` 直接传 `captionsOf("NN")` |

## 竖屏

- `useDesign()` 自动判断横竖屏（1080×1920），`useStageLayout()` 给竖屏下的专属排布（电视改 9:16、关卡牌和生命板并排、主持人站地板上），组件参数不用改。
- `PixelScreen` 的格子数竖屏是 135×240（横屏 240×135），中文走位请改用别的媒介写（像素媒介不支持中文格子对齐）。

## 不要用 / 常见坑

- 不要去其他画风 skill 目录下引用真实 kit 代码来实现某一关的媒介效果——7 种媒介外框都是本 kit 自带的简化版，互相独立。
- 不要自己发明第 8 种媒介外框，关卡只能从现有 7 种里选。
- `PixelScreen` 只认整数格，中文文字不要用它写。
- 不放声音组件；不要用 `Math.random`，所有确定性随机用 `mulberry(seed)`/`hash`。
