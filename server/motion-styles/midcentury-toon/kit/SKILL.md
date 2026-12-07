---
name: midcentury-toon-kit
description: 「50s 扁平卡通」组件库接口：Canvas 2D 笔触引擎（错版套色、断续墨线、颗粒、纸纹）、讲解员和手、产品、图标、说明书语法（放大框、徽章、标签、步骤标题、字幕卡）、转场、平面图路线。
---

# midcentury-toon 组件库

做片时在 `src/kit/midcentury-toon/`，镜头里 `import { … } from "../../kit/midcentury-toon"`。

整个画面画在**一张画布**上：镜头组件返回 `<ToonCanvas draw={draw} />`，`draw(ctx, f)` 每帧从头画一遍（只看 `f.t`，不存跨帧状态）。字幕叠在上面另一张画布：`<ToonCaptions captions={captionsOf("01")} />`。

## 1. 镜头骨架

```tsx
import React from "react";
import { AbsoluteFill } from "remotion";
import { ToonCanvas, ToonCaptions, Ctx, ToonFrame, PAL, THEME, beatGrid, bg, floor, cam, stepHeader, drawPresenter, callout, tag } from "../../kit/midcentury-toon";
import { captionsOf } from "../../slate/captions";

const { BEAT } = beatGrid(132);
const b = (n: number) => n * BEAT;               // 第 n 拍（秒）
const draw = (ctx: Ctx, f: ToonFrame) => {
  const { W, H, t } = f;                         // 设计坐标：短边 1080；t 是镜头内秒数
  bg(ctx, PAL.blue);                             // 一场一种底色
  ctx.save(); cam(ctx, W, H, { cx: W / 2, cy: H / 2, z: 1 + 0.08 * t / f.dur });
  floor(ctx, PAL.blue, H * 0.76);                // 地面带 + 断续地平线
  drawPresenter(ctx, { x: W * 0.35, y: H * 0.76, s: 1.1, face: "focus" });
  ctx.restore();
  callout(ctx, t, b(2), W * 0.73, H * 0.31, 250, (g) => { /* 特写，按原尺寸画 */ }, PAL.blueL, null, THEME);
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

图层顺序：底色 → `cam` 里的世界（地面、墙、道具、人物）→ `ctx.restore()` → 画面层（放大框、标签、步骤标题、徽章）→ 字幕（另一张画布）。纸纹和暗角由 `ToonCanvas` 最后自动加（`finish={0}` 关掉）。

## 2. 外壳

| 名字 | 类型 | 说明 |
|---|---|---|
| `ToonCanvas` | `{ draw: (ctx: Ctx, f: ToonFrame) => void; finish?: number }` | 画布外壳。`ctx` 已缩放到设计坐标（短边 1080）。`finish` 纸纹 + 暗角强度，默认 1 |
| `ToonFrame` | `{ t; frame; fps; W; H; portrait; dur }` | `t` 镜头内秒、`W/H` 设计坐标宽高（横屏 1920×1080，竖屏 1080×1920）、`dur` 本镜秒数 |
| `ToonCaptions` | `{ captions: {text, from, to}[]; theme?: Theme }` | 字幕卡，一镜内常驻只换字（宽度按最长一句） |
| `drawCaptions(ctx, W, H, t, captions, theme?)` | | 在自己的画布里画字幕卡（同上） |

## 3. 笔触引擎（toon.ts）

坐标都是设计像素，`Pt = [x, y]`。

| 函数 | 作用 | 关键参数 |
|---|---|---|
| `shape(ctx, pts, o)` | **本画风的任何形状**：错位填色 + 颗粒 + 断续墨线 | `fill`、`line`（px，0 不画线）、`off`（固定错位，`[0,0]` 关掉）、`grain` 0～1、`breaks` 0～1、`shade: [{pts,color,alpha}]` 平涂暗面、`seed`、`alpha` |
| `plane(ctx, pts, fill, {grain, off})` | 没有墨线的色面（背景、墙、地） | |
| `ink(ctx, pts, w, o)` | 有压感起伏的墨带 | `closed`、`breaks`、`wob`（宽度起伏，默认 0.4）、`taper`、`color`、`upto` 0～1（描线出现） |
| `text(ctx, str, x, y, o)` | 双版字：`plate` 色版错开印在下面 | `font`、`fill`、`plate`、`off`、`align`、`rot`、`maxW`（超宽横向压缩）、`track` 字距 |
| `scriptText(ctx, str, x, y, px, o)` | 点题字：Black + 斜切 0.2 + 逆转 0.06 + 奶白色版错开 7 px；`o.u` 0～1 从左往右写出 | |
| `fit(ctx, str, fam, px, maxW, maxLines, minPx)` | 中文按字、英文按词断行，放不下先缩字号 | `fam` 是 `(px) => 字体串`，如 `(p) => FONT.sans(p)`；返回 `{font, px, lines}` |
| `measure(ctx, str, font, track?)` | 量字宽 | |
| `FONT.script/slab/num/sans(px, weight?)` | 字体串（全部是 Noto Sans CJK SC） | slab=700、num/script=900、sans 默认 500 |
| `arrow(ctx, from, to, o)` | 说明书弯箭头 | `u` 画出进度、`bob` 拍子相位（`(t/BEAT)%1`）、`bend`、`head`、`fill`、`dashedShaft` |
| `dashed(ctx, pts, w, dash, gap, phase, color, upto)` | 粗虚线（`phase` 随时间变就会流动） | |
| `star(ctx, cx, cy, r, {n, inner, rot, fill, line})` | 星芒（8～18 角） | |
| `sparkle(ctx, cx, cy, r, {rot, fill})` | 四角原子星 | |
| `rays(ctx, cx, cy, n, r, fill, {rot, alpha, r0})` | 放射光芒 | |
| `atom(ctx, cx, cy, r)`、`boomerang(cx,cy,s,rot)`、`kidney(...)` | 原子、回旋镖、腰果形（后两个返回点，配 `shape`） | |
| `ellipse(cx,cy,rx,ry,n,a0,a1,rot)`、`rect`、`rrect(x,y,w,h,r)`、`spline(pts,closed,n)`、`move`、`xform(pts,ox,oy,a,s)`、`subpath`、`pointAt`、`plen`、`bbox` | 几何 | |
| `REG` | `{dx:6, dy:4, jit:1.6, on:true}` 全局套色错位；`REG.on=false` 画清楚的示意图（画完记得改回） | |
| `clamp lerp seg ss eo eio back pop twos` | `seg(t,a,b)` 进度；`eo` easeOutCubic；`eio` easeInOutCubic；`back(k, s)` 回弹；`pop(t, t0, d=0.28)` 弹出；`twos(t)` 取到 12 fps | |
| `tint(c,k)`、`shade(c,k)`、`mix(a,b,k)` | 提亮（墙 0.45）、压暗（地 0.16） | |
| `PAL` | 全部色值（见说明书色彩一节） | |
| `rng(seed)`、`hash`、`noise` | 确定性随机 | |

## 4. 角色和产品（chars.ts）

| 函数 | 说明 |
|---|---|
| `drawPresenter(ctx, pose)` | 讲解员。`pose: { x, y, s, dir(1/-1), view('q'/'front'/'side'/'back'), face('neutral'/'happy'/'wow'/'focus'/'wink'), armF/armB: {a1, a2}, handF/handB, blink, look, kneel, prop: {kind:'phone'/'dock'/'cable'}, colors }`。脚底在 (x,y)，s=1 时高约 560 px。角度 0 向右、π/2 向下 |
| `colors: Partial<PresenterColors>` | `top/topD`（上衣）、`legs/legsD`、`hair`、`band`（发带）、`skin`、`belt`——换一个讲解员就换这些颜色 |
| `kneelPose(x, fy, s, handF, handB, face, extra)` | 跪姿 + IK，返回一个让双手停在给定画面点的 `Pose`（推地上的东西） |
| `reachArm(pose, 'F'/'B', target, bend?)` | 站姿也能用的 IK：返回让手腕到达画面点 `target` 的 `{a1, a2}`。手里拿东西放到某处（倒水、递东西、指按钮）都用它，不要猜角度：`pose.armF = reachArm(pose, 'F', [x, y])` |
| `armJoints(pose, 'F'/'B')`、`toScreen(pose, p)` | 肩肘腕位置（局部），局部 → 画面 |
| `drawHand(ctx, x, y, angle, kind, side, scale, skin)` | 四指手套：`open`/`flat`/`point`/`grip`；特写里 scale 2.3～2.6 |
| `blinkAt(u, [秒…])` | 眨眼 |
| `drawRobot(ctx, x, y, o)` | 示范用的圆形机器人：`view('side'/'top')`、`s`、`light`、`press`、`brush`（`twos(t)*5`）、`ang`、`colors{product,productD,trim,light}` |
| `robotButton(x, y, s)` | 侧视开始键的画面点 |
| `drawDock(ctx, x, y, s, rot, {face, light})` | 收音机式充电座 |

产品换成别的东西时，照 `drawRobot` 的写法用 `shape`/`ink` 画（平涂 + 一块暗面 + 断续墨线 + 少量铬色）。

## 5. 图标（icons.ts）

`icon(ctx, name, cx, cy, size, {main, light, dark})`：dock、phone、start、cable、wifi、plug、water、beans、cup、filter、box、clock、check、leaf、key、bulb、spark、gear。

## 6. 说明书语法和转场（manual.ts）

| 函数 | 说明 |
|---|---|
| `Theme` / `THEME` | `{paper, ink, accent, product, productD}`，各组件最后一个参数可传 |
| `GROUNDS` | 场景底色轮换：灰蓝、芥末、橄榄、浅粉、梅紫 |
| `beatGrid(132)` | `{BEAT, BAR, b(n)}` |
| `cam(ctx, W, H, {cx, cy, z, r})`、`w2s(x, y, cam, W, H)` | 台架镜头；世界点 → 画面点（给引线、徽章定位） |
| `bg(ctx, col)`、`floor(ctx, col, y)`、`wall(ctx, col, x, floorY)` | 场景：色面、地面带、墙 |
| `callout(ctx, t, t0, cx, cy, r, inner, bgc, leader?, theme?)` | 圆形放大框：t0 起 0.32 秒弹出；`inner(g)` 以圆心为原点画特写；`leader` 引线终点（画面点） |
| `medallionStamp(ctx, t, tStamp, x, y, num, color, r=104)` | 编号徽章盖章（0.24 秒带转） |
| `posterMedallion(ctx, num, cx, cy, R, k, color, drawIcon?)` | 清单/海报徽章（图标 + 左上角号码） |
| `tag(ctx, t, t0, str, x, y, {px, maxW, align})` | 细节标签，返回外框 |
| `stepHeader(ctx, t, t0, title, num, {total, small, x, y, maxW})` | 步骤标题；`num` 写字符串（如"贴士"）时变成星章 |
| `captionCard(ctx, W, H, str, a, t, theme, w?)` | 字幕卡本体 |
| `pill(ctx, str, x, y, px, theme, align)` | 墨色胶囊标签（"三步装好"、行动号召） |
| `sunburst(ctx, cx, cy, r, ground, t)`、`sparkleRing(ctx, cx, cy, r, k, t)` | 亮相光芒、一圈弹出的原子星 |
| `irisThrough(ctx, W, H, k, focus, drawPrev, drawNext, {r0, num})` | 圆形转场：穿过徽章（r0=104，带 num）或按钮（r0=40）。`k = eio(seg(t, 切点-0.5拍, 切点+0.4拍))`；`drawPrev` 可返回徽章画面点 |
| `wipeBlock(ctx, W, H, k, 'right'/'left'/'bottom', drawPrev, drawNext)` | 色块翻页 |
| `irisOut(ctx, W, H, k, cx, cy)` | 收圆 |
| `signalRings(ctx, a, b, k)`、`tapRipple(ctx, p, k)`、`holdRing(ctx, p, rx, ry, k)`、`impactLines(ctx, x, y, k, dir)` | 信号环、点按涟漪、按住进度环、推到位冲击线 |

两场画在一镜里（转场）时：上一场用 `Math.min(t, 切点 - 0.001)`，下一场用 `Math.max(t - 切点, 0.001)`，不要让下一场提前开始。

## 7. 平面图和路线（route.ts）

| 函数 | 说明 |
|---|---|
| `Plan` | `{ y0, y1, dock, zones: [{name, x0, x1, color, checks?}], rug?, items: [{shape, x, y, s, rot?, color, accent?}] }`，shape：sofa、boomerang、chair、plant、table、kidney、bed、round |
| `buildRoute(plan)` | 生成路线（沿墙一圈 → 绕开家具的往返流线，掉头处小卷 → 虚线回家），按对象缓存。**plan 要定义在模块顶层** |
| `routeProgress(route, t, {start, perimEnd, zoneTimes, homeAt, homeEnd})` | 一区一拍的路线进度 0～1 |
| `drawPlan(ctx, plan, prog, drawMover?, theme?)` | 画平面图和到 prog 的路线；`drawMover(x, y, ang)` 画路线头上移动的东西；返回头部 `{x, y, a}` |
| `zoneLabel(ctx, plan, i, k)` | 区名 |
| `laneY(x, y0, obs)` | 势流流线（自己做别的路线时用） |
