---
name: kit-engraving
description: 铜版画组件库（Remotion 版）的接口：一张 canvas 的版画纸、按刻版顺序出现的墨线（刻线引擎）、手工水彩、铜版特写和刻刀、揭版转场、放大圆框和引线、刻字和手写注释、毛边纸条字幕。
---

# 铜版画组件库 `engraving`

做片时在 `src/kit/engraving/`，镜头里 `import { … } from "../../kit/engraving"`。示范镜头见 `../demo/D1~D3/index.tsx`。

## 1. 一个镜头的标准写法

整张画面是**一张 canvas**：重的几何（刻线、上色区域、圆框内容）在 `useMemo` 里建一次，`draw(ctx, v)` 每帧按 `v.t`（镜头内秒数）画。不要在 draw 里累加状态。

```tsx
import React, { useCallback, useMemo } from "react";
import { AbsoluteFill } from "remotion";
import { PlateCanvas, View, B, engraveShape, scheduleBuild, borderInk, applyCam, sheet, plateTitle,
  printVignette, camPath, wide, EngravingCaptions, sheetOf } from "../../kit/engraving";
import { captionsOf } from "../../slate/captions";

const Shot: React.FC = () => {
  const film = useMemo(() => {
    const v = sheetOf(1920, 1080);                          // 竖屏片子用 sheetOf(1080, 1920)
    const { ink, shape } = engraveShape("M0 -150 C80 -150 150 -80 150 0 C150 80 80 150 0 150 C-80 150 -150 80 -150 0 C-150 -80 -80 -150 0 -150 Z",
      { at: B.xf(960, 600, 1.5), spacing: 4, style: "contour" });
    scheduleBuild(ink, 0.3, 3.3);                           // 轮廓 → 第一族排线 → 交叉 → 暗部，3 秒刻完
    const frame = new B.Ink(); borderInk(frame, v.border); frame.schedule("main", 0.2, 2.6, { conc: 1.2 }); frame.build();
    const cam = camPath([[0, { cx: 960, cy: 600, z: 2.2 }], [3.2, wide(v)]]);
    return { ink, shape, frame, cam };
  }, []);
  const draw = useCallback((ctx: CanvasRenderingContext2D, v: View) => {
    applyCam(ctx, v, film.cam(v.t));                       // 进入相机坐标（纸面世界坐标）
    sheet(ctx, v);                                          // 纸、版色、版痕
    film.ink.draw(ctx, v.t);                                // 已刻的线；正在刻的线在生长
    film.frame.draw(ctx, v.t);
    plateTitle(ctx, v, v.t, "一颗珍珠", "Pinctada margaritifera", 3.0);
    printVignette(ctx, v);                                  // 最后：印刷品暖色暗角（屏幕坐标）
  }, [film]);
  return (
    <AbsoluteFill>
      <PlateCanvas draw={draw} />
      <EngravingCaptions captions={captionsOf("01")} />
    </AbsoluteFill>
  );
};
export default Shot;
```

图层顺序固定：`sheet` → `Wash.draw`（上色，在墨线下）→ `ink.draw`（墨线）→ 边框 → 文字 → 引线 → 圆框 → `printVignette` →（`drawTissue`）；字幕 `EngravingCaptions` 是 canvas 外的 HTML 层，永远最上。

## 2. 坐标、相机

| 接口 | 说明 |
|---|---|
| `PlateCanvas({ draw })` | 唯一的画布。`draw(ctx: CanvasRenderingContext2D, v: View)` 每帧调用一次，进入时已经是"屏幕 = 纸面 1×"的坐标 |
| `View` | `{ W, H` 画布像素；`sw, sh` 纸面世界尺寸（横屏 1920×1080、竖屏 1080×1920）；`k` 每单位像素数；`portrait`；`plate` 版痕矩形；`border` 双线边框矩形；`t` 秒；`frame`；`fps }` |
| `sheetOf(w, h)` / `useSheet()` | 不进 draw 时取纸面规格（useMemo 里用 `sheetOf`） |
| `applyCam(ctx, v, cam, pre?)` | `cam = { cx, cy, z, rot? }`：纸面点 (cx, cy) 放到画面中心，放大 z 倍 |
| `screen(ctx, v)` | 回到屏幕坐标（暗角、刻刀这类不随相机的东西） |
| `screenOf(v, cam, x, y)` | 纸面点 → 屏幕坐标 |
| `wide(v)` | 全版 1× 的相机 |
| `camPath([[秒, cam, 缓动?], …])` | 关键帧相机；缩放对数插值，缩放变化大时平移按 1/z 线性（拉远像匀速后退）。缓动默认 `EASE.inOut`，属于到达该关键帧的那一段 |
| `breathe(cam, t, t0, t1, amt=0.02)` | 静止画面上 ≤2% 的呼吸推镜（上色时） |
| `rideWithRoundel(spec, t, start, frame, zStart=4.5, settle=0.6)` | 招牌一镜头：相机跟着飞行的圆框，落位后放松到阅读取景 `frame` |
| `tipOf(ink, group, t)` | 某组第一条线在 t 秒时的刀尖 `{x, y, dx, dy, cut}`，相机跟拍刀尖用 |
| `seg(t, a, b)`、`lerp`、`clamp01`、`EASE.{inOut,out,smooth,linear}`、`BEAT = 0.625` | 时间工具；旧版时间网格是 96 BPM（一拍 0.625 秒） |

