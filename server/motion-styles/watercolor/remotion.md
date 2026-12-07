# 水彩笔刷 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/watercolor/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图。
   - D1、D2：连续的风景。
   - D3：锁定的标本页 / 产品页。

## 每镜怎么拼

- 每镜一个组件，文件为 `src/scenes/NN/index.tsx`，用 `WatercolorShot` 包住。
- 字幕用 `<WatercolorCaptions captions={captionsOf("NN")} />`，`captionsOf` 从 `../../slate/captions` 引入。
- 组件从 `../../kit/watercolor` 引入：`import { … } from "../../kit/watercolor";`。
- **不放任何声音组件。**
- 图层顺序：
  1. `WatercolorShot`（纸）
  2. `PaintCanvas`（风景、植物、印章）
  3. `MistErase` / `BrushReveal` / `PageTurn`
  4. 注释：`ZoneCard`、`Gauge`、`Note`、`Dimension`、`TitleBlock`
  5. `WatercolorCaptions`（最上层）
- 坐标：组件的位置和字号参数一律是设计单位，`u = min(W,H)/1080`。在 `PaintCanvas` 的 draw 里，画笔触前先 `c.scale(f.u, f.u)`。
- 同一片风景跨镜头时，把 `WorldSpec` 放在 `src/shared/`，各镜共用，`camX` 要接续。

```tsx
import React from "react";
import { WatercolorShot, PaintCanvas, usePainted, useFrameInfo, drawThing, seg, gumTree, Note, WatercolorCaptions } from "../../kit/watercolor";
import { captionsOf } from "../../slate/captions";

export default function S01() {
  const F = useFrameInfo();
  const tree = usePainted(7, () => gumTree(1.2));
  const X = F.Wd * 0.5, Y = F.Hd * 0.72;
  return (
    <WatercolorShot>
      <PaintCanvas draw={(c, f) => { c.scale(f.u, f.u); drawThing(c, tree, X, Y, seg(f.t, 0.6, 3.6), { u: f.u, t: f.t, sway: 0.006 }); }} />
      <Note t0={3.4} t1={8} ax={X + 20} ay={Y - 260} lx={X + 120} ly={Y - 400} text="橡树 · 慢慢长的硬木" />
      <WatercolorCaptions captions={captionsOf("01")} />
    </WatercolorShot>
  );
}
```

## 风格规则 → 组件

### 纸、笔触和层次

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 暖色棉纸、纸是橡皮 | `WatercolorShot` / `Paper`。素材 `kit-public/watercolor/paper.webp`（2048×2048，做片时在 `public/watercolor/paper.webp`），由 `Paper`、`WatercolorShot`、`MistErase`、`PageTurn` 自动按 cover 铺满 |
| 透明笔触、干笔飞白 | `mk(pts, w, col, o)`。宽度形态用 `o.prof`：`brush`、`leaf`、`even`、`tip`、`trunk`；毛数 `o.nb`；`o.rough` 0.22；`o.rib` 0.62 |
| 唯一的线：树干暗边 | `edgeOf` |
| 三遍积色平涂、水线 | `washPoly(c, pts, fill, a, 3, 5)`，或 `drawRegion` |
| 一笔笔画入 | `drawList`（每笔占 clamp(4/N, .12, .5)）、`drawThing` / `drawPainted` 的进度 p、`seg` |
| 四层视差 | `WorldItem.layer`：`far` / `mid` / `main` / `fg` |
| 纸色雾带 | `drawWorld` 的 `haze`、`mistBand` |

### 颜色

| 风格规则 | 实现 |
|---|---|
| 区块调色、数据色带、其他题材调色 | `ZONES`（desert / mulga / wood / wet / rain）、`RAMP`、`MOODS` |
| 颜色即数据、量化成档 | 多个 `WorldZone` 自动渐变、`rampColor(v, stops, bands)`、`mixZone` |

### 动作和相机

| 风格规则 | 实现 |
|---|---|
| 进画面边走边画 380 单位 | `WorldItem.span`（默认 380）、`paint: [起, 止]` |
| 爆发 0.9 秒 | `WorldItem.burst` |
| 画完轻摇 | `sway`（组件参数和 `sway(t, amt, ph)`） |
| 刷边揭开、地平线墨笔 | `drawWorld` 的 `reveal` / `horizon`，或 `BrushReveal` |
| 雾洗 | `MistErase` |
| 翻页【推】 | `PageTurn` |
| 相机横移、上摇 | `camX` / `camY`，用 `monotone` 关键帧 |
| 慢推 | 外层 `scale` 1→1.15，用 `eio` |
| 缓动 | 只用 `ss`、`eio`、`eo`、`ei`，`fade2` 做淡入淡出包络 |

### 点睛和注释

