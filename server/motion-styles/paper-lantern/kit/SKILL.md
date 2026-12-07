---
name: paper-lantern-kit
description: 纸雕灯影组件库（Remotion）的组件清单和接口。写镜头前读完。
---

# 纸雕灯影组件库（`src/kit/paper-lantern/`）

统一 `import { … } from "../../kit/paper-lantern"`。单位：**米**（世界和纸面坐标都是 y 向上）、**秒**（t = frame / fps）、角度用**弧度**（只有 `Cam.fov` 是度）。画面只由 `useCurrentFrame()` 决定，组件内部没有状态。

## 1. 一个镜头的标准写法

```tsx
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  LightBox, Sheet, SkyPanel, Moon, PaperTitle, LanternCaptions, lampOn,
  LADDERS, TRANS, DEPTH, karst, jiangnanHouse, ridge, reeds, eio, lerp, clamp, House,
} from "../../kit/paper-lantern";
import { captionsOf } from "../../slate/captions";

const C = LADDERS.night;
const MOON: [number, number] = [0.08, 0.07];
const house: House = { cx: -0.05, by: -0.09, w: 0.06, h: 0.03, windows: [[0.012, 0.01, 0.01, 0.01]], wall: C.story, tile: C.storyDark };

const Shot: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps, dur = durationInFrames / fps;
  const L = lampOn(t, 0, 1.4);                                  // 开灯时间表（可不用：常亮就不传 lit/keyLight）
  const u = eio(clamp(t / dur));
  return (
    <>
      <LightBox cam={{ x: 0, y: 0, z: lerp(0.56, 0.5, u), tz: -0.07 }} light={MOON} lightCol={C.light}
        lit={L.lit} keyLight={L.key} amb={L.amb} focusZ={-0.06} aper={14}>
        <SkyPanel stops={C.sky} stars={200} gain={L.sky} />
        <Moon x={MOON[0]} y={MOON[1]} r={0.035} k={L.moon} />
        <Sheet z={DEPTH.far} trans={TRANS.far} lit={L.layer(0)} draw={(x) => {
          x.fillStyle = C.far;
          karst(x, { x0: -0.28, x1: 0.28, base: -0.03, peaks: [[-0.15, 0.06, 0.03], [0.1, 0.05, 0.025]], carve: 0.0005 });
        }} />
        <Sheet z={DEPTH.story} trans={TRANS.story} lit={L.layer(1)} glow={2.2} glowCol={C.window} glowLit={L.windows}
          draw={(x) => jiangnanHouse(x, house)} glowDraw={(g) => jiangnanHouse(null, house, g)} />
        <Sheet z={DEPTH.front} trans={TRANS.front} lit={L.layer(2)} draw={(x) => {
          x.fillStyle = C.front; ridge(x, { x0: -0.28, x1: 0.28, base: -0.11, amp: 0.006, seed: 3 });
          reeds(x, { x0: 0.08, x1: 0.3, by: -0.115, h: 0.045, sway: 0.04 * Math.sin(t * 0.9) });
        }} />
        <PaperTitle lines={["灯下", "团圆"]} x={0.16} y={0.1} z={-0.1} t={t} at={[3.0, 3.5]} seal={{ text: "中秋", at: 4.4 }} />
      </LightBox>
      <LanternCaptions lines={captionsOf("01")} />
    </>
  );
};
export default Shot;
```

**层的顺序不用管**：每个组件按自己的 `z` 排前后。字幕放在 `LightBox` 外面（它不受景深和调色影响）。

## 2. 舞台

### `<LightBox>`（一镜一个，所有画面组件都放在里面）

| 参数 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `cam` | `{ x, y, z: number; tx?, ty?, tz?: number; fov?: number }` | — | 相机位置和注视点（米），`fov` 度（按画面短边） |
| `light` | `[number, number]` | `[0, .05]` | 背光点（世界 x, y），一般就是月亮 / 灯的位置 |
| `lightR` | `number` | `.15` | 背光衰减半径（米） |
| `lightCol` | `string` | `#ffe2ae` | 背光颜色 |
| `lit` | `number` 0..1 | 1 | 背光总开关 |
| `keyLight` | `number` 0..1 | 1 | 盒口顶灯：纸正面的亮度和投影 |
| `amb` | `number` 0..1 | 1 | 环境光 |
| `focusZ` | `number` | `-.062` | 对焦平面的 z（米） |
| `aper` | `number` | 14 | 虚化强度（12–26） |
| `maxCoc` | `number` | 14 | 虚化上限 |
| `shadow` | `{ dy?, blur?, alpha?: number }` | `.006, .0035, .6` | 层间投影（米、米、浓度） |
| `hand` | `number` | `.0006` | 手持微动（米），0 = 锁死 |
| `grade` | `{ expo?, vig?, sat?, contrast?, fade?: number; lift?: string }` | `1.05, .42, 1.05, .1, 1` | 调色；`fade` < 1 是黑场淡入淡出；`lift` 暗部叠色（室内 `#0c0600`） |
| `bg` | `string` | `#000` | 盒外背景 |

