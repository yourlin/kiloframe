---
name: remotion-rubber-hose
description: Remotion 版「1930s 橡皮管卡通」组件库：Canvas 2D 卡通矢量引擎（恒定墨线、line boil）、物件角色绑定（杯形、方盒）、白手套派饼眼大圆鞋、会呼吸的群演、缓存的灰阶水彩布景、4:3 片门胶片后期、胖字片名卡卷帘、iris、播音员字卡字幕。写镜头前读完。
---

# 橡皮管卡通组件库（rubber-hose）

统一从 `../../kit/rubber-hose` 导入。**一镜的代码写短（120 行以内）**：组件库已经包好了布景、角色、群演、片名卡、字幕和胶片后期，镜头里只写机位、站位和动作。整个画面画在**一块画布**上：`RubberHoseShot` 每帧调用你的 `draw(s)`，你在里面先 `s.camera(...)` 画布景、再画角色和群演，最后（可选）`s.screen()` 画片名卡 / iris；外壳自动画字卡字幕并做胶片后期（片门、抖动、闪烁、划痕、灰尘、颗粒、暗角）。画面只由当前帧决定，不要在 draw 外面存状态。

## 1. 一个镜头的标准写法

```tsx
import React from "react";
import { RubberHoseShot, Stage, SetDef, kitchenSet, kitchenCast, cupChar, boxChar, runPose, speedLines, tw, seg, eio, P } from "../../kit/rubber-hose";
import { captionsOf } from "../../slate/captions";

const SETS = { kitchen: kitchenSet };          // 布景定义成模块常量（按对象缓存，只画一次）

const draw = (s: Stage) => {
  const { t, tq, T } = s;                       // t 连续秒（机位用），tq 拍两格秒（角色用），T 画笔
  s.camera("kitchen", { x: tw(t, 0.2, 4, 760, 1960), y: 540, z: 1.45 });   // 机位逐帧平滑
  kitchenCast(T, tq, s.b, s.beats);             // 群演：同一个呼吸相位 s.b
  const r = runPose(tq * 7, 40);                // 角色：用 tq
  cupChar(T, { x: 900, y: 712 + r.bob * 0.4, t: tq, turn: 40, lean: -0.24, legL: r.legL, legR: r.legR,
    eyes: { lx: 1 }, mouth: { type: "grin" }, steam: "blown", armL: { x: -170, y: -90, hand: "fist" }, armR: { x: -60, y: -40, hand: "fist" } });
};

const Shot: React.FC = () => <RubberHoseShot sets={SETS} draw={draw} seed={1} captions={captionsOf("01")} />;
export default Shot;
```

- **画的顺序 = 遮挡顺序**：布景 → 远处群演 → 主角 → 前景物 → `s.screen()` 后的屏幕层（片名卡、iris、跳跳球）。字卡字幕由外壳最后画。
- **时间**：机位、iris、卷帘用 `s.t`（逐帧）；角色、群演、呼吸、蒸汽用 `s.tq`（12 张/秒，拍两格）。混用会抖（拍两格的机位读起来像卡顿）。
- **一镜的代码要短，120 行以内**：布景用第 4 节的积木拼（或直接用 `kitchenSet`），角色用 `cupChar` / `boxChar` 和现成群演改参数，不要从点列重新画复杂角色；新道具最多写一两个小函数（照 `cast.ts` 的写法：`push → translate → scale → breathe → shape… → pop`）；会表演的新角色要配齐 `hose` 胳膊 + `glove` 白手套 + `shoe`。
- `seed` 每镜写不同的数（镜头号），否则每镜的灰尘、划痕一模一样。

## 2. 坐标和尺寸

- **世界坐标**：1080p 下 `z = 1` 时 1 单位 = 1 像素。角色原点在两脚之间的地面，y 向下。`cupChar` 默认高约 280（杯口在 y −250），`boxChar` 默认 66 见方（加腿约 100 高）。
- **机位** `s.camera(set, { x, y, z }, { squash?, pivotY?, fill? })`：世界点 (x, y) 对准片门中心。片门里看到的世界宽 = `s.VW / z`。
- **屏幕坐标**（`s.screen()` 之后）：片门里的虚拟像素，横屏 `VW×VH = 1440×1080`，竖屏 `1080×1440`。`s.toScreen(x, y)` 把世界点换算到屏幕坐标（iris 跟着角色收时用）。
- **线宽**：墨线 6（`T.lw`），屏幕空间恒定，推近拉远都不变；背景线 3.2。`lw` 参数都是 1080p 像素。
- 片门：横屏是居中 4:3（1920×1080 里 1440×1080，左右黑柱，圆角 28）；竖屏是全宽 3:4（1080×1920 里 1080×1440，上下黑边）。画面内容只在片门里。

