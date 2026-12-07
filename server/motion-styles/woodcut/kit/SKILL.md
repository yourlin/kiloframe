---
name: woodcut-kit
description: 「木刻版画」组件库（Remotion 版）的组件清单和接口。刻版（刀线、排线、形体、放射光、刺点、刻字、滤镜、浮雕）→ 印刷（纸面 / 木版两种模式）→ 版面组件（WoodcutPrint、WoodcutBlock、PrintPull、PlatePeel、WoodcutCanvas）。
---

# woodcut 组件库

全部从 `../../kit/woodcut` 导入。写镜头只需要本页和示范镜头；其余 .ts 文件是引擎实现，不用逐行读，也不要在镜头里重写。一镜 80–150 行。坐标、宽度单位都是像素（1080p 下；`L.k` 是倍数）。时间单位都是**秒**（镜头内 `t = frame / fps`）。

## 0. 两张画布的约定（最重要）

每帧都在两张离屏画布上重画：

- **m：刻版蒙版**。组件交给你时**已经填满黑**（= 没刻的木版）。画**白** = 刻掉（印出来是纸色）；画**黑** = 留下 / 把木头补回来（退墨）。
- **c：色版**。透明画布，画任何不透明的东西（一般 `rgba(0,0,0,a)`）= 色版浓度 a。色版只在 m 刻白的地方显出来。

`draw(m, c, t)` 里的坐标是**版面坐标**：(0,0) 是图幅左上角，`pw = L.IMG.w`、`ph = L.IMG.h` 是右下角（除非传了 `pw/ph`）。相机 `cam` 也用版面坐标。

## 1. 镜头写法

```tsx
import React, { useMemo } from "react";
import { WoodcutPrint, useWoodcut, shape, rays, sky, drawStrokes, plate, ellipse, light, COPPER, seg, eio, lerp } from "../../kit/woodcut";

export default function Shot() {
  const { L } = useWoodcut();
  const pw = L.IMG.w, ph = L.IMG.h;
  const S = useMemo(() => ({                       // 几何只建一次
    night: sky(-200, pw + 200, -200, ph * 0.6, { sp: 13 }),
    hill: shape([[[0, ph], [pw * 0.4, ph * 0.5], [pw, ph]]], { light: light(-0.5, -0.6, 0.4), sp: 8, halo: 5 }),
    burst: rays(pw / 2, ph * 0.4, { n: 36, r1: [200, 500], w: 12, reveal: { t0: 1.0, t1: 1.8 } }),
  }), [pw, ph]);
  return (
    <WoodcutPrint
      plate={COPPER}
      captions={[{ text: "那一年，灯又亮了。", startMs: 300, endMs: 2600 }]}
      cam={(t) => ({ z: lerp(1, 1.08, eio(seg(t, 0, 5))) })}
      draw={(m, c, t) => {
        S.night.draw(m);
        drawStrokes(m, S.burst, { t });
        S.hill.draw(m);
        plate(c, [ellipse(pw / 2, ph * 0.4, 30, 30)], seg(t, 1.0, 1.3));
      }}
    />
  );
}
```

## 2. 版面组件（Woodcut.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `WoodcutPrint` | `draw: (m, c, t) => void`；`cam?: Cam \| (t) => Cam`；`captions?: Caption[]`；`plate?: string`（色版颜色）；`impression?: boolean`（默认 true：头两帧错位）；`mirror?`；`full?`（满版不留纸边）；`pw?/ph?`；`seed?`（纸）、`inkSeed?`（印次）、`reg?: [dx,dy]`、`edge?`、`plateAmt?`、`inkAmt?` | 印好的一张：纸边 + 图幅 + 底边字幕 |
| `WoodcutBlock` | `draw`、`cam`、`pw/ph`、`captions`、`sheen?`（默认 .14）、`mirror?`（默认 true）、`wetX?` | 上了墨的木版在木桌上，镜像 |
| `PrintPull` | `block: (m,c,t)`（木版内容，正像写，自动镜像）；`print: (m,c,t)`（印张内容，t 从揭完算起）；`at: number`（揭印开始秒）；`blockCam?`、`cam?`、`captions?`、`plate?`、`sheen?`、`inkSeed?` | 木版 → 墨辊 → 落纸 → 木刷子 → 揭纸（2 秒，`PULL` 时刻表）→ 印张 |
| `PlatePeel` | `from`、`to: (m,c,t)`；`at`；`dur?`（默认 .7）；`fromCam?`、`toCam?`；`captions?`；`plate?`、`fromPlate?` | 两张印张之间揭纸 |
| `WoodcutCanvas` | `paint: (ctx: PaintCtx) => void` | 最底层：`ctx = {press, g, t, f, fps, W, H, L}`，自己合成（多次硬切、自定义转场；见 D3） |
| `useWoodcut()` | — | `{W, H, L, f, t, fps, dur}` |