`useLamp()`：在子组件里拿舞台信息（`W, H, t, cam, box, project(X,Y,Z) → {x, y, s}, coc(z), zIndex(z)`），自己扩展组件时用。

### 时间表

- `lampOn(t, t0 = 0, speed = 1)` → `{ moon, sky, lit, layer(i), amb, key, small, windows, lanterns }`（都是 0..1，`lanterns` 带闪烁）。`layer(0)` 是最后层。
- `lampOff(t, t0, d = 2.4)` → 同样的字段，d 秒内熄灭（窗最先、月亮最后）。

## 3. 纸和光

### `<Sheet>`（一张纸雕层）

| 参数 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `z` | `number` | — | 深度（米） |
| `x`, `y` | `number` | 0 | 纸中心的世界坐标 |
| `w`, `h` | `number` | 内腔 − 2 mm | 纸的大小（米） |
| `draw` | `(p: Pen) => void` | — | 画纸面（Canvas2D 写法，米制，原点纸中心，y 向上） |
| `glowDraw` | `(g: Pen) => void` | — | 画发光（白 = 光，黑 = 遮住） |
| `glow` | `number` | 0 | 发光强度：1 亮窗、2.2 烧起来、.55 小花点、1.25 灯笼 |
| `glowCol` | `string` | `#ffb862` | 发光颜色 |
| `glowLit` | `number` 0..1 | 1 | 发光开关 |
| `trans` | `number` | .25 | 背光透光率（见 `TRANS`） |
| `lit` | `number` 0..1 | 1 | 这一层的透光开关 |
| `ax`, `ay` | `number` | 0 | 锚点（相对纸中心，米）：关节、吊点 |
| `rot` | `number` | 0 | 绕锚点转（弧度，逆时针正） |
| `sx`, `sy` | `number` | 1 | 绕锚点缩放（只给印章弹出这类小东西） |
| `opacity` | `number` | 1 | 只用来让纸“出现 / 消失”，不要做半透明的纸 |
| `shadow` | `boolean` | true | 是否投影 |
| `finish` | `{ rim?: number; under?: number; grain?: boolean }` | `.35, .28, true` | 受光边、暗边、纤维纹 |
| `reveal` | `{ from: "top" \| "bottom" \| "left" \| "right"; k: number }` | — | 从锚边长出 |
| `clipCircle` | `{ cx, cy, r: number; inside?: boolean }` | — | 圆形裁切（纸面坐标）：`inside: false` 挖掉圆内 |
| `cloud` | `number` | 60 | 纸浆云絮尺度 |
| `unlit` | `boolean` | false | 不受背光和顶灯影响 |
| `maxBlur` | `number` | — | 景深虚化上限（像素） |

### `Pen`（`draw` 里的画笔，和 Canvas2D 一致）

属性：`fillStyle`（颜色或 `createRadialGradient / createLinearGradient` 的渐变）、`strokeStyle`、`lineWidth`（米）、`lineCap`、`globalAlpha`、`globalCompositeOperation`（`"source-over"` / `"destination-out"`）。
方法：`beginPath, moveTo, lineTo, quadraticCurveTo, bezierCurveTo, arc, ellipse, rect, closePath, circle(cx,cy,r)（新子路径的整圆）, newSub(), fill(rule?), stroke(), fillRect, clip, save, restore, translate, rotate, scale, setLineDash`，以及：
- `cut(fn)`：fn 里画的都是镂空；
- `text(s, x, y, size, { fill, weight, font, rot, anchor })`：写字（字高 size 米，(x, y) 是字中心）；`vtext(s, x, y, size, { gap })`：竖排往下写。

### 光源和背板

- `<SkyPanel stops={string[]} z? stars? starMinY? seed? gain? w? h? />`：天幕（渐变上 → 下 + 星点 + 细颗粒），`gain` 亮度。
- `<Moon x y r z? k? halo? haloGain? core? mid? edge? />`：月亮（月海盘面 + 加色光晕），`k` 亮度 0..1.6。也可以当太阳、灯塔。
- `<Burst x y z w h k col? />`：从底边中点向上散开的加色光（开盒涌光）。`<Rays x y z len k n? col? seed? />`：配套的几道细光柱。

