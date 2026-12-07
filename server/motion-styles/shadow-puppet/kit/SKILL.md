---
name: remotion-shadow-puppet
description: 皮影戏组件库（Remotion 版）的组件清单和接口：ShadowScreen 幕布合成、刻皮工具、景片、太阳、关节偶、戏台、幕后、灯和动作函数、说书人题板字幕。写镜头前读完。
---

# 皮影戏组件库（shadow-puppet）

统一从 `../../kit/shadow-puppet` 导入。画面只由 `useCurrentFrame()` 决定：所有函数都只看参数（时间 t 秒），随机数用带种子的 `mulberry` / `hash` / `vnoise`。

## 1. 坐标和单位

- **幕布坐标**：1 单位 = 1080 高画面里的 1 像素（`unitK(W,H) = min(W,H)/1080`）。横屏的布是 0,0～1920,1080，竖屏 0,0～1080,1920（`clothRect`）。
- **镜头** `Cam3 = [cx, cy, zoom]`：看向幕布坐标 (cx, cy)，zoom 1 = 布正好铺满画面；< 1 露出戏台框；推近时用 `clampCam` 防止露黑边。
- **镜头矩阵** `C: Mat`（`[a,b,c,d,e,f]`，和 canvas `setTransform` 同序）：幕布坐标 → 像素。`ShadowScreen` 把它传进回调。`place(C, x, y, s?, rot?)` 得到放在幕布 (x,y) 处的一片皮的矩阵；`scaleOf(C)` = 每单位多少像素。
- **模糊、线宽**：写在像素里的，乘 `ctx.k`（= zoom × unitK）。

## 2. 一个镜头的标准写法

```tsx
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  PuppetShot, ShadowScreen, PlacardCaptions, Lamp, Cam3, drawLand, drawSun, drawFrame, drawAudience,
  place, flicker, lampFlare, onCloth, lerp, E, clampCam,
} from "../../kit/shadow-puppet";
import { captionsOf } from "../../slate/captions";

export default function Shot() {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  // 灯：[x, y, 强度, 热点]（幕布坐标）。第二盏 1.2 秒亮起，带过冲
  const lamps: Lamp[] = [
    [1450, 180, flicker(t, 0), 0.95],
    [700, 160, lampFlare(t, 1.2) * flicker(t, 1), 0.95],
  ];
  const cam = clampCam([960, 560, lerp(0.8, 1.0, E(t, 0, 2.5))] as Cam3, width, height);
  return (
    <PuppetShot>
      <ShadowScreen
        cam={cam}
        lamps={lamps}
        draw={(g, C, ctx) => {                     // 透射率画布（起白）：皮件 multiply
          drawLand(g, C, { t });
          const L = onCloth(ctx.t, 1.2);           // 1.2 秒按上幕布
          drawSun(g, place(C, 700, 170, 0.95 * L.scale), { blur: L.blur * ctx.k, alpha: L.alpha });
        }}
        front={(g, C, ctx) => {                    // 前景层：不透光
          if (cam[2] < 1.02) drawFrame(g, C, 1, ctx.rect);
          drawAudience(g, 1 - E(ctx.t, 1.5, 3), ctx.t);
        }}
      />
      <PlacardCaptions lines={captionsOf("01")} />
    </PuppetShot>
  );
}
```

**图层顺序**：`PuppetShot` → `ShadowScreen`（透射 draw → 前景 front → 后期）→ `PlacardCaptions`（最上层）。示范镜头里不放字幕；做片时每镜都放。

## 3. 幕布合成

### `ShadowScreen`（`Screen.tsx`）

