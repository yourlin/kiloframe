---
name: papercut-red-kit
description: 「红色窗花剪纸」Remotion 组件库的接口清单：底纸、剪纸片（Add/Cut/Inset）、纹样库、团花、折剪展开、背光和投影光、剪字片名和横批字幕、布景、关节剪纸人、纸的转场。
---

# 红色窗花剪纸组件库（papercut-red）

做片时在 `src/kit/papercut-red/`，镜头里 `import { … } from "../../kit/papercut-red";`。素材在 `public/papercut-red/`（底纸贴图，`PaperGround` 自己会引用）。
所有尺寸都是**画面像素**；组件内部按 `u = 短边 / 1080` 换算旧版的像素数字，横竖屏都能用。画面只由 `useCurrentFrame()` 决定（组件都收 `t` 秒，用 `usePaperTime()` 取）。

## 1. 一个镜头的标准写法

```tsx
import React from "react";
import { PaperShot, PaperSvg, Tuanhua, CutTitle, PaperCaptions, usePaperTime, useU } from "../../kit/papercut-red";
import { captionsOf } from "../../slate/captions";

export default function S01() {
  const { t } = usePaperTime();          // t 秒（24 格顺滑），ts = step12(t)（12 步/秒）
  const { W, H, u } = useU();            // 画面宽高、尺度 u
  return (
    <PaperShot ground="rice">            {/* 底纸：rice 宣纸 / indigo 夜色纸 / ink 墨色夜空 / jade / black */}
      <PaperSvg>                         {/* 整屏 SVG，剪纸片都放在这里；可以叠几层 */}
        <Tuanhua x={W / 2} y={H * 0.45} r={300 * u} />
        <CutTitle text="团圆" x={W / 2} y={H * 0.8} size={140 * u} t={t} t0={0.3} />
      </PaperSvg>
      <PaperCaptions captions={captionsOf("01")} t={t} />   {/* 字幕永远最后 */}
    </PaperShot>
  );
}
```

图层顺序：`PaperShot`（底纸）→ 布景 `PaperSvg`（远 → 近）→ `NightLight`（夜景才用）→ 发光层 `PaperSvg`（`BacklitRosette part="glow"`、`ProjectedPattern`、`Bloom`）→ `PaperCaptions`。

## 2. 纸（Paper.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `PaperShot` | `ground?: Ground; groundOffset?: [x,y]; groundZoom?: number; vignette?: number` | 镜头外框：底纸 + 字体。`vignette=1` = 桌面暖晕暗角 |
| `PaperGround` | `kind; offset; zoom; tint; vignette` | 单独一张底纸（转场背面、片中片） |
| `PaperSvg` | `style?` | 整屏 SVG 层（坐标 = 画面 px） |
| `Piece` | `box: [x0,y0,x1,y1]`（必填，包住外形）`; color; transform; scale; z; edge; grain; seed; stack; opacity; shadowColor` | **一片剪纸**。children 是蒙版操作。`z` 纸离地高度：0 无影、1 贴纸、3～8 飞起/翻起；`scale` = 1 个片单位在屏幕上的 px（片被 transform 缩放时传进来，刀口和纸影保持屏幕宽度）；`stack` 叠纸厚度 2～6 层 |
| `Add` / `Cut` | `d: string; rule?; transform?` | 留下 / 剪掉一个形状（按顺序叠，后写的盖前写的） |
| `AddLine` / `CutLine` | `d; w` | 留一条红线（阳刻线）/ 剪一条等宽缝 |
| `Inset` | `d; ins = 4; gap = 1.6` | 内刻线：轮廓内侧 ins 处剪一道 gap 宽的缝（人物、大块红纸都要） |
| `PaperText` | `x; y; size; weight = 900; anchor; cut?; spacing` | 文字形状：默认是留下（阳刻字），`cut` 时剪成孔（印章） |
| `InvertInk` | children | 里面的 Add 画黑、Cut 画白（自己做"孔"蒙版时用） |

```tsx
const body = toD(P([[0,0],[120,-20],[140,90],[10,110]]));          // 平滑 + 手剪抖动
<Piece box={[-10,-30,150,120]} transform={`translate(${x} ${y}) scale(${k})`} scale={k}>
  <Add d={body} />
  <Inset d={body} />
  <Cut d={sawRow([[20,20],[120,10]], 12, 6)} />
  <Cut d={plum(70, 70, 16)} />
</Piece>
```