类型：`Cam = {x?, y?, z?, r?}`（看版面上 (x,y)，缩放 z，旋转 r 弧度）；`Caption = {text, startMs, endMs}`（相对镜头开头）。

## 3. 印刷工作台（stage.ts）

`Press`（`WoodcutCanvas` 里的 `ctx.press`）：

- `press.printTo(g, (m, c) => …, opts)`：纸面模式印一帧到 g。`opts`：`cam`、`pw/ph`、`full`、`mirror`、`caption: {text, a} | null`、`jolt: [dx,dy]`、`plate`、`seed`、`inkSeed`、`reg`、`edge`、`plateAmt`、`inkAmt`。
- `press.blockTo(g, (m, c) => …, {cam, pw, ph, sheen, wetX, mirror, grainAng})`：木版模式。
- `press.L`：版面 `Layout = {W, H, portrait, k, IMG: {x,y,w,h}, cap: {y, size}}`；`layoutOf(W, H)` 也能算。
- `press.bufs`：4 块 W×H 缓冲（`pullTo`/`peelTo` 会用 0–3 号，自己合成时另建 `canvas(W,H)`）。
- `press.paperTex()`、`press.tableTex()`：白纸、桌面。

函数：
- `jolt(lt)` / `regJolt(lt)`：硬切后头两帧的整版 / 色版错位（lt = 这一印次开始后的秒数）。
- `captionAt(list, t) → {text, a} | null`。
- `onTwos(t)`：量化到 12 fps。
- `pullTo(press, g, lt, drawBlock, frontCanvas, {cam, sheen})`、`PULL = {ink:[0,.6], lay:[.667,.98], rub:[1,1.5], peel:[1.5,2], dur:2}`。
- `peelTo(press, g, u, aCanvas, bCanvas)`：u 0..1。
- `paperBack(press, g, frontCanvas, lt, full?)`、`brayer(g, x, H, k)`、`baren(g, x, y, rot, k)`。
- 底层：`curl(g, up, down, xf, r, {offX, F})`、`peelState(u, W, rmax) → {xf, r}`（trans.ts）。

## 4. 刻法（carve.ts、knife.ts、hatch.ts）

刀线 `Stroke = {p, w, kind, seed, t0, dur, chip}`；`kind: "k" | "v" | "u" | "stab"`。`t0 = -1e9` 表示一开始就刻好。