| 参数 | 类型 | 说明 |
|---|---|---|
| `lamps` | `Lamp[]` | `[x, y, I, core?]`，最多 10 盏；I = 0 是灭的 |
| `draw` | `(g, C, ctx) => void` | 画透射率画布。起白；皮件自己带 `multiply`（`drawPiece` 前设 `g.globalCompositeOperation = "multiply"`，组件库的 draw 函数都已经设好） |
| `front` | `(g, C, ctx) => void` | 画前景层（透明起，source-over）：戏台框、观众、立柱、幕后暗场和剪影 |
| `cam` | `Cam3` | 默认看布中心、zoom 1 |
| `rect` | `number[]` | 布的范围，默认 `clothRect` |
| `mirror` | `boolean` | 从幕后看（左右镜像）；`C[0]` 变负 |
| `expo` | `number` | 默认 `exposureFor(lamps)` = 1.75 / √ΣI |
| `bloom` | `number` | 默认 .3；一盏灯 .28 → 十盏 .48，点灯瞬间 .5 |
| `haze` | `number` | 热浪 0～3.2 |
| `vign` `sat` `contrast` `grain` `cloth` | `number` | 暗角 .45、饱和 1.1、S 曲线 .15、颗粒 .025、布纹 1 |
| `fade` / `fadeColor` | `number` / `[r,g,b]` | 淡到某色（默认暖白 `LIGHT.fadeWarm`；黑场传 `[0,0,0]`） |
| `sigB` `sigC` `amb` | `number` | 光瓣 700、热点 120、底光 .3 |

`ctx: ScreenCtx = { t, frame, W, H, k, rect }`。

### 灯和曝光（`motion.ts`）

| 函数 | 说明 |
|---|---|
| `flicker(t, k)` | 闪烁倍率（k 区分各盏） |
| `lampFlare(t, tOn, dur = .3, over = .5)` | 点灯 0 → 1 带过冲；开场第一盏用 `(t, tOn, .45, .35)` |
| `matchGlow(t, tMatch, tOn)` | 点灯前划火柴的微光 |
| `lampSnuff(t, tOff, dur = .35)` | 熄灯倍率 1 → 0（快闪） |
| `exposureFor(lamps)` | 曝光 |

## 4. 刻皮（`carve.ts`）

一片皮 = `piece(box, draw, opt)`：`box = [x0,y0,x1,y1]`（单位坐标，枢轴在原点），`draw(g)` 在单位坐标里画；返回 `Piece`，贴图密度 3 像素 / 单位（`opt.ss`），自动乘驴皮纹理并保留镂空（`opt.tex = false` 关掉）。**刻皮很慢，要在模块级缓存**（`let P = null; const get = () => P ??= piece(...)`），不要在 `draw` 回调里每帧刻。

| 函数 | 说明 |
|---|---|
| `fill(g, col, path, rule?)` | 染一块色 |
| `cut(g, path, rule?)` | 镂空（挖掉） |
| `cutLine(g, w, path)` | 刻一条细缝 |
| `cutTaper(g, pts, w)` | 中间宽两头尖的裂缝（裂纹、雨、毛） |
| `ink(g, w, path, col?)` | 深色刻线（每块都要） |
| `within(g, path, fn)` | 只在 path 内做 fn（纹样限定在一块里） |
| `smooth(g, pts)` / `poly(g, pts)` | 平滑闭合 / 尖角折线路径 |
| 纹样 | `scales`（月牙缝鳞）、`scalesOpen`（厚月牙孔鳞甲）、`lattice`（菱格锦纹）、`coin`（古钱孔）、`cloud`（云头卷）、`beads` / `beadLine`（联珠）、`plum`（梅花孔）、`waves`（水波缝）、`meander`（回纹）、`strata`（山纹地层） |
| `flameTongue(q, h, w, dir)` | 火舌路径（宽根、鼓肚、钩尖） |
| `rivet(g, x, y, r?)` | 铆钉（画在透射率画布上，像素坐标） |
| `drawPiece(g, p)` | 用当前变换画一片：`setT(g, place(C, x, y, s, rot)); drawPiece(g, p)` |

例：一盏刻花灯笼

