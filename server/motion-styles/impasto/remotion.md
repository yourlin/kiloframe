# 油画厚涂 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。本画风用显卡渲染（WebGL 着色器，2 倍超采样），每帧要画几万笔，一镜不要堆太多层。

## 动手前

1. 读做片手册 `core-director/SKILL.md`（手册上一级目录）的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/impasto/`。
3. 示范镜头 `demo/D1～D3/index.tsx`（D1、D2 共用 `demo/D1/square.ts` 的广场画板）只用来学写法，不要照搬它的故事、画板和片名。

## 每镜怎么拼

- 先按明暗规划一张平面参考插画（`Ref` + `R.fill`/`R.line`/`R.text`，缩到 480 px 宽还看得懂），再用 `paintRef` 铺成刀笔触，封装进 `buildPlate`，`usePlate(id, build)` 缓存（铺笔要几秒，每块画板一定要缓存）。
- **层的顺序就是画的顺序**：先画板（`p.plate`），再地面上的东西，再人物和道具（推进 `p.dyn` 再 `p.flush`），雨/屏幕空间特效永远最后。
- 画布用唯一的 `<ImpastoShot layers={p.layers} post={LOOK.warm}>`，一个镜头只能有一个，不要另开 `ThreeCanvas`。DOM 层（`CrispText`、`ImpastoCaptions`）放在它的 children 里。
- 相机 `adaptCam({x, y, zoom}, W, H, plateW, plateH)` 把 1920×1080 设计的相机换到当前画幅。

```tsx
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { ImpastoShot, Painter, usePlate, buildPlate, LOOK, NEVER, adaptCam, rain, P, lin, ss } from "../../kit/impasto";

const buildRoom = () => buildPlate(1920, 1080, 1, (R) => {
  R.fill(P([[0, 0], [1920, 0], [1920, 1080], [0, 1080]]), lin(0, 0, 0, 1080, [[0, "#3a3446"], [1, "#1e1a24"]]), { dir: -6, maxR: 44, detail: 2.4, group: "wall" });
}, { R: [44, 22, 11, 5.5, 3], T: 13, seed: 3, app: (x) => (x / 1920) * 0.3 });

const Shot: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H, durationInFrames } = useVideoConfig();
  const t = frame / fps, dur = durationInFrames / fps;
  const room = usePlate("room", buildRoom);
  const cam = adaptCam({ x: 960, y: 540, zoom: 1 + 0.05 * ss(t / dur) }, W, H, 1920, 1080);
  const p = new Painter(W, H);
  p.plate(room, { t, cam, grey: 0 });
  rain(p.dyn, t, { W, H, n: 200 }); p.flush({ t, cam: p.screen, grey: 1, hgt: 0.4 });
  return <ImpastoShot layers={p.layers} post={LOOK.warm}>{/* 清晰小字、字幕 */}</ImpastoShot>;
};
export default Shot;
```

## 风格规则 → 组件

### 笔触和构图

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 一切都是刀笔触，每帧重画 | `Strokes` / `StrokeSpec`；`seed` 必须固定，否则颜料会"沸腾" |
| 先明暗、后笔触 | `Ref` + `R.fill`/`R.line`/`R.text`/`R.tint` 画参考图，`paintRef` 铺笔 |
| 笔触不越过形状组、轮廓干脆 | `ShapeProps.group`：要"丢边"才把两形状放进同组 |
| 大小按重要性：大面 40～60 单位、焦点处 3～6 单位 | `paintRef` 的 `R: [半径…]`（场景常用 `[44,22,11,5.5,3]`）、`detail` |
| 静止颜料不动，只有故事里动的东西动 | 画板（`p.plate`）每帧重画同一批笔触；动态物体单独走 `p.dyn` + `p.flush` |
| 调色刀 / 鬃毛笔 / 厚点 / 细线四种笔 | `KNIFE` `BRUSH` `DAB` `LINE` |

### 光和材质

| 规则 | 实现 |
|---|---|
| 侧光掠过高度场，刀痕有体积 | `POST_DEFAULT`（`light`、`norm`、`spec`） |
| 暖色 / 灰色雨天两种基调 | `LOOK.warm` / `LOOK.grey` |
| 光压到掠射角再回落 | `rakingLight(k)`，配 `seg(t, t0, t0+2.2)` |
| 主体光泽、湿光、投影 | 肩上 1～3 笔半透明白色调色刀（`alpha .3~.35, hgt 1.3`）当高光；受光边比本色亮 1.5 倍；投影用半透明深色 `DAB`（`alpha .35, hgt .2`）偏移到背光方向 |
| 湿地倒影 | `reflectionStack`，建画板的 `extra` 里调用 |

### 道具

| 规则 | 实现 |
|---|---|
| 侧面行走的人、撑伞 | `walker`（带湿地倒影）；`umbrellaSide` / `umbrellaTop` |
| 屏幕空间的雨 | `rain`（flush 时 `cam: p.screen, hgt: 0.4`） |
| 地面水花 | `splashes` |
| 颜料飘带 | `ribbon`（dur 秒内铺出，停留 life 秒后淡出，`drip:1` 可被雨冲出下坠流痕） |
| 弹开飞出的颜料厚点 | `paintBurst` |

### 颜色和文字

| 规则 | 实现 |
|---|---|
| 灰色版本 + 彩色版本、从灰被重新铺成彩色 | `DrawOpts.grey`（默认 1）+ `reveal: t0`（配 `revDur`）/ `revC` 从一点扩散 |
| 暖光对冷影，最纯彩度留给主体 | 配色时自己规划；参考 `UMB`（满彩色对） |
| 大字用刀铺、可被世界带走 | `buildTitlePlate` + `usePlate` 缓存，`p.plate(pl, { appear, appDur: 1.1, noUnder: true })` |
| 清晰小字、字幕 | `CrispText`、`ImpastoCaptions` |

## 不要用 / 常见坑

- 不要用 `useFrame`、CSS 动画或 `Math.random`；一切按帧算，随机用 `hash(n)` / `rnd()`。
- `seed` 一定写死（同一笔每帧同一个数）；动态笔触用 `i`、`seed + k` 这类确定值，不能每帧变。
- 每帧层数不超过 40 层，一层动态笔触不超过 2 万笔；画板笔触 2～6 万笔正常，画板参考图越大越慢（大画板把 `scale` 降到 0.4～0.5）。
- 一个镜头只用一个 `<ImpastoShot>`，不要叠加或另开 `ThreeCanvas`。
- `usePlate` 一定要用来缓存画板，不要每帧重新铺笔。
- 默认 `grey` 是 1：要彩色必须明确写 `grey: 0`。
