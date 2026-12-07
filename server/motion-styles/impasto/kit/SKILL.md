---
name: kit-impasto
description: 油画厚涂组件库（Remotion）的接口清单：笔触格式、参考插画 → 刀笔触、Painter 绘制清单、ImpastoShot 画布和光、道具（人、伞、雨、水花、飘带、倒影、迸溅）、刀铺标题、清晰小字和字幕。
---

# 油画厚涂组件库 `impasto`

镜头里统一 `import { … } from "../../kit/impasto";`。所有东西按帧算，不用 `useFrame`、CSS 动画、`Math.random`；随机一律用 `hash(n)` 或 `rnd()`（`seedRng` 之后固定）。

## 1. 一个镜头的标准写法

```tsx
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { ImpastoShot, Painter, usePlate, buildPlate, LOOK, NEVER, adaptCam, rain, P, lin, ss } from "../../kit/impasto";

const buildRoom = () => buildPlate(1920, 1080, 1, (R) => {
  R.fill(P([[0, 0], [1920, 0], [1920, 1080], [0, 1080]]), lin(0, 0, 0, 1080, [[0, "#3a3446"], [1, "#1e1a24"]]), { dir: -6, maxR: 44, detail: 2.4, group: "wall" });
  // …按明暗规划画形状：先大面、后小物，地面先于站在上面的东西
}, { R: [44, 22, 11, 5.5, 3], T: 13, seed: 3, app: (x) => (x / 1920) * 0.3 });

const Shot: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H, durationInFrames } = useVideoConfig();
  const t = frame / fps, dur = durationInFrames / fps;
  const room = usePlate("room", buildRoom);                  // 画板只建一次（id 全片唯一）
  const cam = adaptCam({ x: 960, y: 540, zoom: 1 + 0.05 * ss(t / dur) }, W, H, 1920, 1080);
  const p = new Painter(W, H);
  p.plate(room, { t, cam, grey: 0 });                         // 画板：薄底色 + 笔触
  // …道具推进 p.dyn，然后 p.flush({ t, cam, grey: 0, run: 0.2 })
  rain(p.dyn, t, { W, H, n: 200 }); p.flush({ t, cam: p.screen, grey: 1, hgt: 0.4 });
  return <ImpastoShot layers={p.layers} post={LOOK.warm}>{/* 清晰小字、字幕 */}</ImpastoShot>;
};
export default Shot;
```

**层的顺序就是画的顺序**：先画板，再地面上的东西，再人物和道具，雨永远最后（屏幕空间）。DOM 子元素（`CrispText`、`ImpastoCaptions`）在画布上面。

## 2. 笔触（engine.ts）

| 接口 | 说明 |
|---|---|
| `new Strokes(cap?)` | 笔触列表。`.push(StrokeSpec)`、`.data(): Float32Array`、`.clear()`、`.n` |
| `StrokeSpec` | `{x, y, ang?, len, wid, c?: RGB, c2?: RGB, type?, taper?, bend?, skew?, alpha?, hgt?, rev?, app?, seed?}`，单位是场景单位、弧度、秒 |
| `KNIFE` `BRUSH` `DAB` `LINE` | 0 调色刀（斜切端、刀脊、抬刀唇边、颜料用尽的断丝）/ 1 鬃毛笔（飘带）/ 2 厚点（扣子、水花、迸溅）/ 3 细线（雨、伞骨、杆） |
| `hex("#rrggbb"): RGB`、`mixc(a,b,t)`、`shade(c,k)` | 颜色 0～1 |

- `seed` 一定要固定（同一笔每帧同一个数），不然颜料会"沸腾"。动态笔触用 `i`、`seed + k` 这类确定值。
- 调色刀：长约 1.7～3.1 × 半径，宽 0.95～1.45 × 半径；`skew` ±0.55；人物、伞这类要读成剪影的东西，flush 时 `run: 0～0.25`（不留断丝）。

## 3. 参考插画 → 刀笔触（plate.ts、painter.ts）

