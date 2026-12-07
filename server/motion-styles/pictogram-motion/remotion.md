# 象形运动图形 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完——组件库在 `kit/`，做片时位于 `src/kit/pictogram-motion/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图。
4. 不需要外部素材：图案、人形、道具、标志都是代码画的，`kit-public/` 为空，没有生图环节，不配 `gen.md`。

## 每镜怎么拼

- 每镜一个组件，用 `PictoShot` 包住；图层顺序固定：`PictoShot`（底色 + 字体 + 轻颗粒）→ 卡片（`CardSeries` 或单张卡）→ `Hud` → `PictoCaptions`（最上层）。
- 多张卡接成一段用 `CardSeries`，它按拍把 `shots` 接起来，切点自动转场（`trans`）；单独一张卡直接渲染对应组件（`ItemCard`/`ChapterCard`/`CountCard`/`CueCard`…）。
- 字幕用 `<PictoCaptions lines={captionsOf("NN")} .../>`，常驻只换字，不压标题。
- 所有尺寸按 1080p 写，内部乘 `k = 短边/1080`，横竖屏通用；时间用 `useBeat(bpm)`。

```tsx
import React from "react";
import { CardSeries, ItemCard, ChapterCard, Hud, PictoCaptions, PictoShot, PAL, TRANS_CYCLE } from "../../kit/pictogram-motion";

const Shot: React.FC = () => (
  <PictoShot bg={PAL.green.t[2]}>
    <CardSeries
      bpm={150}
      shots={[
        { beats: 8, node: <ChapterCard hue={PAL.green} no="02" title="BALL GAMES" second="球类" /> },
        { beats: 4, trans: "cols", node: <ItemCard hue={PAL.green} layout="A" pose="kick" title="FOOTBALL" second="足球" meta="BALL GAMES   01 / 12" no="01" seed={7} /> },
        { beats: 4, trans: TRANS_CYCLE[1], node: <ItemCard hue={PAL.green} layout="C" pose="shoot" title="BASKETBALL" second="篮球" meta="BALL GAMES   02 / 12" no="02" seed={8} /> },
      ]}
      hud={(i) => <Hud fg={PAL.green.fg} tl={["SERIES NAME", "2027"]} tr={["CH.02  BALL GAMES"]} total={12} current={i} />}
    />
  </PictoShot>
);
export default Shot;
```

## 风格规则 → 组件

### 身份和构图

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 一张卡一个条目 | `ItemCard`（版式 A/M/B/C 一章里轮换）、编号 `no` |
| 方格图案整行左右错位 | `PatternField`（静态）、`BreathingPattern`（呼吸漂移）、`beatStep` 拍点整行跳格 |
| 象形小人 | `Figure`/`figure.ts` 骨架（`Pose`、`joints`、`lerpPose`、`keyPose`）+ `POSES` 动作库（`kit/poses.tsx`），没有合适动作时自己写 `PoseDef` |
| 五个色阶一个色系 | `PAL`（默认一套）、`makeHue`、`PRESETS`（coastal/kitchen 示例）、`CYCLE` 多色章节轮换 |

### 字和字幕

| 风格规则 | 实现 |
|---|---|
| 超大标题 + 第二语言 + 元信息 HUD | `TextBlock`（卡片文字块）、`Hud`（四角等宽字 + 底部刻度） |
| 遮罩上滑 / 元信息打字 | `MaskText`、`TypeOn`、`OutlineNumber`（空心大编号） |
| 字幕常驻只换字 | `PictoCaptions` |

### 动作

| 风格规则 | 实现 |
|---|---|
| 一个速度全片统一 | `useBeat(bpm=150)`，`E.{lin,io,o2,o3,i3,io3,oExp,ioExp,oBack,o5}` 缓动 |
| 人形组装：切条错开滑回 | `PictoStage` 的 `asm` 组装进度 |
| 太阳盘 + 一道扫光 | `SunDisc`（`sweep` 参数） |

### 卡片和场面

| 风格规则 | 实现 |
|---|---|
| 章节卡 / 数字猛砸 / 口令卡 | `ChapterCard` / `CountCard` / `CueCard` |
| 心跳开场 | `PulseOpen` |
| 多色标题猛砸 | `TitleSlam` |
| 图标墙片尾 | `IconWall` |
| 跑道长镜头（同一家族连续感） | `TrackTake`（`drift` 像素/秒的相机漂移） |
| 自己的标志 | `ArcMark`（实心圆 + 色弧） |

### 转场

| 风格规则 | 实现 |
|---|---|
| 行交替滑入 / 列落入 / 推入带阴影 / 四分之一圆 / 虹膜收缩 / 整墙翻牌 | `CardSeries` 的 `trans`：`"rows"\|"cols"\|"slide"\|"quarter"\|"iris"\|"flip"\|"cut"`；普通卡按 `TRANS_CYCLE` 轮换 |

## 竖屏（9:16）

- 方格网仍是短边 / 6；`ItemCard` 的 A/M/C 版合成一种（舞台在上、文字块在下），`ChapterCard` 色带变 4 行高居中。
- HUD 仍在四角；字幕带抬高到距底 220 px。

## 不要用 / 常见坑

- 人形的环境元素（水面、网、坡道）会越进文字栏：用 `PictoStage` 的 `mask`（`x0`/`x1`/`y1`）在文字区前渐隐。
- 浅色系（金、赭）上用米白字对比不够：浅色系一律深字深人形，太阳盘用 `t[4]`。
- 墨色章节的太阳盘看不见：用 `t[3]`（`discColor` 已处理）。
- 每张卡要换图案种子 `seed`，否则连续几张底图一样。
- 字幕和 HUD 刻度会在底部抢位置：开字幕时不画 HUD 刻度。
- 不要模仿真实活动的视觉识别（吉祥物、地标、logo）：自己配色、自己起色名。