### 文字、转场、房间、字幕

- `<PaperTitle lines={string[]} x y z t at size? vertical? fill? weight? dur? gap? trans? lit? paper? seal?={{ text, at }} />`：纸字，一列一列长出（竖排时 x, y 是第一列——最右一列——的顶端）。
- `<CloudCurtain close={0..1} dist? col? />`：近景祥云幕，0 拉开、1 合上。
- `<Iris k={0..1} center?={[0.5, 0.5]}>…</Iris>`：圆形打开，包在 `LightBox` 外面。
- `<LightArcs arcs={[{ from, ctrl, to }]} center z k col? glowCol? />`：从窗口长向光源的虚线光弧。
- `<RoomBox spill? spillCol? wall? table? wood? />`：真实世界的暗房、木桌、胡桃木框灯盒和溢光（放在 `LightBox` 里，和盒内的纸一起）。
- `<LanternCaptions lines={{ text, from, to }[]} skip?={string[]} />`：字幕，放在 `LightBox` 外面。`formatCaption(s)` 是它用的断行规则。

## 4. 常量和工具（`theme.ts`）

- `LADDERS.night / interior / city / desert / winter`：`{ sky[], back, far, mid, story, storyDark, near, front, water, waterLine, light, window, trail, amb }`。
- `ACCENT`：`seal, goldPaper, goldPaper2, boxRed, blue, lantern, lanternGlow, osmanthus, moonCore, moonMid, moonEdge`。
- `TRANS`：`back .9, far .7, mid .45, story .25, water .3, near .12, front .05`。`DEPTH`：`sky −.135, moon −.125, back −.112, far −.098, mid −.08, story −.062, water −.046, near −.03, front −.014, hang .004`。
- `BOX`、`boxFor(W, H)`；`FONT.title / body`。
- 缓动：`ss`（smoothstep）、`eio`（easeInOutCubic）、`eo`、`ei`、`seg(t, a, b)`、`lerp`、`clamp`、`env(t, a, b, fi, fo)`、`flicker(t, amp = .06)`。随机：`mulberry(seed)`（返回 0..1 的函数）、`rng(seed)`、`vnoise(x)`。

## 5. 母题（`art.ts`、`people.ts`、`props.ts`，都是 `(p: Pen, …) => void`，先设 `fillStyle`）

| 函数 | 说明 |
|---|---|
| `karst(p, { x0, x1, base, peaks: [cx, h, w][], rough?, seed?, carve? })` | 喀斯特圆峰，`carve` = 等高刻缝线宽（.0005） |
| `ridge(p, { x0, x1, base, amp, seed?, freq? })` | 噪声山脊 / 地面 |
| `xiangyun(p, cx, cy, s, dir?, { tail?, heads?, spin? })` | 祥云（s = 主云头半径） |
| `waves(p, { x0, x1, y0, y1, r, fill, line, lw })`、`waterTop(p, { x0, x1, base, amp, len, ph? })` | 鱼鳞水波、水面 |
| `moonTrail(p, { cx, top, n?, w?, seed? })`、`stars(p, { w, h, n, … })` | 月光倒影、星点 |
| `osmanthus(p, { cx, by, h, flowers?, leaves?, nFlowers?, seed? })`、`pine`、`willow(p, { …, phase? })`、`reeds(p, { x0, x1, by, h, n?, sway? })`、`limb`、`leaf` | 树、草 |
| `jiangnanHouse(p \| null, House, g?)` | 民居，`windows: [dx, dy, w, h][]`；只给 g 时画发光窗 |
| `pavilion`、`lantern(p \| null, { cx, cy, r, … }, g?)`、`mooncake(p, { r, cx?, cy?, char? })`、`towers(p \| null, g \| null, { … lit })` | 亭、灯笼、花边圆饼、城市楼群 |
| `elderStand / elderSit / youthStand / youthSit / childStand(p, s)`、`arm(p, s, a, b, o?)`、`spline`、`ELDER_SHOULDER`、`YOUTH_SHOULDER` | 剪影人物（s = 身高米），关节手臂 |
| `roundWindow(p, cx, cy, r, bar, "ice" \| "grid")`、`steamers`、`stove`、`jar`、`bowl`、`teapot`、`pendant(p \| null, cx, cy, s, col, g?)`、`table`、`chair`、`boxFront`、`label` | 室内道具 |
