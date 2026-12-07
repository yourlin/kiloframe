# scifi-toon 组件库接口

统一从 `../../kit/scifi-toon` 导入。坐标单位：**世界坐标**是 1920×1080 的舞台（y 向下，室内地面 y≈900，户外前景 1000～1040），线宽、字号写的是 1080p 下的像素，引擎按画布分辨率自动换算。时间 `t` 是镜头内秒数。

## 一个镜头的标准写法

```tsx
import React from "react";
import { ToonShot, ToonCanvas, ToonCaptions, cam, lab, portal, genius, sidekick, geniusPose, sidekickPose,
  popOpen, swirlWipe, worldTag, q, seg, Line } from "../../kit/scifi-toon";
import { captionsOf } from "../../slate/captions";

const draw = (t: number) => {
  const tq = q(t);                                 // 12fps 步进的时间：给角色表演用
  cam(980, 560, 1.28);                             // 1. 镜头
  lab(t, { potDrops: 1 });                         // 2. 世界背景
  portal(960, 610, 250, t, { open: popOpen(t - 1.2) });  // 3. 道具 / 传送门
  genius(geniusPose(t, { holdR: "mug", look: [0.1, 0.4] }, LINES, "A"));   // 4. 角色（后画的在前面）
  sidekick(sidekickPose(t, { x: 700, nerv: 0.6 }, LINES, "B"));
  worldTag(t, 0.4, "DIMENSION 4-B", "EVERYONE IS LATE", { bg: "#5f78a8" }); // 5. 屏幕层最后画
  swirlWipe(t, 0);                                 //    上一镜是漩涡转场时，开头接另一半
};
const LINES: Line[] = [{ from: 0.4, to: 2.0, who: "B" }];   // 只用来驱动口型；做片时用 captionsOf 的时间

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

一镜里可以用 `if (t < 3.3) {…} else {…}` 分成几个内部镜头（硬切）。**图层顺序**：`cam` → 世界 → 道具 → 角色 → 屏幕层（`worldTag`、`titleCard`、`swirlWipe`）→ `ToonCaptions`（单独一块画布，永远最上层）。

## React 组件

| 组件 | 参数 | 说明 |
|---|---|---|
| `ToonShot` | children | 黑底全屏外壳 |
| `ToonCanvas` | `draw: (t: number, frame: number) => void`；`amp?: number`（抖动振幅，默认 1.7，0 不抖）；`bg?: string \| null` | 一块画布，每帧重画 |
| `ToonCaptions` | `captions: {text, from, to, who?}[]`（秒）；`colors?: Record<string,string>`（说话人 → 名牌色）；`names?: Record<string,string>`（名牌上显示的名字） | 字幕层 |

## 引擎（toon.ts）

| 函数 | 说明 |
|---|---|
| `cam(cx, cy, z, rot = 0, shake = 0)` | 世界点 (cx, cy) 放到画布中心，景别 z（1 全景、1.28 中景双人、1.95～2.5 特写、3～4 大特写），shake 抖动像素（每秒换 24 次位置） |
| `push() / pop() / translate(x, y) / rotate(a) / scale(sx, sy?)` | 矩阵栈（局部坐标） |
| `shape(pts, { fill, shade, lw = 7, line = INK, stroke, closed, boil = 1, alpha })` | 主绘制：平涂 → `shade()` 里画硬边阴影（已 clip 在形状内）→ 抖动描边。`line: null` 不描边，`boil: 0` 不抖 |
| `fillOnly(pts, fill, opts)` | 只平涂（阴影块、高光块都用它，一般 `{ boil: .3 }`） |
| `stroke(pts, lw, opts)` | 开放折线（眉毛、衣褶、天线） |
| `dot(x, y, r, col = INK)` | 实心圆点（瞳孔、胡茬、火花） |
| `ell(cx, cy, rx, ry, n?)`、`rr(x, y, w, h, r)`、`rect(x, y, w, h)`、`arc(cx, cy, rx, ry, a0, a1, n)`、`quad(a, c, b)`、`spline(ctrl, closed = true)`、`noodle(a, b, bend, w0, w1)` | 生成点列（`number[][]`）。`noodle` 是两端圆头、可弯的面条肢体 |
| `bands(colors, y0, y1)` | 平涂硬边色带天空 |
| `text(str, x, y, { font, fill, align, base, rot, outlineW, outlineCol })` | 世界里的字（招牌、杯子），跟着镜头缩放；字体用 `font(900, 40)` |
| `pixelText(str, x, y, px, fill, { align, weight, cell })` | 像素终端字（标签、黑板、屏幕读数）；`pixelWidth` 量宽度 |
| `screenRect(col, alpha)` | 整屏平涂（闪白、罩色） |
| `screenSpace()`、`sw()`、`sh()`、`portrait()` | 切到屏幕坐标（短边 = 1080，横屏 1920×1080、竖屏 1080×1920） |
| `INK`、`FONT`、`font(weight, px)` | 墨线色、默认字体 |

## 数学和时间（lib.ts）

`q(t)` 12fps 步进；`seg(t, a, b)` 进度 0..1；`ss` smoothstep；`eo/ei/eio` 三次缓动；`back(x, s = 1.7)` 回弹（过冲约 10%）；`spring(t, k, d)`；`lerp`、`clamp`；`hash(x)` 确定性随机 0..1；`vnoise(x)` 一维噪声；`TAU`。

## 角色（chars.ts）

两位常驻主角，都是脚底为原点，`face: 1` 朝右、`-1` 朝左。

**`genius(P: GeniusPose)`**：厌世天才（青绿浴袍、淡紫睡衣、粉色毛拖鞋、护目镜推在额头、一字眉、胡茬、一根卷毛）。s=1 时约 620 px 高。
**`sidekick(P: SidekickPose)`**：紧张搭档（红色自行车头盔、超大圆眼镜、紫色毛背心、白衬衫、卡其短裤、白袜蓝鞋、胸袋插三支笔）。s=1 时约 410 px 高。

通用参数：`x, y`（脚底）、`s` 缩放、`face`、`lean` 前倾弧度、`bob` 上下偏移、`sq` 纵向挤压、`lid` 上眼皮 0..1（天才默认 0.47，冷脸 0.55～0.6）、`look: [x, y]` 瞳孔方向 -1..1、`brow` 眉毛（天才 -0.3 皱眉～0.7 舒展；搭档 1 担心～1.5 崩溃）、`blink`、`mouth: { o, w, sm, skew }`、`armR / armL: { h: [dx, dy], bend, fist?, ra? }`（手相对肩膀的位置）、`legL / legR: [dx, dy]`、`headTilt`、`sweat`（传 t 就一直滴汗，null 不出汗）。

天才另有：`holdR / holdL: "mug" | "remote" | "cup" | "fist" | null`（手里拿马克杯、遥控器、纸杯小生物）、`press` 遥控器按下 0..1、`mugFull`、`mugLabel`（杯子上的字，默认 GENIUS）、`remoteLabel`（遥控器胶带，默认 DO NOT）、`closed` 满足地闭眼、`twitch`（眼皮抽动开始后的秒数）、`cupP`（纸杯小生物的参数）。
搭档另有：`nerv` 紧张度 0..1.5、`t`（抖动用，`sidekickPose` 已填）、`eyeS` 眼睛放大、`pupil` 瞳孔大小（惊恐 2.1～2.6）、`mouthS` 嘴放大。

零件（可以拿来画新角色、新生物）：`eye(cx, cy, rx, ry, EyeOpts)`、`mouth(cx, cy, width, MouthOpts)`、`hand(x, y, angle, r, color, { fist })`、`sweat(x, y, s)`；道具 `mug(x, y, a, { empty, label })`、`remote(x, y, a, { press, glow, label })`、`cupCreature(x, y, s, CupOpts)`（纸杯咖啡小生物：`rise` 冒出来、`eyes` 睁眼、`o` 说话、`happy`、`arms`、`blink`、`a` 转角、`t`）；色板 `PAL`。

## 表演（acting.ts）

| 函数 | 说明 |
|---|---|
| `geniusPose(t, overrides, lines?, who?)` / `sidekickPose(…)` | 默认姿态 + 呼吸 + 说话时的口型和点头 + 搭档的自发眨眼；第二个参数覆盖任意字段 |
| `talk(t, lines, who?, seed)` | `{o, w, talking}`：台词时段内 12fps 随机开合 |
| `blinkAt(t, [时刻…], d = .12)`、`idleBlink(t, seed)` | 眨眼 |
| `walk(t, t0, t1, a, b)`、`legsWalk(tq, on, amp = 22)` | 走路位移、两只脚的偏移 `[legL, legR]` |
| `spit(P, t, t0, tl, from, h)` | 从门里吐出来：抛物线飞到 P 的位置，tl 落地后挤压；t0 前返回 null |
| `sucked(P, t, t0, t1, px, py)` | 被吸进门 |
| `landSq(t, tl)`、`arcPos(t, t0, t1, a, b, h)` | 落地挤压、抛物线 |
| `popOpen(dt)`、`popClose(dt)` | 传送门开（0.32 秒，过冲约 12%）、关（0.3 秒） |
| `shakeAt(t, t0, amp = 14, dur = .45)` | 关键字的镜头抖动，传给 `cam` 的 shake |

## 世界和传送门（worlds.ts）

| 函数 | 说明 |
|---|---|
| `portal(cx, cy, r, t, { open, sx = .74, spin = 1, wash = true })` | 传送门：竖椭圆、黏液外缘、5 条旋臂（每帧平滑旋转）、淡色核心、12 颗火花、滴落、门外光环。站立的门 r 150～250 |
| `lab(t, { clockMin, screen, drip, potDrops, green, board })` | 家：实验室（灰绿墙、日光灯、黑板 `board` 三行像素字、挂钟、架子和烧瓶、泡眼球的罐子、咖啡机屏幕脸、咖啡壶、仙人掌）。咖啡机在左（x 170～500），黑板居中（620～1180），架子在右（1580～2140） |
| `jelly(t, { counter, sign, signAt })`、`jellyCounter(t)`、`blobby(x, y, s, t, {look, blink, o})`、`jellyCup(x, y, s, t, {blink})` | 果冻世界：品红色带天空、摇晃的果冻楼、果冻太阳、悬挂招牌 `sign`（位置 `signAt`，默认 [560, 250]，有世界标签时往右下挪，别压在标签下面）；独眼果冻店员；杯子里的果冻眼球 |
| `mugWorld(t)`、`umbrella(x, y, s, col)`、`table(x, y, s)`、`mugGuy(x, y, s, t, {...})`、`glassGuy(…)`、`straw(a, b)` | 马克杯世界：橙色天空、两层青绿山、瓷砖地；马克杯居民 |
| `teethWorld(t)`、`tooth`、`molar(x, y, s, t, {chomp})` | 牙齿世界（1 秒蒙太奇用） |
| `pigeonWorld(t)`、`pigeon(x, y, s, t, {tie})` | 鸽子当家的城市 |
| `cloneCafe(t, {turn, seats})` | 满屋子都是天才的咖啡馆（反相紫 + 黄） |
| `normalCafe(t, {menu})`、`cafeCounter(t)`、`barista(x, y, s, t, {arm, o})` | 可疑地正常的咖啡馆（米色、棕色）；`barista` 返回递东西那只手的世界坐标 |
| `jellyRect(…)` | 果冻摇摆的圆角矩形点列（画会晃的东西） |
| `X0, X1` | 背景横向范围 -1400..3400 |

## 屏幕层（overlay.ts）

| 函数 | 说明 |
|---|---|
| `swirlWipe(t, tc, hw = .2)` | 全屏漩涡转场，tc 时刻盖满 |
| `worldTag(t, from, id, desc, { bg, fg = "#fff", cps = 40 })` | 左上角世界标签（逐字打出） |
| `titleCard(str, t, t0, t1, { size = 150, orbiter = "bean" \| "star" \| "none", at })` | 片名卡（12fps 步进弹出，t1 前 0.2 秒收掉） |
| `titleArt(str, t, opts)`、`star(x, y, r)` | 片名美术本体（画在当前坐标原点，可以自己放到片尾）、四角星 |
| `drawCaptions(t, caps, { colors, names })` | 字幕（`ToonCaptions` 就是它） |
