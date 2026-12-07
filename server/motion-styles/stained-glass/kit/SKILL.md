---
name: stained-glass-kit
description: 彩色玻璃窗组件库的接口：GlassStage（整面画面）、SceneState（一帧的状态）、makeWindow（窗户布局）、SUN 光照预设、Pass 玻璃绘制、窗内图案、裂开和补铅、Banderole 字幕。
---

# 彩色玻璃窗组件库（stained-glass）

统一从 `../../kit/stained-glass` 导入。画面只由 `useCurrentFrame()` 决定：每帧算一个 `SceneState` 交给 `GlassStage`，它在一张画布上把石墙、窗、地面、光束、辉光一起画出来。

## 1. 一个镜头的标准写法

```tsx
import React from 'react';
import {
  GlassStage, Banderole, SceneState, makeWindow, SUN, mixSun, clouds, key, ss, seg, sp, lerp,
  useGlassTime, wideCam, closeCam, COL, smooth, circle, brush, roundel, sunDisc, hills, LancetState,
} from '../../kit/stained-glass';
import { captionsOf } from '../../slate/captions';

const W = makeWindow(3, true);                 // 3 扇尖顶窗 + 玫瑰窗（放在组件外，只建一次）

// 一扇窗的内容：背景图案 + 人物；tLeft 之后定格
const pane = (t: number, i: number): LancetState => ({
  bg: (P, cx) => { roundel(P, cx, -150, 78, COL.sky, 3000 + i * 300); sunDisc(P, cx, -150, 30, COL.gold2, 3100 + i * 300); },
  figures: (P, base, cx) => {
    const lift = sp(t, 1.0, 1.5) * 40;         // 8 fps 阶梯动作
    P.setTransform(base.translate(cx, 420 - lift));
    P.piece(smooth([[-40, 0], [0, -60], [40, 0], [0, 30]]), COL.ruby, { id: 5000 + i, lead: 6, wash: .35, paint: g => brush(g, [[-20, -5], [0, -30], [20, -5]], 2.4) });
  },
});

export default function S01() {
  const { t } = useGlassTime();
  const mv = ss(seg(t, 3.0, 4.4));             // 3.0～4.4 秒光带从第 1 扇移到第 2 扇
  const sun = mixSun(SUN.dawn, SUN.noon, mv);
  const state: SceneState = {
    ...sun, sunI: sun.sunI * clouds(t), sunU: lerp(W.LX[0], W.LX[1], mv),
    cam: key<number[]>(t, [[0, closeCam(W, 0)], [3.0, closeCam(W, 0, 1.4)], [4.6, closeCam(W, 1)]]) as [number, number, number],
    time: t, lancets: [pane(t, 0), pane(t, 1), pane(t, 2)],
    floorMode: 1, floor: { camD: 2600, eyeH: 320 },
  };
  return (
    <>
      <GlassStage state={state} win={W} />
      <Banderole lines={captionsOf('01')} />
    </>
  );
}
```

**图层顺序固定**：`GlassStage`（唯一的画布）→ 其他 DOM（极少需要）→ `Banderole`（永远最上层）。

## 2. 组件和函数清单