## 3. 路径和纹样（geom.ts、motifs.ts）

- `geom`：`rnd(k, s)` 确定性随机；`P(pts)` 平滑 + 抖动（人物、植物）、`Pl(pts)` 尖角 + 抖动（建筑、机器，不要平滑）；`curve`、`densify`、`wob(poly, amp=.35)`、`ellipsePoly`；`toD(poly, closed)`、`circleD`、`rectD`；矩阵 `mul`、`matStr`、`applyM`；`pol(r, a)`。
- `motifs`（都返回要剪掉的 path d）：`sawRow(pts, h, sp, side, gapFrac)` 锯齿孔排（毛、草、瓦、流苏）；`sawEdge(pts, h, sp, side, jit)` 锯齿边（返回折线，拼外轮廓）；`crescent(cx,cy,r,a0,a1,t)` / `crescentPts` / `crescentRows(x0,y0,x1,y1,r,t)` 月牙和鳞片；`swirl(cx,cy,r,turns,w)` 旋涡、`doubleSwirl` 关节涡、`cloudCut` 云纹；`plum(cx,cy,r)` 梅花孔；`rosette(cx,cy,r,n)` 花瓣团；`coin` 铜钱（返回 `{cut, keep}`）；`dots(pts, r)`；`strands(base, n, gap, w)` 平行发丝；`taper(pts, w)` / `taperD` 两头尖的刻线；`along(pts, step)` 按弧长取样。

## 4. 团花（Tuanhua.tsx）

- `Tuanhua`：`x; y; r`（画面 px）`; color; rot; z; wedges?: Mat[]; creases = true; seed; opacity`。一个 45° 楔形 × D4 镜像 8 份，中圈阳刻（灯笼、如意卷、锯齿环），内外圈阴刻，16 瓣花边。
- `WedgeMask`（一个楔形的蒙版内容，放进自己的 `Piece`）、`D4`（8 个变换）、`TR = 400`（楔形单位半径）、`outerR(a)`、`wedgePoly()`、`TRI`、`TuanhuaHolesMask`（孔 = 白）。
- 复制：一张团花飞出、变成很多窗花 = 同一个 `Tuanhua` 在不同位置按 12 步弹出（`pop`）。

## 5. 折—剪—展开（Fold.tsx）

- `FoldCutUnfold`：`t; timeline?: FoldTimeline; front; back; camera = true; base = 0.37; cx; cy`。俯拍桌面整段，自带相机（推近折角 → 跟刀尖 32% → 展开拉开、绽开时放大一跳）。放在 `<PaperShot ground="rice" vignette={1}>` 里，绽开那一刻加 `<WarmFlash t={t} at={timeline.bloom} />`。
- `FoldTimeline = { folds: [t1,t2,t3]; cut: [c0,c1]; unfolds: [u1,u2,u3]; bloom }`（秒）。每折 0.55 s，所以三折之间至少 0.6 s；剪至少 2 s；展开间隔 0.25 s。`FOLD_DEMO` = 旧版时间（折 0/1/2，剪 2.5–5.4，展开 6/6.25/6.5，绽开 7）。
- 单独用：`Scissors`（`transform; open 0.03～0.55; scale; z`，刃尖朝 +x，约 46 单位长）、`Scraps`（`t; scraps: {t0,x,y,k}[]; scale`）、`flapM(n, s)`、`foldS(u)`、`cutPathAt(u)`、`foldCamera(t, L)`。

## 6. 光（Light.tsx）——夜景和"背光时刻"

