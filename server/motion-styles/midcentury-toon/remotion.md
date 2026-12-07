# 50s 扁平卡通 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册（上一级目录）第 4 节（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/midcentury-toon/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图。

## 每镜怎么拼

- 整个画面画在**一张画布**上：镜头组件返回 `<ToonCanvas draw={draw} />`，`draw(ctx, f)` 每帧从头画一遍（只看 `f.t`，不存跨帧状态）。字幕叠在另一张画布：`<ToonCaptions captions={captionsOf("NN")} />`。
- 图层顺序：底色（`bg`）→ `cam` 里的世界（地面、墙、道具、人物）→ `ctx.restore()` → 画面层（放大框 `callout`、标签 `tag`、步骤标题 `stepHeader`、徽章）→ 字幕（另一张画布）。纸纹和暗角由 `ToonCanvas` 最后自动加（`finish={0}` 可关掉）。
- 设计坐标短边 1080（横屏 1920×1080、竖屏 1080×1920）。

```tsx
import React from "react";
import { AbsoluteFill } from "remotion";
import { ToonCanvas, ToonCaptions, Ctx, ToonFrame, PAL, THEME, beatGrid, bg, floor, cam, stepHeader, drawPresenter, callout, tag } from "../../kit/midcentury-toon";
import { captionsOf } from "../../slate/captions";

const { BEAT } = beatGrid(132);
const b = (n: number) => n * BEAT;
const draw = (ctx: Ctx, f: ToonFrame) => {
  const { W, H, t } = f;
  bg(ctx, PAL.blue);
  ctx.save(); cam(ctx, W, H, { cx: W / 2, cy: H / 2, z: 1 + 0.08 * t / f.dur });
  floor(ctx, PAL.blue, H * 0.76);
  drawPresenter(ctx, { x: W * 0.35, y: H * 0.76, s: 1.1, face: "focus" });
  ctx.restore();
  callout(ctx, t, b(2), W * 0.73, H * 0.31, 250, (g) => { /* 特写 */ }, PAL.blueL, null, THEME);
  tag(ctx, t, b(4), "两侧各留 50 厘米", W * 0.73, H * 0.52, { align: "center" });
  stepHeader(ctx, t, 0, "放好底座", 1, { total: 3 });
};
const Shot: React.FC = () => (
  <AbsoluteFill>
    <ToonCanvas draw={draw} />
    <ToonCaptions captions={captionsOf("01")} />
  </AbsoluteFill>
);
export default Shot;
```

## 风格规则 → 组件

### 笔触与版面

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 颜色错开断续墨线，像手工套印 | `shape(ctx, pts, {fill, line, off, grain, breaks, shade, seed})`；全局套色错位开关 `REG`（`REG.on=false` 画清楚示意图，画完改回） |
| 没有墨线的色面（背景、墙、地） | `plane(ctx, pts, fill, {grain, off})` |
| 有压感起伏的墨带 | `ink(ctx, pts, w, {closed, breaks, wob, taper, color, upto})` |
| 双版字 / 点题字 | `text`（`plate` 错版）、`scriptText`（斜切 + 奶白色版错开，`o.u` 写出进度） |
| 中英文自动断行缩字号 | `fit(ctx, str, fam, px, maxW, maxLines, minPx)` |
| 弯箭头、粗虚线 | `arrow(ctx, from, to, {u, bob, bend, head, fill, dashedShaft})`、`dashed(ctx, pts, w, dash, gap, phase, color, upto)` |
| 原子/星芒点缀 | `star`、`sparkle`、`rays`、`atom`、`boomerang`、`kidney` |
| 色提亮 / 压暗 | `tint(c,k)`（墙 0.45）、`shade(c,k)`（地 0.16）、`mix(a,b,k)` |

### 讲解员与产品

| 风格规则 | 实现 |
|---|---|
| 身体不动、只有手在操作 | `drawPresenter(ctx, pose)`：`armF/armB`、`handF/handB` 单独驱动；`reachArm(pose, 'F'|'B', target)` 按 IK 算角度，不要猜 |
| 跪姿推地上的东西 | `kneelPose(x, fy, s, handF, handB, face, extra)` |
| 四指手套特写 | `drawHand(ctx, x, y, angle, kind, side, scale, skin)` |
| 新产品照 `drawRobot` 的画法 | 平涂 + 一块暗面 + 断续墨线 + 少量铬色，用 `shape`/`ink` 组合 |
| 房间只用一块色面 + 一条地板 | `bg(ctx, col)` + `floor(ctx, col, y)`，墙用 `wall(ctx, col, x, floorY)` |

### 说明书语法与转场

| 风格规则 | 实现 |
|---|---|
| 圆形放大框、编号圆章、弯箭头和放大框 | `callout`（0.32 秒弹出）、`medallionStamp`（盖章带转）、`posterMedallion` |
| 细节标签、步骤标题 | `tag`、`stepHeader`（`num` 传字符串时变成星章） |
| 一场一种底色、场景轮换 | `GROUNDS`（灰蓝/芥末/橄榄/浅粉/梅紫） |
| 台架镜头推拉 | `cam(ctx, W, H, {cx, cy, z, r})`、`w2s` 世界点转画面点（给引线/徽章定位） |
| 转场 | `irisThrough`（穿过徽章或按钮）、`wipeBlock`（色块翻页）、`irisOut`；两场画在一镜时上一场用 `Math.min(t, 切点-0.001)`、下一场用 `Math.max(t-切点, 0.001)` |
| 行动号召 / 三步装好 | `pill(ctx, str, x, y, px, theme, align)` |

### 平面图路线（如需要）

| 风格规则 | 实现 |
|---|---|
| 房间平面图 + 移动路线 | `Plan`（定义在模块顶层）→ `buildRoute(plan)` → `routeProgress` → `drawPlan(ctx, plan, prog, drawMover?, theme?)` |

## 不要用 / 常见坑

- 不要用渐变填色——本画风是错版平涂 + 断续墨线，渐变会破坏"手工套印"的质感。
- 产品动作不要猜角度，用 `reachArm` 算 IK；人物身体基本不动，只动手臂和手。
- `REG.on=false` 调试完示意图后务必改回 `true`，否则画面失去套色错位的手感。
- 转场里两场重叠时注意时间钳制（`Math.min`/`Math.max`），避免下一场提前出现。
