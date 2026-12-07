---
name: remotion-watercolor
description: 「水彩笔刷」Remotion 组件库的组件清单和接口：笔触引擎、植物生成器、四层视差风景、纸面转场、注释层、字幕。
---

# 水彩笔刷组件库（watercolor）

做片时在 `src/kit/watercolor/`，镜头里 `import { … } from "../../kit/watercolor";`。素材 `public/watercolor/paper.webp`（棉纸）由组件自己引用。

## 0. 两种坐标

- **px**：Canvas 的原始坐标、`useVideoConfig()` 的宽高。
- **设计单位**：`u = min(W, H) / 1080`，横屏 1920×1080 时 1 单位 = 1 px；竖屏 1080×1920 时也是 1。`Wd = W/u`、`Hd = H/u` 是设计单位下的宽高。**组件的位置、字号参数一律是设计单位**；在 `PaintCanvas` 里画笔触前先 `c.scale(F.u, F.u)`。

## 1. 镜头标准写法

```tsx
import React from "react";
import { WatercolorShot, PaintCanvas, usePainted, useFrameInfo, drawThing, seg, gumTree, Note, WatercolorCaptions } from "../../kit/watercolor";
import { captionsOf } from "../../slate/captions";

export default function S01() {
  const F = useFrameInfo();                               // t 秒、W/H px、u、Wd/Hd、portrait
  const tree = usePainted(7, () => gumTree(1.2));        // 固定种子建一次，带精灵缓存
  const X = F.Wd * 0.5, Y = F.Hd * 0.72;                 // 根部（设计单位）
  return (
    <WatercolorShot>                                     {/* 纸 + 字体 */}
      <PaintCanvas draw={(c, f) => { c.scale(f.u, f.u); drawThing(c, tree, X, Y, seg(f.t, 0.6, 3.6), { u: f.u, t: f.t, sway: 0.006 }); }} />
      <Note t0={3.4} t1={8} ax={X + 20} ay={Y - 260} lx={X + 120} ly={Y - 400} text="橡树 · 慢慢长的硬木" />
      <WatercolorCaptions captions={captionsOf("01")} />
    </WatercolorShot>
  );
}
```

图层顺序：`WatercolorShot`（纸）→ `PaintCanvas`（风景、植物、印章）→ `MistErase` / `BrushReveal` / `PageTurn` → 注释（`ZoneCard`、`Gauge`、`Note`、`Dimension`、`TitleBlock`）→ `WatercolorCaptions`（最上层）。

**规则**：笔触只在 `usePainted` / `useStrokes` / `useWorld` 里建（固定种子），`draw` 里只画；`draw` 每帧从 `f.t` 算一切。要在 draw 里临时建笔（会每帧变形的火焰、印章），包 `withSeed(固定种子, …)`。

## 2. 外壳和画布（Canvas.tsx）

| 接口 | 说明 |
|---|---|
| `WatercolorShot` | 镜头外壳：棉纸 + 默认字体（Noto Sans CJK SC）+ 墨色 |
| `Paper` | 只有纸（翻页、局部纸片用） |
| `PaintCanvas({ draw: (c, F) => void, style? })` | 全屏透明 Canvas 2D 层，每帧调用 draw；`F: Frame = { t, f, fps, W, H, u, Wd, Hd, portrait }` |
| `useFrameInfo(): Frame` | 同上，给组件用 |
| `usePainted(seed, () => 生成器结果)` | 建一株并缓存精灵，返回 `{ S, spr, …生成器的附加字段 }` |
| `useStrokes(seed, () => T)` | 建任意笔触或数据，只建一次 |
| `useWorld(seed, () => WorldSpec): World` | 建整片风景（第 5 节）；spec 函数里可以用 `rnd` 随机撒植物 |

## 3. 笔触引擎（engine.ts）