| 接口 | 说明 |
|---|---|
| `new Ref(w, h, scale)` | 参考画布：场景 w×h 单位，每单位 `scale` 像素（大画板 3600×3600 用 0.42） |
| `R.fill(path, fill, props)` / `R.line(path, style, width, props)` / `R.text(str, x, y, font, fill, props)` / `R.tint(path, fill)` | 填形状 / 描线 / 写大字 / 只加颜色不改形状组（灯和窗的光晕） |
| `ShapeProps` | `dir`（度、`"edge"`、`{radial:[x,y]}`、`{fn:(x,y)=>弧度}`）、`maxR` 最大笔触、`detail`（天空 2.4 更平静，焦点 <1 更细）、`group`（同组可丢边）、`type`、`hgt`、`jit`、`aj`、`fallback`、`rev`（秒或函数） |
| `paintRef(R, {R:[半径…], T, seed, rev(x,y), app(x,y,level)}): Strokes` | 由粗到细铺笔，不越过形状组。默认 R=[36,18,9,4.5,2.5]、T=16；场景画板常用 [44,22,11,5.5,3]、T 13 |
| `buildPlate(w, h, scale, draw(R), opts & {extra(st,R)}): Plate` | 画 + 铺 + 底色，一步到位。`extra` 里手放倒影等 |
| `makePlate(ref, strokes, {blur})` | 自己铺好笔触后做成画板（底色 = 参考图模糊 1.5 像素） |
| `usePlate(id, build)` | 画板缓存，**每块画板一定要用它**（铺笔要几秒） |
| `strokePath(st, pts, {wid, c, type, step, over})` | 沿折线手放一串笔 |
| 路径和渐变 `P(pts)`、`E(x,y,rx,ry)`、`RR(...)`、`lin(...)`、`rad(...)` | 给 `R.fill` 用 |
| 透视 `persPt(q,u,v)` / `persQuad(q,u0,v0,u1,v1)`、`quadPt`、`subQuad` | 纵深墙面上排窗、拱 |

`app(x,y,level)` 决定刮刀覆盖时每笔的先后（如 `((W-x)/W)*0.3 + level*0.03` 是从右向左扫、粗笔先下）；`rev(x,y)` 决定颜色重铺从哪里扩散（如到某点的距离 / 1500）。

## 4. 绘制清单（painter.ts）

| 接口 | 说明 |
|---|---|
| `new Painter(W, H)` | `.layers`、`.dyn`（动态笔触暂存）、`.screen`（屏幕相机：单位 = 像素） |
| `p.plate(plate, DrawOpts & {revC?, noUnder?})` | 画板 = 底色层 + 笔触层。给 `appear` 就是刮刀覆盖进场（笔触按 app 依次铺，每笔 0.14 秒，底色在后 45% 才出） |
| `p.flush(DrawOpts)` | 把 `p.dyn` 作为一层画出并清空 |
| `p.strokes(st, DrawOpts)` | 直接画一组笔触 |
| `DrawOpts` | `{M?: Affine, cam?: Cam, t, grey?(默认 1), reveal?, revDur?(0.2), appear?, appDur?(0.15), alpha?, hgt?, wet?(0.3), run?(1), tint?, widMul?}` |
| `Cam` | `{x, y, zoom, rot?}`：场景里的中心、缩放（像素/单位）、转角 |
| `adaptCam(cam, W, H, plateW, plateH)` | 按 1920×1080 设计的相机换到当前画幅（竖屏放大到盖满），中心夹在画板里，不露画布 |
| `NEVER` | 永不重铺色（`reveal: NEVER`） |

**灰和彩**：`grey: 1` 是同一批笔触的亮度（偏冷、留 5% 色）；`grey: 0` 是原色。`reveal: t0` 让每笔在 `t0 + 笔的 rev` 时沿自己的长度被刀重新铺成彩色（`revDur` 秒）。底色层用 `revC: [x, y, 每秒单位]` 从一点扩散。**默认 grey 是 1**：要彩色就明确写 `grey: 0`。

仿射 `Affine = [a,b,c,d,e,f]`：`TR(x,y)`、`SC(s)`、`RO(a)`、`about(px,py,a)`、`mul(A,B)`、`ID`。画板放进场景、局部转动（头、门、盖子）用 `M`。

## 5. 画布和光（Shot.tsx）

