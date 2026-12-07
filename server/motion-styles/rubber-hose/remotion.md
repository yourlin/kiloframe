# 1930s 橡皮管卡通 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册（上一级目录）第 4 节（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/rubber-hose/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图。

## 每镜怎么拼

- 整个画面画在**一块画布**上：`<RubberHoseShot sets={SETS} draw={draw} seed={n} captions={captionsOf("NN")} />`，每帧调用 `draw(s: Stage)`。外壳自动画字卡字幕并做胶片后期（片门、抖动、闪烁、划痕、灰尘、颗粒、暗角）。
- 一镜的代码要短（120 行以内）：布景用积木拼或直接用现成 `kitchenSet`，角色用 `cupChar`/`boxChar` 改参数，不从点列重新画复杂角色。
- 画的顺序 = 遮挡顺序：布景 → 远处群演 → 主角 → 前景物 → `s.screen()` 后的屏幕层（片名卡、iris、跳跳球）→ 字卡字幕（外壳最后画）。
- 时间分两套：机位、iris、卷帘用 `s.t`（逐帧连续）；角色、群演、呼吸、蒸汽用 `s.tq`（12 张/秒，拍两格）。混用会显得抖。
- 每镜 `seed` 写不同的数（镜头号），否则每镜灰尘划痕一样。

```tsx
import React from "react";
import { RubberHoseShot, Stage, SetDef, kitchenSet, kitchenCast, cupChar, boxChar, runPose, speedLines, tw, seg, eio, P } from "../../kit/rubber-hose";
import { captionsOf } from "../../slate/captions";

const SETS = { kitchen: kitchenSet };

const draw = (s: Stage) => {
  const { t, tq, T } = s;
  s.camera("kitchen", { x: tw(t, 0.2, 4, 760, 1960), y: 540, z: 1.45 });
  kitchenCast(T, tq, s.b, s.beats);
  const r = runPose(tq * 7, 40);
  cupChar(T, { x: 900, y: 712 + r.bob * 0.4, t: tq, turn: 40, lean: -0.24, legL: r.legL, legR: r.legR,
    eyes: { lx: 1 }, mouth: { type: "grin" }, steam: "blown", armL: { x: -170, y: -90, hand: "fist" }, armR: { x: -60, y: -40, hand: "fist" } });
};

const Shot: React.FC = () => <RubberHoseShot sets={SETS} draw={draw} seed={1} captions={captionsOf("01")} />;
export default Shot;
```

## 风格规则 → 组件

### 角色本体

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 四肢像没有关节的橡皮管 | `hose` / `longHose` / `union`，配合 `Arm: {x, y, hand, rot, bend, front, via, hk, flip}` |
| 戴白手套、长缺角大眼 | `glove`、`pieEye`（open/wide/happy/squeeze/shut，`lx ly` 视线、`lid` 眼皮） |
| 大圆鞋 | `shoe` |
| 圆柱/方盒角色 | `cupChar(T, CupOpts)`（杯子、罐头、瓶子、花盆）、`boxChar(T, BoxOpts)`（方糖、纸箱、书、收音机），共用 `CharBase`（`x y k turn mirror sx sy lean shake t`） |
| 第二特征承载情绪（蒸汽） | `steam(T, x, y, type, t, k)`：lazy/bitter/up/heart/sad/blown |
| 会呼吸的群演家具 | `clockProp`/`toasterProp`/`shakerProp`/`plateProp`/`hangingProp`/`windowProp`/`faucetProp`/`jarProp`，一次画齐用 `kitchenCast(T, tq, b, beats, opts)` |

### 恒定墨线与画布

| 风格规则 | 实现 |
|---|---|
| 恒定墨线、line boil 抖动 | `Toon.shape(pts, {fill, lw, line, closed, boil, alpha, shade})`：填色 → 裁剪内阴影 → 描边；`boil` 默认由 `RubberHoseShot` 的 `boil`（默认 1.2）驱动 |
| 墨线屏幕空间恒定，推近拉远不变 | 线宽 `lw` 都是 1080p 像素常量，不随 `z` 缩放，默认角色墨线 6、背景线 3.2 |
| 4:3 片门胶片后期 | `RubberHoseShot` 的 `film: FilmOpts`，自动做片门、抖动、闪烁、划痕、灰尘、颗粒、暗角 |

### 灰阶水彩布景

| 风格规则 | 实现 |
|---|---|
| 缓存的灰阶水彩布景 | `SetDef`：`wash(T, pts, col, {seed, edge, line, lw})` 底色+软斑+积色+细深灰线；`wallpaper`/`shelf`/`picture`/`counter`/`cabinets`/`checkerFloor`；布景常量定义在模块顶层，按对象缓存只画一次 |
| 背景只用中间灰 | 用 `BG`，不要用角色白和墨黑 |
| 推镜超过 1.5 倍 | `SetDef` 传 `ps: 1.5` |

### 动作与节奏

| 风格规则 | 实现 |
|---|---|
| 群演会呼吸 | `s.b = cos(2π·拍)`，拍点+1、反拍−1，群演共用同一个 `s.b`，幅度 5～7%（`breathe` 默认 6%），乐停时传 `b=0, squash=0` |
| 预备—停—动作 | 大动作前 `sy≈0.8, sx≈1.1` 蹲 0.2～0.4 秒再弹出；落地冲击 `pulse(tq, t0, 7)` 压扁回弹 |
| 走 / 跑 | `walkPose(tq/tempo.beat)` 一拍一步；`runPose(tq*7, 40)` 风车腿配 `lean:-0.24` + `speedLines` |
| 跳 | `y += hop(u, 44)`，起跳拉长 `sy 1.18→1` |
| 逐字跳的字 | `waveHop(s.beats, 26, 0.12)` |

### 片名卡、字幕、转场

| 风格规则 | 实现 |
|---|---|
| 胖字片名、卷帘揭开 | `fatTitle`、`titleCard(T, {VW, VH, t, beats, breath, title, sub, roll, size})` |
| 播音员字卡字幕 | 外壳 `captions` 自动画（`captionPlate`/`drawCaptions`/`mic`），一般不单独调用 |
| 圆形遮罩开合 | `iris(T, cx, cy, r, VW, VH)` / `irisFull` |
| 唱词跳跳球 | `bouncingBall(T, xs, y, beats)` |
| 片子烧穿结尾 | `filmBurn` |

## 不要用 / 常见坑

- 不要在 `draw` 外用 `useState`/全局变量累积状态——所有动作都要写成时间的纯函数。
- 布景对象不要写在组件内部（每次渲染新对象会导致每帧重画布景，慢 10 倍）；定义在模块顶层。
- 不要用 `s.t` 驱动角色（会失去拍两格的手绘感），也不要用 `s.tq` 驱动机位（会卡顿）。
- 手臂伸向身体内侧时记得设 `front: true`，否则会被轮廓挡住。
- 收镜前检查角色和布景物件有没有"长在一起"（比如锅从角色头顶长出来）。
- 跳跃弧线要留在片门范围内（`VW/z` 宽、`VH/z` 高），跳太高会出画。