```ts
let LANTERN: Piece | null = null;
const lantern = () => LANTERN ??= piece([-70, -110, 70, 110], (g) => {
  const body = (q: G) => smooth(q, [[-60, -80], [60, -80], [68, 0], [60, 80], [-60, 80], [-68, 0]]);
  fill(g, DYE.red, body);
  within(g, body, () => { lattice(g, -70, -60, 70, 60, 14, 2.2); });
  ink(g, 2.2, body);
  fill(g, DYE.ink, (q) => q.rect(-40, -100, 80, 20));
  fill(g, DYE.ink, (q) => q.rect(-40, 80, 80, 20));
});
// draw 回调里：
g.save(); g.globalCompositeOperation = "multiply"; setT(g, place(C, 900, 600, 1.2)); drawPiece(g, lantern()); g.restore();
```

## 5. 景片（`scenery.ts`）、太阳（`suns.ts`）

| 函数 | 说明 |
|---|---|
| `drawLand(g, C, st)` | 一整套横屏大地（左右两座山、树、茅屋、河、地面条、火焰）。`st = { burn 0～1, flames 0～1, t, river 0～1, canopy 0～1, canopyLift 0～1, bare 0/1 }` |
| `groundY(x)` | 地面条上沿高度（偶人站的地方） |
| `mountainPiece(peaks, col, seed)` `groundPiece(burn)` `riverPiece()` `canopyPiece()` `trunkPiece(burnt)` `hutPiece()` `flamePiece(v)` | 单片，自己排版时用 |
| `buildScenery()` | 缓存好的那一套片 |
| `drawSun(g, M, { v, rot, blur, alpha, noCrow })` | 刻花太阳（v 0～3 四款），默认带金乌 |
| `drawCrow(g, M, blur, alpha)` | 单独一只金乌（坠落用） |
| `sunDisk(n, seed)` `crowPiece(col)` | 单片 |

## 6. 关节偶（`puppet.ts`）

示范用的武将弓箭手。新角色照这个结构自己写：每片一个 `piece`，父子矩阵 `mul(T(x,y), R(a))`，关节铆钉，手臂两段 IK。

| 函数 | 说明 |
|---|---|
| `drawArcher(g, C, pose)` | 画弓箭手，返回 `{ rods, rivets, M }`；`rods` = 三根杆的锚点（像素） |
| `ArcherPose` | `{ x, y, rot, head, waist, legF, legB, bowT, drawT, bendB, bendF, draw, arrow, bowOn, hB, hF, feat }` |
| `ARCHER_POSES` | `rest` `stride` `liang`（亮相） `draw`（开弓） `spare`（放下） |
| `aimAt(x, y, target, pull)` | 瞄准某点的开弓姿势（箭在瞄准线上） |
| `mixPose(A, B, u)` | 姿势插值 |
| `archerNock(pose)` | 搭箭点（箭从这里飞出） |
| `ARCHER_LEG` | 腰到靴底：站在地上 `y = groundY(x) - ARCHER_LEG + 10` |
| `drawRods(g, pts, ends, blur, alpha)` | 操纵杆：深色、虚、半透明；`ends` 是杆尾（通常往下 700 单位、往左 100 左右） |

### 动作（`motion.ts`）

| 函数 | 说明 |
|---|---|
| `tremor(t, tens = 1, seed = 0)` | 手颤 `{ dx, dy, rot }`，加到姿势上 |
| `makeSwing(drive, dur)` | 预模拟的惯性摆；`drive(t) => { a: 头部世界角, x: 身体横坐标 } \| null`；返回 `t => [翎子, 腿]`。组件里 `useMemo` 一次 |
| `plumeBend(f)` | 翎子每节偏转 → `pose.feat` |
| `pressOn(t, t0, dur)` / `liftOff(t, t0, dur)` / `onCloth(t, tIn, tOut?)` | `{ scale, blur, alpha, dy }` |
| `step12(t)` | 12 fps 换片的序号 |
| `crashZoom(t, t0, frames = 5)` | 锣点急推的进度（带过冲） |
| `camMatrix(cam, W, H, mir)` `clampCam(cam, W, H)` `clothRect(W, H)` `unitK(W, H)` | 镜头 |