| 函数 | 返回 | 关键参数 |
|---|---|---|
| `shape(polys: Poly[], o: ShapeOpts)` | `Shape {reg, strokes, halo, polys, tone, draw(m, t?, {fill?, tips?})}` | `light`（`light(x,y,z)`）、`R`、`amb`、`sp` 排线间距、`wmax`、`lo/hi` 明暗区间、`dir`（`"contour"` / 弧度 / 方向场）、`halo` 白边宽、`white`（白形体、黑刀刻暗部）、`tone: reg => (x,y) => 0..1`、`seg`、`gap`、`kind`、`seed`、`res`、`fill`、`reveal: {t0, t1, key?, speed?, jit?}` |
| `cutAlong(path: Pt[], o)` | `Stroke[]` | `w`（数或 `(u, pt) => w`）、`kind`、`closed`、`seg`、`gap`、`seed`、`reveal: {t0, t1, speed?}` |
| `hatch(region, o)` / `lines(region, {angle})` | `Stroke[]` | `dir(x,y)`、`tone(x,y)`、`sp`、`wmax`、`lo/hi`、`gamma`、`seg`、`gap`、`kind`、`seed`、`reveal` |
| `flecks(pts: [x,y,r?][], {r?, angle?, seed?})` | `Stroke[]`（刺点，带 `x/y/r`） | |
| `rays(cx, cy, o)` | `Stroke[]` | `n`、`r0`、`r1: [min,max]`、`w`、`jit`、`bend`、`a0/a1`（扇形）、`kind`、`seed`、`reveal: {t0, t1, jit?}` |
| `carvedText(text, x, y, size, {weight?, align?, sp?, angle?, seed?, reveal?})` | `{strokes, drawCut(m, t), drawSolid(m, color?)}` | 刻字：木版上排线刻出 / 印出后实心 |
| `rings(cx, cy, t, {n, speed, gap, w, max, flat})` | `Stroke[]` | 扩散的半环（每帧现算，便宜） |
| `snowField(n, w, h, seed?)` | `(t, {freeze?, wind?, fall?}) => [x,y,r][]` | 飘雪位置，12 fps 跳格；交给 `flecks` |
| `drawStrokes(m, list, {t?, color?, tips?})` | — | 在时间 t 画刀线；`color:"#000"` = 退墨；`tips` 收集刀尖 |
| `strokePath(g, s, pr)`、`progOf(s, t)`、`chip(g, tip, k?, col?)` | | 单刀画到进度 pr、刀尖翻木屑 |
| `mkStroke(pts, w, {kind, seed, t0, dur, chip})`、`resample`、`spline(cp, step, closed)`、`xform(list, m)`、`retime(list, t0, t1, key, dur)` | | |
| `plate(c, polys \| (c)=>void, a)` | — | 往色版上画 |
| `Region(polys \| (q)=>void, {res, pad, bbox})` | 区域 | `inside`、`dist`、`grad`、`normal` |
| `light(x,y,z)`、`reliefTone`、`dirAngle(a)`、`dirRadial(cx,cy)`、`dirRing(cx,cy,sy)`、`dirContour(reg,a0,depth)` | | 光和方向场 |
| `ellipse(cx,cy,rx,ry,n?,a0?)`、`rect(x,y,w,h)`、`offsetPoly(P,d)`、`pathOf`、`fillPoly` | `Poly` | |

常量：`INK #111111`、`PAPER #EFE8D8`、`WOOD #D8C29C`、`COPPER #C8502A`、`PLATES = {copper, prussian, oxblood}`。

## 5. 滤镜和浮雕（filter.ts、sculpt.ts）

```ts
const S = new Sculpt(600, 400)
  .capsule([100, 200], [400, 180], 40, 30)      // 胶囊（手指、手臂、把手）
  .blob(450, 200, 80, 60, 0.3)                    // 团块（掌、拳、石头）
  .plank([[0, 300], [600, 300], [600, 400], [0, 400]], 20, 10)   // 木板
  .creases(300, 190, 0, 30, 4);                   // 关节褶皱
const img = S.shade(light(0.62, 0.55, 0.42), { amb: 0.08, spec: 0.25 });
const F = woodcutFilter(img, { rect: [x, y, 600, 400], sp: 5, reveal: { t0: 0.5, t1: 2.5, mode: "light" } });
// draw 里：drawStrokes(m, F.strokes, { t })
```

`woodcutFilter(src, {rect, res, sp, wmax, lo, hi, black, white, gamma, a0, tensor, coh, smooth, seg, gap, kind, seed, reveal: {t0, t1, mode: "light"|"radial"|"down"|fn, cx, cy, speed}})` → `{strokes, tone, dir}`。src 是任何画布或图片（`staticFile` 的图片要先加载好，用 `delayRender`）。透明处当黑处理。

## 6. 景物（scenery.ts）

都返回"建一次、每帧 draw(m, t?)"的对象，`reveal` 给了就按时间刻出。

- `peak(px, py, hw, base, {lit, dark, sp, seed, reveal, kind})`：一座山峰（左坡受光斜排、右坡留黑）。
- `sky(x0, x1, y0, horizon, {sp, seed, reveal, glow})`：横刀天空，越近地平线越宽。
- `ground(x0, x1, top, bottom, {sp, seed, reveal})`：刻白的地面（雪地、沙地、水面）。
- `house(x, base, w, h, roofH, {flip, seed, light, reveal})` → `{draw, windows}`。
- `pine(x, base, h, {seed, reveal, snowCaps})`。

## 7. 印刷机（print.ts）

`makePrinter(W, H).render(mask, color, PrintOpts)` → 画布（同尺寸共用一台，返回后马上画走）。`PrintOpts = {mode: "print"|"block", seed, inkSeed, edge, plateAmt, inkAmt, grainAng, sheen, reg, wetX, paper, ink, plate, wood}`。一般不用直接调，组件会调。没有 WebGL2 时自动退到 2D 合成（没有墨色不匀和光泽）。