## 3. 组件清单

| 组件 / 函数 | 作用 |
|---|---|
| `RubberHoseShot` | 镜头外壳。props：`draw(s)`、`sets`、`captions`（`{text, from, to}[]` 秒）、`captionPos`（`"bottom"`/`"top"`/按时间返回）、`seed`、`bpm`（默认 144）、`film`（`FilmOpts`）、`cutJump`（首帧片门跳 3 像素，默认开）、`boil`（线抖幅度，默认 1.2） |
| `Stage`（draw 的参数 s） | `g` 画布、`T` 画笔、`t`、`tq`、`frame`、`fps`、`dur`、`tempo`、`b`（呼吸 −1..1）、`beats`、`VW`、`VH`、`gate`、`camera()`、`screen()`、`toScreen()` |
| `Toon`（`s.T`） | 画笔（`T.text` 写招牌字时给 `fill: P.white, outline: 字号×0.14`）：`push/pop/translate/rotate/scale/transform`；`shape(pts, {fill, lw, line, closed, boil, alpha, shade})` 填色→裁剪内阴影→描边；`line(pts, lw)`；`fillLocal(pts, col)`（在 shade 回调里画硬边阴影）；`dot`；`text`（世界坐标写字） |
| 形状 `ell` `arc` `spline` `rr` `rect` `quad` `noodle` `ribbon` `hull` `roundPoly` | 局部坐标的点列（`Pt = [x, y]`） |
| `cupChar(T, CupOpts)` | 圆柱器皿角色（杯子、罐头、瓶子、花盆……）。`R` 半径、`top` 高、`body` 身体色、`rings` 环纹、`contents`（dark/light/empty/lid）、`handle`、`steam`、`inCup` |
| `boxChar(T, BoxOpts)` | 透视方盒角色（方糖、纸箱、书、收音机……）。`w/h/d`、`elev`（俯视 0.26）、`tones`（三面灰）、`speckle`（面上细点）、`faceK` |
| 两种角色共用参数 `CharBase` | `x y k turn mirror sx sy lean shake t`、`armL/armR: Arm`（`x y hand rot bend front via hk flip`）、`legL/legR: Leg`（`x y dir bend ang`）、`eyes: EyeOpts`、`mouth: {type, open, w}`、`brows`、`blush` |
| `pieEye` `brow` `mouth` `glove` `shoe` `hose` `longHose` `union` | 部件：派饼眼（open/wide/happy/squeeze/shut，`lx ly` 视线、`lid` 眼皮）、眉（up/sad/angry/flat）、嘴（smile/grin/beam/open/o/frown/flat/wavy/pucker/bleh/yawn）、白手套（open/wave/fist/point/grab/thumb）、大圆头鞋、橡皮管 |
| `steam(T, x, y, type, t, k)` | 蒸汽（第二特征承载情绪）：lazy/bitter/up/heart/sad/blown |
| `speedLines` `puff` `star` `drop` `breathe` | 速度线、烟团、撞击星、汗滴、呼吸缩放 |
| `walkPose(p, {L, lift, bob, swing})` / `runPose(p, R)` | 走（一拍一步，p = 拍数）/ 跑（风车腿）的腿位和身体起伏 |
| 群演 `clockProp` `toasterProp` `shakerProp` `plateProp` `hangingProp` `windowProp` `faucetProp` `jarProp` | 会呼吸的家居道具（参数 `T, x, y, k, b, o`）；`kitchenCast(T, tq, b, beats, {dance, amp, look, clockRing, skipJar})` 一次画齐示范厨房的群演，`KITCHEN_POS` 是站位 |
| 布景 `SetDef` `wash` `wallpaper` `tiles` `counter` `cabinets` `checkerFloor` `shelf` `picture` `lamp` `ceiling` `proscenium` | 水彩布景积木；`kitchenSet`（宽 2800，台面线 706，地板 1220）是示范布景 |
| `fatTitle` `waveHop` `subLine` | 胖字片名（白字面 + 14% 墨描边 + 右下墨投影）、逐字波浪跳、宽字距副标题 |
| `titleCard(T, {VW, VH, t, beats, breath, title[], sub, roll, size})` | 片名卡：旋转光芒 + 奶白牌 + 跳字；`roll` 0→1 卷帘上卷，露出下面已经画好的场景 |
| `sunburst` `cardPlate`（`wavy` 波浪边） | 放射光芒、奶白牌（片尾 "完" 牌用 wavy） |
| `iris(T, cx, cy, r, VW, VH)` / `irisFull(VW, VH)` | 圆形遮罩开合（屏幕坐标） |
| `bouncingBall(T, xs, y, beats)` | 唱词跳跳球：每拍跳到下一个词 |
| `captionPlate` `drawCaptions` `mic` | 播音员字卡（外壳自动用，一般不用直接调） |
| `filmBurn` | 片子烧穿（结尾手法） |
| `filmPost` `gateOf` `weave` `flicker` | 胶片后期（外壳自动用） |
| `P` `BG` `FONT` `LW` `TEMPO` | 色板、背景灰、字体、线宽、节拍 |
| `makeTempo` `seg` `tw` `eio` `eo` `ei` `ss` `back` `pulse` `hop` `hash` `vnoise` `mulberry` `lerp` `clamp` `TAU` | 时间和缓动工具 |