## 3. 刻线引擎 `B`（burin）

| 接口 | 说明 |
|---|---|
| `B.xf(x, y, s=1, rot=0, flip=false)` | 放置变换（局部 → 纸面） |
| `B.shape(d, xf)` | SVG path 字符串 → `{ polys` 闭合环, `lines` 开放线, `path: Path2D`, `bbox }` |
| `B.ellipse(cx, cy, rx, ry, rot?)`、`B.ring(pts)` | 椭圆、点列 → 同上的形状 |
| `new B.Ink()` | 有顺序的刻线库。`ink.group(名)` 之后加的线都归这一组 |
| `ink.schedule(组或组数组, t0, t1, { conc })` | 给一组线排刻线时间：按加入顺序扫过形体，刀速恒定，`conc` 同时在刻的条数（轮廓 1～16，排线 40～90） |
| `ink.instant(组, t=-1)`、`finished(ink)` | 一组 / 全部立即视为刻完（成品图版） |
| `ink.build()` | 排完时间后必须调用一次 |
| `ink.draw(ctx, t, { color?, wScale?, dx?, dy? })` | 画到 t 秒为止刻出的线；正在刻的线在生长。`wScale` 线宽倍数（缩小图形时补偿线宽） |
| `B.outline(ink, pts, { w, light, vary, run, pinch })` | 闭合轮廓：背光一侧加粗（×0.45～1.35），分几刀刻成，交接处变细 |
| `B.stroke(ink, pts, w)` | 一条开放的刻线（两头尖、中间鼓） |
| `B.hatch(ink, polys, { angle, spacing, bend, tone, thr, wMin, wMax, swell, excl })` | 一族平行排线，`bend` 弯向形体；线宽跟 `tone(x,y)`（0 亮～1 暗），低于 `thr` 不刻；`excl` 是前面挡住它的形状（遮挡） |
| `B.engraveTone(ink, polys, { angle, spacing, tone, g })` | 刻版三遍：`g`、`g2`（交叉）、`g3`（暗部第三族）三组 |
| `B.contourHatch(ink, polys, { spacing, tone, thr, wMax })` | 顺着形体的等距线（圆润物体） |
| `B.stipple`、`B.fur` | 点刻（按明暗密度）；短毛（梳向 `dir(x,y)`） |
| `B.formTone(polys, { light })` | 任意形状 → 枕形打光的明暗场 `tone(x,y)` |
| `B.sphereTone`、`B.cylTone`、`B.linTone`、`B.blobTone`、`B.addT`、`B.maxT` | 解析明暗场和组合；光向 `B.LIGHT`（左上） |
| `B.RNG(seed)`、`B.noise1/2` | 带种子的随机和噪声（不要用 Math.random） |
| `engraveShape(d, { at, light, spacing, wMax, outlineW, style, angle, ink, g })` | **最常用**：任意闭合形状 → 轮廓 + 三遍排线，组名 `${g}ol/h1/h2/h3`；`style: "hatch"`（直线弯向形体）或 `"contour"`（等距线） |
| `scheduleBuild(ink, t0, t1, prefixes=[""])` | 按刻版顺序给 engraveShape 的四组排时间（轮廓 0～37%，h1 27～73%，h2 53～90%，h3 73～100%） |

排线间距按图形大小定：约为图形高度的 1/180（600 px 高的图形 3.1～3.7 px），后一族略宽（×1.1、×1.25）。

## 4. 纸、文字、圆框