| 名字 | 作用 |
|---|---|
| `GlassStage({state, win?})` | 整面画面。`win` 默认 `makeWindow(4, true)`。一镜只放一个 |
| `Banderole({lines, openAt?})` | 羊皮纸飘带字幕。`lines: {text, from, to}[]`（秒，相对镜头开头），直接传 `captionsOf("NN")`。开头展开 0.33 秒后常驻只换字 |
| `makeWindow(n = 4, rose = true): WindowLayout` | 窗户布局：`n` 扇尖顶窗（1～5）居中排开，间距 340；`W.LX[i]` 是第 i 扇的中心 x；`W.rose` 玫瑰窗（中心 0, -560，半径 175） |
| `SceneState` | 一帧的状态，见第 4 节 |
| `SUN.dawn / noon / afternoon / dusk / violet / night`、`DARK` | 光照预设（`sunCol, sunI, sx, sz, roseI, roseCol, amb, ambCol, skyI, skyCol, bandW?`），展开进 `SceneState` |
| `mixSun(a, b, u)` | 两个光照之间过渡 |
| `clouds(t)` | 云过太阳的 ±5% 起伏，乘到 `sunI` 上 |
| `key(t, [[秒, 值, 缓动?], …])` | 关键帧（数字或数组，默认 easeInOutCubic）；相机用它 |
| `sp(t, a, b)` / `step(t, fps=8)` | 8 fps 阶梯化的 smoothstep 进度 / 阶梯时间：**玻璃人物一律用它** |
| `seg`、`ss`、`eio`、`lerp`、`clamp`、`hash`、`mulberry` | 分段进度、smoothstep、easeInOutCubic、插值、夹取、确定性哈希、带种子随机 |
| `useGlassTime()` | `{t, f, fps, dur}` 镜头内时间 |
| `wideCam(W)`、`closeCam(W, i, zoom=1.32)`、`mediumCam(W, i, zoom=1.3)`、`inscriptionCam(zoom)`、`INSCRIPTION_Y` | 常用机位 `[x, y, 缩放]`；刻字所在的 y |
| `Pass`、`COL`、`LEAD`、`INK`、`smooth`、`circle`、`ellipse`、`poly`、`brush`、`line`、`sampleCurve` | 玻璃绘制（第 3 节） |
| `roundel`、`sunDisc`、`hills`、`tree`、`castle`、`dove`、`crag`、`river`、`miniDragonSun`、`vineCurl`、`lozenges` | 现成的窗内图案（第 5 节） |
| `makeCracks`、`crackPainter`、`crackFlash`、`crackShake`、`releadStep`、`weldSpark` | 裂开和补铅（第 6 节） |
| `FLOOR`(900)、`LW`(300)、`BOT`(640)、`SPR`(-60)、`APEX`(-319.8)、`PITCH`(340) | 窗户几何常量（世界单位，y 向下） |

## 3. 玻璃绘制：Pass

`LancetState` 的回调拿到的 `P: Pass` 同时画两层：`P.g` 透光层（玻璃颜色）、`P.s` 表面层（铅条、铁、石头）。坐标是世界单位：窗底 y=640、起拱 y=-60、尖顶 y≈-320，一扇窗宽 300（中心 `cx`）。

- `P.piece(path: Path2D, color: string, o: PieceOpts)`：一块玻璃。`o.id`（固定片号，决定纹理）、`o.lead`（铅条宽，默认 6，小片 3～4，0 不描）、`o.paint(g)`（灰绘回调，在这块玻璃的裁剪区里画；`g.__col` 是这块玻璃的颜色，用它刮高光）、`o.wash`（点刷晕染 0～1，大块衣袍 0.3～0.45）、`o.shade: [x0,y0,x1,y1,深度]`（明暗渐变）、`o.mat: false`（不要铅条内侧的晕染）、`o.matW`（晕染宽，默认 14）、`o.vary`（厚薄变化，默认 0.09）、`o.flat`、`o.body: false`（光源那种纯色玻璃）。
- `P.lead(path, w)`、`P.leadLine(pts, w, closed)`：单独的铅条；`P.solder(x, y, r)`：焊点；`P.surf(path, fill)`：不透光的表面（铁、石）。
- `P.setTransform(m: DOMMatrix)`、`P.save()`、`P.restore()`、`P.translate/rotate/scale`：两层一起变换。
- `smooth(pts, closed=true)`：Catmull-Rom 平滑路径，点 `[x, y, 1]` 是硬角。`brush(g, pts, w, {w0, w1, color})`：两头渐细的灰绘描线（默认墨色 `INK = rgba(44,26,12,.88)`；眉 3.8、眼 3.0、衣褶 2.3～2.6）。`line(g, pts, w, color)`：等宽线。
- 画的顺序就是前后顺序；前面的玻璃会擦掉后面玻璃的铅条（一张平面铅条网）。

## 4. SceneState（一帧的状态）