## 4. 布景

```ts
const shopSet: SetDef = { x0: 0, y0: -300, x1: 2400, y1: 1500, seed: 7, paint: (T, raw) => {
  wallpaper(T, raw, -10, -300, 2420, 900);          // 中灰墙 + 淡竖条 + 小菱形
  shelf(T, 300, 200); picture(T, 1500, 0);
  counter(T, -10, 700, 2420); cabinets(T, -10, 746, 2420, 470);
  checkerFloor(T, raw, -10, 1216, 2420, 1200);
  wash(T, rr(900, 300, 400, 300, 20), "#7C7972", { seed: 3 });   // 任意形状的水彩平涂
} };
```

- `wash(T, pts, col, {seed, edge, line, lw})`：底色 + 软斑 + 边缘积色 + 细深灰线。背景只用中间灰（`BG`），**不要用角色白和墨黑**。
- `raw(g => …)` 在世界坐标里直接用 Canvas 画条纹、格线（不水彩）。
- 布景范围要盖住机位能看到的全部区域（横移镜头按最远的机位留够）。推镜超过 1.5 倍时设 `ps: 1.5`。
- 布景里的东西不会动；会动的群演每帧用 `*Prop` 画。

## 5. 动作和节奏

- `s.b` = `cos(2π·拍)` 按拍两格取样：拍点 +1（拉长）、反拍 −1（压扁）。群演都用同一个 `s.b`，幅度 5–7%（`breathe` 默认 6%）。高潮可以 `amp: 3`，并让布景 `squash: 0.025`（绕地板线 `pivotY`）。乐停（"定格"）时传 `b = 0`、`squash = 0`，全体冻结。
- 预备—停—动作：大动作前 `sy ≈ 0.8, sx ≈ 1.1` 蹲 0.2–0.4 秒，停住，再弹出；落地冲击用 `pulse(tq, t0, 7)` 做压扁后指数回弹：`sy = 1 − pulse·0.08`。
- 走：`walkPose(tq / tempo.beat)` 一拍一步，身体 `y += bob`；悲伤走 `{L: 34, bob: 4}`。跑：`runPose(tq * 7, 40)`、`lean: −0.24`、`speedLines`。
- 跳：`y += hop(u, 44)`，起跳拉长 `sy 1.18 → 1`。
- 逐字跳：`waveHop(s.beats, 26, 0.12)`。

## 6. 字幕

`captions={captionsOf("01")}`：播音员字卡（近黑牌 92% + 白双线框 + 四角点环花饰 + 话筒图标），Noto Sans CJK SC Medium 38（太长时缩到 32，再长折两行）。字卡宽按本镜最长一句定，两句之间不消失、只换字；最后一句停 max(1.8 秒, 说完 + 0.6 秒) 后整块消失。默认在底部（离片门底 40）；动作在下半时 `captionPos="top"`。字卡画在场景层里，跟着片门一起抖、一起闪。

## 7. 常见错误

- 在 `draw` 外面用 `useState`/全局变量累积状态 → 画面不确定。所有动作都写成时间的函数。
- 布景对象写在组件里（每次渲染新对象）→ 每帧重画布景，慢 10 倍。
- 用 `s.t` 驱动角色 → 角色变成逐帧动画，失去拍两格的味道；用 `s.tq` 驱动机位 → 机位卡顿。
- 手臂画在身体后面被轮廓挡住（`front` 默认 false）：伸向身体内侧的手臂设 `front: true`，踢腿往外踢。
- 镜头最后一帧检查角色和布景物件有没有"长在一起"（比如锅从角色头顶长出来）。
- 跳得太高出画：弧线留在片门里（`VW / z` 宽、`VH / z` 高）。
