# 钢笔淡彩 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md`（手册上一级目录）的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/urban-sketch/`。
3. 示范镜头 `demo/D1～D3/index.tsx`（`D1/park.ts` 是示范用的一整张公园页）只用来学写法，不要照搬它们的场景、人物和文字。

## 每镜怎么拼

一个镜头是三层：**静态页**（`buildPage` 建一次，颜色层 + 两层带时间窗的墨线）→ `draw(ctx, t, info)` 每帧画动态的东西（人物、道具、风、手写字）→ 纸纹乘在最上面（动态物体也带纸纹）。`SketchCaptions` 是屏幕坐标的 DOM 字幕，放 children。

- 坐标一律是**页面像素**（常用 3840×2160 大页面），颜色是 `RGB` 数组，`hex("#rrggbb")` 生成。
- `buildPage` 用 `useMemo` 建一次（同一个 `id` 只建一次）；`windows` 控制两层墨线各自的时间窗。
- 时间窗和颜色源要配合：墨线先画，颜色晚半拍到一拍（`ArrivalSource.t` 晚于这一区墨线）；没有颜色源覆盖的地方永远是线稿。

```tsx
import React, { useMemo } from "react";
import { SketchShot, buildPage, arrivalField, sky, building, tree, lawn, path, camPath, fitCam } from "../../kit/urban-sketch";
import { captionsOf } from "../../slate/captions";

export default function S01() {
  const page = useMemo(() => buildPage({
    id: "s01", W: 3840, H: 2160,
    windows: [[0, 6], [1.5, 5]],
    build: (b) => {
      sky(b, { x0: 0, x1: 3840, y0: 0, y1: 900 });
      building(b, { x: 1200, base: 1400, tiers: [[900, 260], [500, 200]], col: [0.8, 0.72, 0.6] });
      tree(b, { x: 2600, gy: 1400, crown: 260 });
      lawn(b, { y0: 1400 });
    },
  }), []);
  const arrival = useMemo(() => arrivalField(3840, 2160, [{ x: 1200, y: 900, t: 0.6, v: 900 }]), []);
  const camera = (t: number) => camPath([[0, { cx: 1920, cy: 1080, z: 0.4 }], [5, { cx: 1500, cy: 900, z: 0.6 }]])(t);
  return (
    <SketchShot page={page} arrival={arrival} camera={camera}>
      <SketchCaptions captions={captionsOf("01")} />
    </SketchShot>
  );
}
```

## 风格规则 → 组件

### 两层分开看得见

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 细钢笔线，抖、出头、不封口 | `b.pen(pts, PenOpts)` / `penStroke` + `drawPen`（`wob`、`over`、`gap` 断笔） |
| 透明水彩后上、和线错位、溢出线外 | `b.wash(poly, col, WashOpts)` / `wash(ctx, …)`（`j` 毛边、`edge` 积色边、`dx/dy` 错位） |
| 留白做高光、人物 | `b.reserve(poly, a?, j?, seed?)` / `reserve(ctx, …)` |
| 颜色从一点洇开成为一件事 | `arrivalField(W, H, sources)`：`Arrival.colorAt(x,y,t)` 决定动态物体在这点的上色程度 |
| 颜色到来的积色带 | `arrivalField` + GL 合成自动处理（前沿后一道加深的积色带） |

### 场景零件（画进静态页 `b`）

| 规则 | 实现 |
|---|---|
| 天空几块软边淡彩、云是留白 | `sky`、`cloud` |
| 楼：留白 + 固有色 + 背光面 + 按台阶的边线 + 一片片窗 | `building`，颜色源用 `buildingSources(page.buildings, {v?, delay?})` |
| 树：受光/背光两团湿画 + 叶片色点 + 外缘断续扇贝线 | `tree`，`crownOf` 生成树冠形状 |
| 草坪、小路、路灯、远处"胡萝卜人" | `lawn`、`grass`、`path`、`lamp`、`carrotPerson` |
| 页边碎成色点、内侧留白写注记 | `buildPage` 的 `edge: EdgeOpts`（`margin`、`spray`、`blank` 留空椭圆） |

### 动态图元（`draw` 回调里每帧生成、每帧画）

| 规则 | 实现 |
|---|---|
| 任意形状的钢笔淡彩（产品、招牌、图标） | `sketchShape(poly, col, {ink?, wash?, reserve?, seed?})` → `Prim[]`，用 `drawPrims` 画 |
| 墨线按图元顺序一笔笔出现 | `inkProgress(prims, t, t0, t1)` |
| 颜色从一点长出（噪声圆剪裁） | `bloomClip(cx, cy, R, seed)` 配 `drawPrims` 的 `clip` |
| 速写人物 | `figure(look, pose, place, {seed?, boil?})`；`place = {x, y, S, yaw}`；造型见 `LOOKS`，姿势见 `walk`/`run`/`sit`/`cycle`/`wave` 等 |
| 草帽、自行车 | `hat`、`bike` |
| 脚下影子、小主角身后光环 | `groundShadow`、`paperHalo` |

### 画出来的力和字

| 规则 | 实现 |
|---|---|
| 风线、风阵 | `windCurl`、`gust` |
| 跟着物体的叶片色点 | `leafTrail` |
| 水面涟漪、声音弧、热气蒸汽 | `ripples`、`soundArcs`、`heatWaves` |
| 页面手写注记 | `handwrite(ctx, text, x, y, size, p, opts)`（p = 写到百分之几），配 `underline` |

### 镜头

| 规则 | 实现 |
|---|---|
| z=1 时 1 页面像素=1 屏幕像素（横竖屏通用） | `Cam = {cx, cy, z, rot?}` |
| 关键帧推拉摇升 | `camPath([[秒, Cam], …], ease)` |
| 跟拍目标 | `springFollow(target, t0, t1, {stiffness, lead, offset})` |
| 冲击抖动 / 甩镜头 | `shake(cam, t, t0, dur, amp)` / `whipRoll` |
| 把一个框/整页装进画面 | `fitCam(box, width, height, pad?)` / `wholePage(page, width, height)` |

### 字幕

| 规则 | 实现 |
|---|---|
| 底部纸色毛边带 + 钢笔底线常驻，只换字 | `SketchCaptions`（放在 `SketchShot` 的 children） |

## 不要用 / 常见坑

- 不要用 `Math.random`；全部确定性，随机用 `rng(seed)`。
- 墨线和淡彩永远错开 1～3 像素，不要让淡彩完全贴合墨线边界（会失去"两层分开看"的辨识度）。
- 不要画满整个画面：页边必须碎成色点和白洞，留出空白写手写注记。
- 全片只用一支签字笔墨色 `#2B2520`；不要为不同物体换墨色。
- `buildPage` 一定要缓存（`useMemo`），不要每帧重建静态页；重算一次要花时间铺墨线和淡彩。
- 动态图元的墨线进度和颜色到达要配合用 `inkProgress`/`arrival.colorAt`，不要自己硬编时间点，容易和静态页的时间窗脱节。