| 接口 | 说明 |
|---|---|
| `mk(pts: Pt[], w: number, col: string, o?: StrokeOpts): Stroke` | 一笔。`o.prof`：`"brush"` 粗起渐细（默认）、`"leaf"` 两头尖、`"even"` 平笔、`"tip"` 粗根细尖、`"trunk"` 基部外扩；`o.nb` 毛数（默认 w≥6 时 3～9，否则 0）；`o.a` 不透明度 0.92；`o.rib` 笔身系数（有毛 0.62）；`o.rough` 宽度噪声 0.22 |
| `drawS(c, s, p = 1, col?, am = 1)` | 画一笔到长度的 p（移动的笔尖） |
| `drawList(c, L, p)` | 一组笔按顺序画出，每笔占 clamp(4/N, .12, .5) |
| `sprite(L, col?, res = 1): Sprite` / `drawPainted(c, L, spr, p)` | 精灵缓存；p<1 逐笔画、p≥1 贴缓存 |
| `qcurve(x0,y0,x1,y1,bend,n)` / `qctrl(...)` / `polar(x,y,角,长,bend,n)` | 中心线（弧度：0 向右，-π/2 向上） |
| `clump(S, cx, cy, r, n, cols, o)` | 叶团：椭圆里撒 n 片点叶（`sx sy dir spread l0 l1 w0 w1 a0 a1`） |
| `edgeOf(s, side, w, col, a)` | 沿一笔一侧的深色边笔（唯一的"线"） |
| `washPoly(c, pts, fill, a, passes = 3, jit = 5)` | 三遍积色平涂 |
| `mistBand(c, W, y0, y1, a, col)` | 纸色雾带 |
| `strokeAlong(ring, w, col, o)` | 沿折线每 segLen 一笔（轮廓、海岸线） |
| `withSeed(seed, fn)` / `rnd(a,b)` / `pick(arr)` | 带种子的随机数（不要用 Math.random） |
| `seg ss eio eo ei clamp lerp fade2` | 区间进度、smoothstep、easeInOutCubic、easeOutCubic、easeIn^2.2、淡入淡出包络 |
| `monotone([[秒, 值], …])` | 单调三次关键帧（相机路径，不过冲） |
| `sway(t, amt, ph)` | 轻摇的切变量 |
| `vnoise fbm hash mixc rgba hex2rgb rampColor(v, stops, bands, log)` | 噪声、颜色、色带取色（bands>0 量化成档） |

## 4. 生成器（plants.ts）

都返回 `{ S: Stroke[], … }`，局部坐标根部在 (0,0)、向上为负，`sc=1` 是横屏主层大小。

| 生成器 | 是什么 | 附加字段 |
|---|---|---|
| `gumTree(sc, hm=1, leafCols=PLANT.gum)` | 浅色干阔叶树，稀疏下垂叶团 | `woody leaves shoots fork` |
| `tallTree(sc)` | 1500～1720×sc 高的白干大树（上摇量高） | `top tx` |
| `canopyTree(sc, {emergent, noButt, cols, lite})` | 深色干、板根、浓密层层叶团 | `top crown` |
| `needleTree(sc)` | 墨色干、下垂针叶 | |
| `vaseShrub(sc, cols)` | 花瓶形灌木 | `stems top` |
| `shrub(sc, cols)` / `roundBush(sc, cols)` | 大叶灌木 / 矮圆灌丛 | |
| `flowerBush(sc, flowers)` / `flower(sc, petal, n)` | 开花灌木 / 一枝花（标本页） | `flower` 有 `head` |
| `tussock(sc, cols, n)` / `hummockGrass(sc)` | 草丛 / 圆丘硬草 | |
| `treeFern(sc)` / `groundFern(sc)` / `frond(S, …)` | 树蕨 / 地蕨 / 一片羽叶 | |
| `fanPalm(sc)` / `vine(sc)` | 扇叶棕榈 / 垂藤 | |
| `farTree(sc, cols, tall)` | 远景树剪影 | |
| `cloud(sc, col)` | 5 道横向干扫的云 | |
| `mesa(sc, w, h, cols, edge)` | 横向叠扫的岩丘、台地 | |
| `drawTinyHuman(c, X, Y, sc)` / `drawFlame(c, X, Y, h, t, i)` / `drawBirds(c, cx, cy, t, n, spread, sc)` | 直接画：比例小人、一簇火焰（包 withSeed）、一群小鸟 | |

自己加生成器：同样的写法（只用 `mk`、`clump`、`edgeOf`），颜色从 `PLANT` 或场景的 3～5 个色里取，结构笔先 push、细节后 push。

## 5. 风景（world.ts）

```ts
const world = useWorld(3, () => ({
  seed: 11,
  zones: [{ name: "dry", from: -1600, to: 800, pal: ZONES.desert, farAmp: 14, midAmp: 8, texture: "sand", horizon: "#6e3a24" },
          { name: "wood", from: 800, to: 3600, pal: ZONES.wood, texture: "grass" }],
  items: [{ id: "hero", layer: "main", x: 1200, make: (sc) => gumTree(sc), sway: 0.006 }, /* 循环撒更多 */],
  clouds: [{ x: 600, y: 160 }],
}));
// draw 里：
drawWorld(c, world, { t: f.t, camX, camY, reveal, horizon, sky, haze, behind: (cc) => drawSeal(cc, …), hook: (cc, pl, p) => {…} });
```

