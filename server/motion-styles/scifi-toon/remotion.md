# 科幻情景喜剧卡通 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册（上一级目录）第 4 节（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/scifi-toon/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图。

## 每镜怎么拼

- `<ToonShot><ToonCanvas draw={draw} /><ToonCaptions captions={...} colors={...} names={...} /></ToonShot>`。`draw(t, frame)` 每帧重画，世界坐标是 1920×1080 舞台（y 向下，室内地面 y≈900）。
- 一镜里可以用 `if (t < X) {…} else {…}` 分成几个内部镜头（硬切）。
- 图层顺序：`cam()` → 世界（`lab`/`jelly`/`mugWorld` 等）→ 道具（`portal`）→ 角色（后画的在视觉上更靠前）→ 屏幕层（`worldTag`、`titleCard`、`swirlWipe`）→ `ToonCaptions`（单独画布，永远最上层）。
- 字幕的 `who` 字段只用来驱动口型对应台词，真正做片时台词时间来自 `captionsOf`，示范里的 `LINES` 只是本地占位。

```tsx
import React from "react";
import { ToonShot, ToonCanvas, ToonCaptions, cam, lab, portal, genius, sidekick, geniusPose, sidekickPose,
  popOpen, swirlWipe, worldTag, q, seg, Line } from "../../kit/scifi-toon";
import { captionsOf } from "../../slate/captions";

const draw = (t: number) => {
  const tq = q(t);
  cam(980, 560, 1.28);
  lab(t, { potDrops: 1 });
  portal(960, 610, 250, t, { open: popOpen(t - 1.2) });
  genius(geniusPose(t, { holdR: "mug", look: [0.1, 0.4] }, LINES, "A"));
  sidekick(sidekickPose(t, { x: 700, nerv: 0.6 }, LINES, "B"));
  worldTag(t, 0.4, "DIMENSION 4-B", "EVERYONE IS LATE", { bg: "#5f78a8" });
  swirlWipe(t, 0);
};
const LINES: Line[] = [{ from: 0.4, to: 2.0, who: "B" }];

export default function S01() {
  const caps = captionsOf("01").map((c) => ({ ...c, who: "B" }));
  return (
    <ToonShot>
      <ToonCanvas draw={draw} />
      <ToonCaptions captions={caps} colors={{ A: "#2a9d8f", B: "#ef5b3f" }} names={{ A: "老周", B: "小林" }} />
    </ToonShot>
  );
}
```

## 风格规则 → 组件

### 画风本体（抖动描边、荒诞感）

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 粗黑描边持续抖动，静帧也不呆板 | `shape(pts, {fill, shade, lw=7, line=INK, closed, boil=1, alpha})`；`boil:0` 关闭抖动（一般不关） |
| 平涂加硬边阴影 | `shape` 的 `shade()` 回调（已 clip 在形状内画阴影块）；只平涂用 `fillOnly` |
| 大白眼配小瞳孔 | 角色零件 `eye(cx, cy, rx, ry, EyeOpts)`、`dot` 画瞳孔；天才 `lid` 默认 0.47，冷脸 0.55～0.6 |
| 面条状肢体 | `noodle(a, b, bend, w0, w1)` 两端圆头可弯曲肢体 |
| 世界标签打字机效果 | `worldTag(t, from, id, desc, {bg, fg, cps})` 逐字打出 |

### 角色与表演

| 风格规则 | 实现 |
|---|---|
| 厌世天才 / 紧张搭档两位常驻主角 | `genius(P: GeniusPose)`、`sidekick(P: SidekickPose)`，脚底为原点，`face:1` 朝右 |
| 说话口型、呼吸、点头 | `geniusPose(t, overrides, lines?, who?)`/`sidekickPose(...)` 默认已经叠加呼吸和口型，`overrides` 覆盖姿态字段 |
| 口型驱动 | `talk(t, lines, who?, seed)` 返回 `{o, w, talking}`，台词时段内 12fps 随机开合 |
| 眨眼 | `blinkAt(t, [时刻...], d)`、`idleBlink(t, seed)` |
| 天才手里的道具 | `holdR/holdL: "mug"|"remote"|"cup"|"fist"`，道具零件 `mug`、`remote`、`cupCreature` |
| 紧张感（搭档专属） | `nerv` 紧张度、`eyeS`/`pupil` 放大、`sweat(x, y, s)` |
| 走路 / 抛物线落地 | `walk`/`legsWalk`、`arcPos`、`landSq`（挤压回弹） |
| 传送门吞吐角色 | `spit(P, t, t0, tl, from, h)` 吐出来（抛物线+落地挤压）、`sucked(P, t, t0, t1, px, py)` 被吸入 |

### 传送门与世界

| 风格规则 | 实现 |
|---|---|
| 发光传送门带角色穿越不同世界 | `portal(cx, cy, r, t, {open, sx, spin, wash})`：竖椭圆、黏液外缘、旋臂、核心、火花、滴落、光环；`popOpen(dt)`/`popClose(dt)` 控制开关曲线 |
| 每个世界一套配色 | `lab`（实验室，灰绿+日光灯）、`jelly`/`jellyCounter`（果冻世界，品红）、`mugWorld`（马克杯世界，橙天空）、`teethWorld`、`pigeonWorld`、`cloneCafe`、`normalCafe` 各自内置配色，一镜只用一个 world 函数起手 |
| 镜头抖动强化关键字 | `shakeAt(t, t0, amp, dur)` 传给 `cam` 的 `shake` 参数 |

### 镜头、字、转场

| 风格规则 | 实现 |
|---|---|
| 景别（全景/双人中景/特写/大特写） | `cam(cx, cy, z, rot, shake)`：z 1 全景、1.28 中景双人、1.95～2.5 特写、3～4 大特写 |
| 传送门漩涡转场 | `swirlWipe(t, tc, hw)`，tc 时刻盖满全屏 |
| 片名卡 | `titleCard(str, t, t0, t1, {size, orbiter, at})`，12fps 步进弹出 |
| 像素终端字（标签/黑板/屏幕） | `pixelText(str, x, y, px, fill, {align, weight, cell})` |
| 字幕带说话人名牌 | `ToonCaptions`/`drawCaptions(t, caps, {colors, names})` |

## 不要用 / 常见坑

- 世界函数（`lab`/`jelly`/`mugWorld` 等）内置了自己的配色和背景范围（`X0, X1 = -1400..3400`），不要在它们之上叠加别的背景色面。
- `shape` 的 `boil` 是本画风"抖动描边"的核心手感，不要为了画面稳定而关掉；需要稳定的只有像素字/屏幕层这类 UI 元素。
- 天才/搭档的手臂用 `armR/armL: {h:[dx,dy], bend, fist?, ra?}` 是相对肩膀的位置，不是绝对坐标，调整前先确认当前 `s`（缩放）和 `face`（朝向）。
- 口型和台词时间要对齐：`talk`/`geniusPose`/`sidekickPose` 吃的 `lines` 数组和字幕 `captionsOf` 的时间轴必须一致，否则嘴型和字幕错位。
- `worldTag` 的默认位置在左上角，`jelly` 等世界的招牌 `signAt` 默认 `[560, 250]`，叠加 worldTag 时要往右下挪，避免压字。