| 接口 | 说明 |
|---|---|
| `sheet(ctx, v, tone=1)` | 纸（`#f1e8d2`，纤维、帘纹、霉斑，世界坐标纹理随相机放大）+ 版色 + 压印斜边（左上暗、右下亮） |
| `borderInk(ink, rect, { gap=9 })` | 双线边框（2.4 px 粗线 + 0.8 px 细线，间隔 9），作为墨线可以刻出来 |
| `engraveText(ctx, 文本, x, y, { size, weight, italic, track, align, p, color })` | 罗马大写**逐字刻出**（每个字从左向右露出），`p` 0～1 进度；中文自动用正体 |
| `writeScript(ctx, 文本, x, y, { size, p })` | 手写注释，一笔从左写到右（湿边渐变） |
| `wrapLines(ctx, 文本, maxW, { size, font })` | 定字号断行（中文按字、西文按词，两行时等长），**不缩字** |
| `plateTitle(ctx, v, t, 标题, 副题, p0, y=132)` | 版面标题：50 px 600 字重字距 0.16，下面 24 px 斜体；p0 秒开始刻，0.9 秒刻完 |
| `RoundelSpec` | `{ from: {x,y,r}` 部位, `to: {x,y,r}` 槽位, `ring, burn, travel: [秒, 秒]`, `lift?` } |
| `roundelAt(spec, t)` | 圆框此刻的 `{x, y, r, ring, burn, travel}`（null = 还没开始） |
| `drawRoundel(ctx, v, r, content(ctx, k))` | 圆内磨平 → 画 content（按**半径 500** 的局部坐标写）→ 刻双线圆（2 px + 0.75 px） |
| `drawLeader(ctx, from, r, { wp, num, numP })` | 0.95 px 引线：部位上的黑点 → 拐点 → 圆框边，根部斜体图号 |
| `routeLeader(from, slot, 障碍多边形, v, clearance=34)` | 算引线拐点（避开翅膀、身体等），useMemo 里算一次 |
| `roundelLabel(ctx, x, y, t, { name, latin, note, at, noteWidth=380, noteSize=29 })` | 圆框下三行：17 px 大写名称、20 px 斜体学名、29 px 手写注释；`y` 传圆框底边 |
| `drawTissue(ctx, v, p, lines, tt)` | 衬纸从上落下盖住版面（0.7 秒 easeOut），上面刻几行字 |
| `printVignette(ctx, v, amt=0.2)` | 暖色暗角（multiply，四角 `rgba(120,86,46,0.2)`） |
| `PAL`、`FONTS` | 颜色表（纸 `#f1e8d2`、版色 `#e8ddc2`、墨 `#1c1510`、霉斑 `#9a6a34`）、字体 |

## 5. 上色 `Wash`

```ts
const wash = new Wash({ scale: 1.5 });     // 缓存分辨率；圆框里的小图用 0.55
wash.add({ path, polys, color: "#d9962a", alpha: 0.72, origin: [x, y], t0: 1.0, dur: 1.25, spill: 3.5, lift: 0.55, seed: 1 });
// draw 里：sheet 之后、ink.draw 之前
wash.draw(ctx, t);
```

透明水彩 multiply 在纸上、墨线下：越线 3.5 px、错位 (2, 1.5) px、湿边水痕、低频浓淡、大面积有 1～2 处回流，从 `origin` 带毛边的湿前沿晕开。`path`/`polys` 来自 `B.shape` 或主体的 `regions`。

## 6. 铜版特写和揭版

| 接口 | 说明 |
|---|---|
| `drawCopperScene(ctx, v, cam, { ink, tCut, guide, burin: { group, lift, swarf } })` | 整屏铜版：抛光铜面和划痕、窗光反射、凹槽（暗槽 + 亮毛刺）、底稿、刻刀（菱形钢杆、蘑菇木柄，偏 0.22 rad）和卷起的铜屑 |
| `guideOf(ink, 组[])` | 描在铜上的底稿（淡划痕） |
| `drawPeel(ctx, v, u, { copper, paper, paperInk })` | 揭版转场：u 0→1，纸从铜版上斜着揭开；三个回调各画整屏（`paperInk(pre)` 用 `applyCam(ctx, v, cam, pre)` 画镜像的墨线） |
| `Copper.*` | 底层：`drawCopper`、`copperLight`、`drawGrooves`、`drawBurin`、`drawSwarf` |

## 7. 主体怎么建

组件库不带现成主体：每支片子按题材用 `engraveShape` 和 `B.hatch` 拼自己的主体。示范镜头的蜜蜂（`demo/D1/subjects/bee.ts`，圆框放大图在 `details.ts`）是一个完整的例子，只用来学怎么拆部件、排遮挡、分组。

- 每个部件一个形状（`B.shape(svg路径, B.xf(x, y, s))` 或 `B.ellipse`），按"从前到后"建，前面的形状作 `excl` 挡住后面部件的排线；
- 每个部件沿自己的轴排线（`angle` 取部件的方向），关节和重叠处加一块暗部（`B.addT(tone, B.blobTone(...))`）；
- 组名统一用 `ol`（轮廓）、`h1`、`h2`、`h3`，第一条长线单独一组（如 `ol0`）方便跟拍；
- 上色的区域另存一份 `{path, polys}`（形状自带），交给 `Wash.add`；
- 主体很重（几千条线），只在 useMemo 里建一次；同一镜不要建两份同一个主体，缩小显示（原大、圆框里）就复用同一个 Ink 加 `wScale`。

## 8. 字幕 `EngravingCaptions`

`<EngravingCaptions captions={[{ text, from, to }]} maxWidth? />`：底部居中的毛边纸条（`#f4eddb`、柔和投影），字 `#2b1e14` 38 px（竖屏 ×1.25），最多两行；纸条常驻，换句只换字，新句 0.4 秒从左到右写出。竖屏时离底边 160 px。字幕开着时，底部 15%（竖屏 20%）不放标注和号召语。