| 组件 | 参数 | 说明 |
|---|---|---|
| `NightLight` | `ambient = "rgb(214,214,236)"; pools?: {x,y,r,color?,a?}[]; opacity` | 夜景光照：盖在布景上（multiply），暖光池相加。发光物放在它上面 |
| `BacklitRosette` | `x; y; r; I 0..1; bloom = 1; rays = 0; rot; transmit = "#b51d18"; part = "all" \| "window" \| "glow"` | 背光团花窗：光场（#fff6d6 → #ffc46e → #ec782e）× 透射色，孔全亮；两级辉光（10/40 px，0.55/0.7）；`rays` 放射光（0.5）。有窗格时 `part="window"` 放窗格下面，`part="glow"` 放 NightLight 上面 |
| `GlowWindow` | `x; y; w; h; I; lattice; latticeColor; bloom` | 一扇亮起来的方窗（房子窗洞后面放它，亮灯一拍一扇） |
| `ProjectedPattern` | `x; y; r; tx; ty; squash = [1.25,0,-0.9,0.3]; color; a; blur; clipD?; spot` | 团花纹样投到地上 / 角色身上（`clipD` 限定在角色外形里，`spot` 加一团实心暖光） |
| `Bloom` | `strength; r1 = 10; r2 = 40` | 通用辉光（发光字、金箔、灯笼） |
| `WarmFlash` | `t; at; x; y; r; a = 0.35` | 一次暖色闪光，exp(-4t) 衰减 |

## 7. 字（Text.tsx）

- `CutTitle`：`text; x`（中心）`; y`（基线）`; size; t; t0; stagger = 0.06; color; weight = 900; spacing; popK = 1.18; z = 1.4`。阳刻剪字逐字 12 步弹出。
- `Seal`：`char; x; y`（左上）`; size; t; t0`。红方块、字剪成孔，出现一步放大 1.5 倍。
- `SawStrip`：`x; y; w; h = 40; flip; holes = true`。锯齿纸带（片名上下）。
- `PaperCaptions`：`captions: {text, from, to}[]`（直接用 `captionsOf("NN")`）`; t; size = 44; color = "#a8111f"`。横批字幕：常驻、宽度固定、只换字；第一次两步落下。
- `InkLine`（墨字小字，淡入 0.4 s）、`GoldFlecks`（金箔碎点）、`textWidth(s, size, weight)`。

## 8. 布景（Scenery.tsx）

- `Layer`：`depth; camX; camY; zoom`。视差层（远 0.3、中 0.6、近 1）。
- `Hills`：`y`（山脚）`; height; color; seed; w; x; clouds; bottom = 400; z`。锯齿山脊 + 云纹 + 刻线。
- `House`：`x; y`（墙底中心）`; s; w = 420; h = 230; color; seed; win; door; z`。窗洞是孔，`houseWindow(w,h)` 给窗洞位置（在它后面放 `GlowWindow`，坐标 × s）。
- `PlumBranch`：`x; y; s; dir; color`。`PunchedSnow`：`t; n; color; fall`（0 = 星，奶白）`; area; size`（倍数，组件内部已乘 u）。`Lattice`：`x; y; w; h; n; m; color; frame; bar`（节点梅花孔）。`Lantern`：`x; y; h; color; rot`。

## 9. 关节剪纸人（Rig.tsx）

- `CutFigure`：`x; y`（髋部铆钉，脚底约 +170 × s）`; s`（1 = 身高约 360 px）`; pose: Pose; face: Face; color; nearColor; farColor; flip; z; popK`。
- `Pose`（度）：`lean, neck, sh1, el1`（近侧肩肘）`, sh2, el2`（远侧）`, hip1, kn1, hip2, kn2`。`POSES`：`stand、walkA、walkB、cheer、point、duck`。
- `Face`：`smile | surprise | scared | determined | asleep`，表情只换脸片，不做变形。姿态切换按 `step12(t)`。
- 自己做角色：`Joint`（`at; a; flip`）一层层套，每个部件一片 `Piece`；`faceCuts(face)`。

## 10. 转场（Transitions.tsx）

把"走的那一页"包起来，"来的那一页"画在它下面：
- `FoldOver`：`t; t0; fold = 0.38; slide = 0.5; backGround`。右半张沿中线折过来再整张滑走。
- `PagePeel`：`t; t0; dur = 1.2; back`。从右上角 45° 揭开。
- `SheetFly`：`t; t0; dur = 0.5; dir`。整张飞走。

## 11. 时间（motion.ts）

`usePaperTime()` → `{ frame, fps, t, ts, dur }`；`step12(t)`；`pop(t, t0, k)`（未到 0，第一步 k，之后 1）；`seg(t,a,b)`；`EASE.inOut / out / in / outBack`；`track(keys)`；`shake(t, hits, amp = 6)`；`BEAT = 0.5`。