| 接口 | 说明 |
|---|---|
| `<ImpastoShot layers post? ss? children?>` | 一个镜头唯一的画布。`ss` 超采样默认 2（不要低于 2，刀口会糊）。children 是 DOM 层 |
| `POST_DEFAULT` | `light [-0.55,-0.6,0.7]`、`norm 3.2`、`amb 0.8`、`dif 0.28`、`spec 0.16`、`shin 30`、`ao 1.2`、`ground [.46,.4,.33]`、`vig 0.22`、`weave 0.12`、`lightCol [1,.97,.9]` |
| `LOOK.grey` / `LOOK.warm` | 灰色雨天（spec 0.3、vig 0.3、contrast 1.04、微冷 lift）/ 暖色（sat 1.06、vig 0.26、spec 0.26） |
| `rakingLight(k)` | 掠射侧光：k=0 光压到掠射角（norm 7.5、expo 1.16、暖光），k→1 回落。`post={{...LOOK.warm, ...rakingLight(seg(t, t0, t0 + 2.2))}}` |

## 6. 道具（props.ts）

全部推进一个 `Strokes`（一般是 `p.dyn`），再 `p.flush(...)`。

| 接口 | 说明 |
|---|---|
| `walker(st, x, y, H, {phase, f, stride, coat, legs, skin, hat, umb, reflect, sway, seed, rev, alpha})` | 侧面行走的人，站在 (x,y)、身高 H；`phase` 随时间增加（`t*5` 左右），`stride:0` 站定；`umb` 撑伞（`{open, cols, r:.34, tilt, hang}`）；自带湿地倒影。返回 `{hand, head, apex}` |
| `umbrellaSide(st, x, y, r, {open, tilt, cols, seed})` | 侧面伞，(x,y) 握手处；伞半径 = 身高 × 0.34 才像伞 |
| `umbrellaTop(st, x, y, r, {rot, cols, open, light, seed})` | 俯视八片伞；`light` 减去相机转角，光才不跟着转 |
| `UMB`、`pat(...names)` | 满彩色对：red yellow cobalt viridian magenta orange turq violet cream lime black grey；`pat("cobalt","cream")` 蓝白相间 |
| `rain(st, t, {W, H, n, ang, alpha, near, speed, seed})` | 屏幕空间雨丝，flush 用 `cam: p.screen, hgt: 0.4`；n 按画面面积换算 |
| `splashes(st, t, {x0,x1,y0,y1, n, fs(y), alpha})` | 地面水花（场景空间） |
| `ribbon(st, path(u), t, t0, dur, {cols, wid, n, life, drip, seed})` | 颜料飘带：dur 秒内一笔笔铺出，停留 life 秒后淡出；`drip:1` 被雨冲刷下坠流痕 |
| `reflectionStack(st, x, yTop, len, w, col, {k, alpha, scale(y), rev})` | 湿地倒影（光源下一串横向刀块），建画板时在 `extra` 里调用 |
| `paintBurst(st, cx, cy, a, {size, n, speed, gravity, life, cols, dir0, dir1, seed})` | 弹开时飞出的颜料厚点，a = 弹开后经过的秒数 |

## 7. 文字（Text.tsx）

| 接口 | 说明 |
|---|---|
| `buildTitlePlate(text, {w, h, size, weight, cols, seed, sweep, sweepDur})` | 刀铺大字画板（3～7 单位的小刀笔）。用 `usePlate` 缓存；画时 `p.plate(pl, {t, cam: p.screen, M, grey: 0, appear: t0, appDur: 1.1, noUnder: true})` |
| `<CrispText x y size color weight align opacity>` | 清晰小字，x/y 是画面比例，size 是画面高的比例（0.025～0.035） |
| `<ImpastoCaptions t captions>` | 字幕：底部常驻的平静暗色块只换字，`captions` 是 `{text, from, to}`（秒）。做片时 `captionsOf("NN")` 直接传入 |

`FONT` 是 Noto Sans CJK SC；`PAL` 是旧示范片的常用色。

## 8. three.js 规范

- 一个镜头只有一个 `<ImpastoShot>`；不要另开 `ThreeCanvas`。
- 每帧的层数不要超过 40 层，一层动态笔触不要超过 2 万笔；画板笔触 2～6 万笔正常。
- 画板参考图越大越慢：2112×1188 @1 约几秒；更大的画板把 `scale` 降到 0.4～0.5。