缓动：`lerp` `seg(t,a,b)` `ss` `E(t,a,b)`（= ss(seg)）`eio` `eo` `ei` `back(u, s)`。

## 7. 戏台和幕后（`stage.ts`、`backstage.ts`）

| 函数 | 画在 | 说明 |
|---|---|---|
| `drawFrame(g, C, spill, rect)` | front | 黑红漆戏台框；spill = 内沿受光（`clamp(灯数, 0, 3) / 1.5`） |
| `drawAudience(g, a, t)` | front | 前排小观众后脑剪影（模糊、轻晃） |
| `drawPillar(g, x)` | front | 前景大虚立柱（x = 中心像素） |
| `plaque(w, h, lines, seal?)` | draw | 镂空字皮牌（缓存）；`lines: { text, size, y, weight?, ls? }[]` |
| `silhouette(g, drawMask, { dir, k, rim, rimA, blur })` | front | 剪影 + 朝光一侧的暖色轮廓光：在 `drawMask(mask)` 里用白色画形状 |
| `fistHand(mask, M, grip)` / `pinchHand(mask, M, sp)` | silhouette 内 | 握主杆的手 / 捏两根手杆的手（带宽袖），返回握点 |
| `lampBody(mask, x, y, s)` | silhouette 内 | 吊着的油灯 |
| `lampFlame(g, x, y, s, t, a)` | front | 灯焰和光晕（加色） |
| `smoke(g, x, y, s, t, age, bright, seed)` | front | 熄灯后的细烟 |

**走到幕后**的写法：

```tsx
<ShadowScreen
  mirror cam={[960, 600, 0.83]} expo={0.95} vign={0.55} bloom={0.38}
  lamps={[[1450, 230, 1.2 * flicker(t), 1.4]]}
  draw={(g, C, ctx) => { /* 和台前一样画皮件；镜像由 C 负责 */ }}
  front={(g, C, ctx) => {
    // 暗场：布以外全是深色木头
    const x0 = C[0] * ctx.rect[2] + C[4], x1 = C[4], y0 = C[5], y1 = C[3] * ctx.rect[3] + C[5];
    g.fillStyle = "#0d0705"; g.beginPath(); g.rect(0, 0, ctx.W, ctx.H); g.rect(x0, y0, x1 - x0, y1 - y0); g.fill("evenodd");
    const lamp = [C[0] * 1450 + C[4], C[3] * 300 + C[5]];
    silhouette(g, (m) => lampBody(m, lamp[0], lamp[1], 0.85 * ctx.k), { dir: [0, -1], k: 3, rimA: 0.55, rim: "#ffb766" });
    lampFlame(g, lamp[0], lamp[1], 0.85 * ctx.k, ctx.t, 1);
    silhouette(g, (m) => { const a = fistHand(m, [1.3 * ctx.k, 0, 0, 1.3 * ctx.k, ctx.W * 0.75, ctx.H * 0.85]); /* 杆：m.lineWidth = 6; m.moveTo(a.grip…) */ },
      { dir: [-0.5, -0.86], k: 5, rimA: 0.85 });
  }}
/>
```

## 8. 字幕（`Captions.tsx`）

`<PlacardCaptions lines={captionsOf("NN")} seal="说" />`：`lines = { text, from, to }[]`（秒，相对镜头开头）。题板常驻，换句只换字；句末句号、逗号不显示。

## 9. 常量（`theme.ts`）

`DYE`（染色）、`LIGHT`（灯和后期默认值）、`STAGE`（戏台和题板颜色）、`FONT.cjk`。