| 字段 | 说明 |
|---|---|
| `cam: [x, y, 缩放]` | 墙面相机。缩放 1 = 1 单位 1 像素（按 1080 短边换算）。全景 0.5、近景 1.3～1.42、特写到 2.3 |
| `time` | 镜头秒数（光带闪烁、光束、灰尘）。镜头之间要连续时传全片时间 |
| `lancets: LancetState[]` | 每扇窗：`bg(P, cx)` 背景、`figures(P, base, cx)` 人物（`base.translate(cx + x, y)` 定位）、`after(P, base, cx)` 最上层（裂纹）、`bars` 铁横档 y（默认 `[420, 120, -130]`）、`noMosaic` |
| `sunU`、`bandW`(310)、`bandSoft`(24)、`skew`(0.06) | 光带中心 x、宽、边缘、斜度。`sunU = W.LX[i]` 就照亮第 i 扇 |
| `sunI`、`sunCol`、`sx`、`sz`、`skyI/skyCol`、`roseI/roseCol`、`amb/ambCol`、`haze` | 光（来自 `SUN`）；`sx/sz` 是地面光斑的偏移和伸进屋的长度 |
| `floorMode` | 0 只有墙；1 墙 + 透视地面（`floor: {camD: 2600, eyeH: 320}`）；2 俯拍地面 |
| `topCam: [X, Z, 缩放]`、`pm: [x, z, 宽, 深]`、`pmBlur`、`patchK` | 俯拍相机、投影贴图覆盖的地面范围、模糊、光斑强度。俯拍示范：`topCam [60, 780, 1.3]`、`pm [-900, 150, 1500, 2300]`、`pmBlur 2`、`patchK 3`、`amb .2`、`vign .5`、`bloom .65`、`thr .45` |
| `pts: [x, y, 半径, 强度, [r,g,b]][]` | 点光源（最多 4 个）：故事里的光源、焊花、白闪 |
| `inscription: [文字, 字号, 竖偏移, 透明度][]`、`gild`、`sweep: [x, 宽, 强度, y]` | 石腰线刻字、镀金 0～1、扫光（y 用 `INSCRIPTION_Y`） |
| `tints` | 每扇窗光束的颜色（默认蓝、金白、金红、橙红循环） |
| `expo`(1.1)、`bloom`(.55)、`thr`(.5)、`vign`(.4)、`sat`(1.1)、`contrast`(.12)、`fade`、`tint` | 后期；`fade` 1 = 全黑 |
| `raysK` | 光束强度倍数（0 关掉） |
| `overlay(O, M)` | 叠在最上的 2D 画（不进光影，极少用） |

## 5. 现成的窗内图案（都在 bg 里用，cx 是窗中心）

- `roundel(P, cx, cy, r, 底色, id)`：金边圆章 + 16 颗白珠；常用 `roundel(P, cx, -150, 78, COL.sky, id)`。
- `sunDisc(P, x, y, r, 颜色, id, rays=12)`：带尖芒的太阳。
- `hills(P, cx, y0, [{y, a, ph, c}], id)`：几层起伏的山（`ph` 随时间变就是往后挪）。
- `tree(P, x, y, s, id)`、`castle(P, cx, id)`（城垛 + 门 + 塔）、`dove(P, x, y, flap, id)`、`crag(P, cx)`（右侧山岩）、`river(P, cx, id)`。
- 片号 id 每扇窗各用一段（比如第 i 扇用 3000 + i × 300 起），不要重复。

## 6. 裂开和补铅

```ts
const CR = makeCracks([W.LX[2] - 20, 450], W.LX[2]);           // 撞击点、所在窗中心（在组件外算一次）
lancets[2].after = crackPainter(CR, t, 3.0, [4.4, 4.9, 5.4]);   // 3.0 秒裂开；之后按这些秒补成铅条
pts.push(...[crackFlash(t, 3.0, [W.LX[2] - 20, 450])].filter(Boolean));
const { u, bump } = releadStep(t, 4.4);                         // 一组玻璃片在 4.4 秒到位：u 进度，bump 鼓出量
```
`weldSpark(t, at, [x, y])` 返回焊花点光源；`crackShake(t, tBlow)` 是撞击后 0.1 秒的 3 单位抖动。

## 7. 规范

- 不要在组件里每帧 `makeWindow` 以外的重计算：几何、裂纹在组件外算好。
- 不用 `Math.random`、CSS 动画；随机用 `mulberry(种子)`、`hash(x)`。
- 每帧约 1 秒（显卡渲染）；一镜里复杂人物别超过两个。