| 风格规则 | 实现 |
|---|---|
| 太阳印 / 印章 | `drawSeal` / `SunSeal`，放在 `drawWorld` 的 `behind` |
| 标本页色带下划线 | `drawSwatch` |
| 标注加引线 | `Note` / `HandNote` / `Leader`。锚点用 `itemScreen(world, id, camX, camY)` 跟着相机算 |
| 区块卡、量表 | `ZoneCard`、`Gauge` |
| 量高 | `camY` + `Dimension` + `tallTree` + `drawTinyHuman` |
| 分层示意 | `LayerScale` |

### 变化、地图和天气

| 风格规则 | 实现 |
|---|---|
| 画出来的变化 | `WorldItem.change: { at, col?, regrow? }`，火焰用 `drawFlame` |
| 随时间变的地图 | `drawRegion` + `rampColor` + `outlineStrokes`，轮廓用 `strokeAlong` |
| 雨、鸟 | `drawRain`、`drawBirds` |

### 文字

| 风格规则 | 实现 |
|---|---|
| 片名刷出 | `TitleBlock` |
| 字幕 | `WatercolorCaptions`（竖屏自动放大 1.25 倍，基线自动移到 86%） |

### 生成器

- 已有：`gumTree`、`tallTree`、`canopyTree`、`needleTree`、`vaseShrub`、`shrub`、`roundBush`、`flowerBush`、`flower`、`tussock`、`hummockGrass`、`treeFern`、`groundFern`、`fanPalm`、`vine`、`farTree`、`cloud`、`mesa`。
- 自己加生成器时只用 `mk`、`clump`、`edgeOf`：结构笔先 push，细节笔后 push；颜色从 `PLANT` 或场景的 3～5 个色里取。

## 两种常用画面的组件配方

**标本页（D3）**

1. 0～1.4 秒用 `drawRegion` 画托底，`a` 取 0.3～0.45。
2. 主角用 `drawThing` 画入；主角画到 70% 时开始 `Note`，每条间隔 0.6 秒。
3. 右侧文字块：大字，加一道 `drawSwatch` 下划线，再加 `drawSeal`（半径 30～40）。
4. 结尾可以接 `MistErase`。

**连续风景（D1、D2）**

1. 用 `useWorld` 建至少 2 个 `WorldZone`。
2. 太阳印放在 `behind`。
3. `ZoneCard` 放左上，`Gauge` 放右上。
4. 一个主角配一条 `Note`，锚点用 `itemScreen` 算。

## 竖屏

- `drawWorld` 的 `horizonAt` 默认 0.6。
- `Gauge` 宽度缩到 240。
- 字幕由 `WatercolorCaptions` 自动调整。

## 跨镜转场

- 镜头之间的转场由平台插入：Root 的 `TransitionSeries` 按分镜 `storyboard.scenes[].transition`（不写则用 kit.json `transitions.default` = `fogWash`）从 kit 的 `PRESENTATIONS` 取演示组件，长度 `TRANSITION_FRAMES`（36 帧 = 1.2 s）。可选：`fogWash`（雾洗回白纸再画出下一镜）、`paintIn`（刷边从左往右刷出下一镜）。
- 转场期间上一镜**停在最后一帧**、下一镜从第 0 帧开始播。镜头组件**不要**自己在结尾做雾洗 / 淡出、在开头从空白纸淡入：最后一帧就是定格画面，要是完整的画。下一镜开头约 0.4 秒会被雾或刷边部分遮住，这段里不放关键文字（画入可以照常开始）。
- `MistErase` / `BrushReveal` / `PageTurn` 仍可在**镜内**用（同一镜里换区块）；不要在镜头里自己写 `TransitionSeries`。
- `WatercolorCaptions` 在最后一句说完 0.6 秒后自己消失，不要另外加常驻字幕。

## 不要用 / 常见坑

- 不要用 `c.fill()` 纯色填形状。大面积形状用 `washPoly` 或 `drawRegion`，再用 `mk` 宽笔加暗部、`edgeOf` 加边。小圆形用 4～6 片 `leaf` 形态的短宽笔叠出来，不要用一笔细长的 `even`。
- 不要用 `Math.random`，改用 `rnd` / `pick` / `withSeed`。
- 笔触只能在 `usePainted` / `useStrokes` / `useWorld` 里用固定种子建，draw 里只负责画。要在 draw 里临时建笔（火焰、印章），必须包 `withSeed(固定种子, …)`，否则每帧形状都会变。
- 几千笔每帧逐笔画太慢，画完的部分要用精灵。`drawThing`、`drawWorld` 已经自动处理；自己用 `sprite` / `drawPainted`。
- 风景里植物的 x 要在区块的 `from` / `to` 范围内，世界两端各留一个画面宽度。
- `Note` 的锚点一定要用 `itemScreen` 随相机算。
- 不放声音组件。
- 山火事件缺的烟团和灰烬带：自己用 `washPoly` 和径向渐变组合，火焰用 `drawFlame` 并包 `withSeed`。