- `WorldZone`：`from/to` 世界 x（主层单位）；`pal: ZonePalette`（`ZONES.*` 或 `MOODS.*` 或自己写 `{sky, far2, far, mid, ground}`）；`farAmp/midAmp` 远山、中景起伏；`texture`：`sand dry grass leaf litter none`；`horizon` 地平线墨色。相邻区块的颜色和起伏自动渐变。
- `WorldItem`：`layer`（`far mid main fg`，视差 .25/.55/1/1.55，缩放 .38/.62/1/1.75，透明 .5/.78/1/.95）、`x`、`make(sc)`、`scale`、`dy`、`sway`、`span`（位置画入的距离，默认 380）、`paint: [起, 止]`（按时间画入）、`burst`（这一秒起 0.9 秒画完）、`change: { at, col?, regrow? }`（交叉淡到焦黑剪影、再画新芽）。
- `WorldView`：`camX` 主层世界 x 在画面中心；`camY` 上摇量（向上为正，单位）；`reveal` 0～1 刷边揭开并推着画入前沿（默认 1）；`horizon` 地平线墨笔刷出 0～1；`sky` 天色；`haze` 层间雾带；`behind(c)` 天色之后、山之前画（太阳印）；`hook(c, pl, p)` 每株主层植物画完后调用（c 已在植物根部）。
- `itemScreen(world, id, camX, camY)` → 根部在画面上的设计单位坐标（放标注用）；生成器的附加字段在 `world.byId[id].g`。
- `mixZone(world, camX, key)` 当前相机处的混合色。
- 世界宽度控制在 12000 单位以内；`horizonAt` 改地平线高度（默认横屏 0.69、竖屏 0.6）。

## 6. 画布小件（draw.ts）

| 接口 | 说明 |
|---|---|
| `drawThing(c, g, X, Y, p, { u, t, sway, ph, alpha, scale })` | 放一株 usePainted 的结果（根部在 X,Y 设计单位）；p 画入进度 |
| `drawSeal(c, x, y, r, k, col?, bar?, seed?)` | 朱红太阳印 / 印章，k 出现进度（0.6 秒） |
| `drawSwatch(c, x, y, len, w, col, p, seed)` | 刷一道色票、下划线 |
| `drawRegion(c, ring, fill, { a, reveal, center, outline, draw })` | 平涂一块区域（地图块、示意色块），径向揭开；`outline` 用 `outlineStrokes(ring)` 预建 |
| `paperHalo(c, x, y, w, h, a)` | 纸色柔光垫底 |
| `drawRain(c, Wd, Hd, t, I)` | 斜向细雨 |

## 7. 纸面转场（Wash.tsx）

| 组件 | 说明 |
|---|---|
| `MistErase({ progress })` | 两层纸波浪上沿升起，把下面抹回白纸（建议 3.3 秒） |
| `BrushReveal({ progress, direction: "right" \| "down", children })` | 波浪刷边揭开 children（建议 3.2 秒） |
| `PageTurn({ progress, children })` | 新的一页从右滑入盖住（建议 1.0～1.4 秒），children 是新页内容 |

progress 传线性进度（`seg(t, a, b)`），缓动在组件里。

## 8. 注释层（Annotations.tsx）

| 组件 | 说明 |
|---|---|
| `HandNote({ text, x, y, p, size=30, weight=300, align, color, opacity, tilt=-1.5 })` | 手写标注，纸色光晕，从左写出 |
| `Leader({ x0, y0, x1, y1, p, bend=18 })` | 钢笔引线，终点 3 单位圆点 |
| `Note({ t0, t1, ax, ay, lx, ly, text, size, bend, align, lead })` | 引线 + 手写字的组合（t0 起 0.6 秒引线，0.3 秒后写字；t1 前 0.5 秒淡出） |
| `Label({ text, x, y, size=15, align, opacity, spacing=3 })` | 小号大字距标签（底边对齐 y） |
| `ZoneCard({ a, b, num, total, name, sub, color, x=82, y=84 })` | 左上区块卡 |
| `Gauge({ a, b, label, value, text, min, max, ticks, log=true, color, xr, y=90, width=276 })` | 右上量表，value 可每帧变 |
| `Dimension({ x, y0, y1, p, label, labelP })` | 竖向尺寸线 + 手写数 |
| `LayerScale({ x, top, bottom, t0, levels: {text, y, at}[] })` | 分层刻度 |
| `TitleBlock({ t0, title, kicker, second, y, size=124, opacity })` | 居中标题块（标题 1.6 秒刷出，副题 +1.0 秒、第二行 +1.4 秒淡入） |
| `SunSeal({ at, x, y, r=58, color, bar })` | 太阳印组件版 |

## 9. 字幕（Captions.tsx）

`WatercolorCaptions({ captions: CaptionLine[], size=36 })`，`CaptionLine = { text, from, to, sub? }`（秒）。直接用 `captionsOf("NN")`；要第二语言行时给每句加 `sub`。不加框，底部居中，细体斜体，自动平衡折成两行，纸色光晕；常驻、只换字。竖屏字号 ×1.25、基线在 86%。

## 10. 常量（theme.ts）

`PAPER INK INK2 ACCENT{vermilion, vermilionDark, rain}`、`ZONES{desert, mulga, wood, wet, rain}`、`MOODS{harbour, garden, dusk}`、`PLANT{straw sage salt gum gold ash fern rain rainLite palm wattle shoots bark}`、`RAMP`（干→湿 6 色）、`FONT`、`LAYOUT`、`LAYERS`。
