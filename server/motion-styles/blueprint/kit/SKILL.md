---
name: remotion-blueprint
description: Remotion 版「机械蓝图」3D 画风组件库（原画风 film-blueprint + 3D 套件 kit-3d）。普鲁士蓝晒图纸上，素材库 3D 模型以白色线稿 + 蓝色平涂呈现，按制图顺序画出、按 asset.json 步骤拆开/合上，零件高亮（剖面线）、虚化（隐藏线）、引线标注和尺寸线跟着零件走，配图框、FIG 图号、标题栏、印章和 NOTE 注释框字幕。适合工程、硬件、机械原理讲解。按分镜拼镜头时先读完本文。
---

# 机械蓝图 3D 组件库（remotion-blueprint）

组件都在 `src/kit/blueprint/`，统一从 `../kit/blueprint` 导入。示范片在 `src/demo/`（3 个镜头，覆盖全部主要组件），写新镜头前先看一遍 `src/demo/Shot1~3.tsx`。

本库已经遵守 Remotion 官方规范：画面只由 `useCurrentFrame()` 决定；3D 只在一个 `<ThreeCanvas>` 里；不用 `useFrame`、CSS 动画、`transition`、`Math.random`。拼镜头时只要按本文的写法用组件，就不会违反。

---

## 1. 一个镜头的标准写法

```tsx
import React from "react";
import {
  BlueprintShot, BlueprintStage, SheetFrame, SheetHeader, FigTag, PartCallouts, BlueprintCaptions,
  useBlueprint, useShotTime, focusBox, orbit, camTrack, EASE,
} from "../kit/blueprint";
import { M01 } from "../models/m01";

export const ShotX: React.FC = () => {
  const T = useShotTime();                       // 镜头内时间：T.f 帧、T.t 秒、T.s(秒)→帧、T.p/T.enter/T.on/T.pulse
  const bp = useBlueprint(M01, {                 // 建模 → 姿态 → 相机 → 投影，顺序由它保证
    pose: { draw: T.p(0.1, 1.6, EASE.out) },     // 这一帧的姿态（见第 4 节）
    camera: (rig) => {                           // 这一帧的相机（见第 5 节）
      const a = focusBox(rig.assembledBox, { az: 26, el: 22 });
      return camTrack(T.f, [[0, a], [T.s(5), orbit(a, 18, -4)]]);
    },
  });
  return (
    <BlueprintShot>                              {/* 桌布底色 + 字体 */}
      <BlueprintStage bp={bp} />                 {/* 唯一的画布：纸、地面、灯光、模型 */}
      <SheetFrame />                             {/* 图框 */}
      <SheetHeader title="拆开一台四缸发动机" subtitle="直列四缸 · 分解说明图" />
      <FigTag fig="FIG. 1" name="总图" />
      <PartCallouts bp={bp} items={[{ id: "valve-cover", n: 1, side: "right", y: 300, start: T.s(1.9) }]} />
      <BlueprintCaptions note={1} captions={[
        { text: "这是一台直列四缸汽油发动机。", startMs: 300, endMs: 2300, timestampMs: 1300, confidence: null },
      ]} />
    </BlueprintShot>
  );
};
```

**图层顺序固定**：`BlueprintStage`（画布）→ `SheetFrame` / `SheetHeader` / `FigTag` / `TitleBlock` / `StepNote` → 标注（`PartCallouts` / `PartBalloons` / `Dimension`）→ `BlueprintCaptions`（永远最上层）。

整片在 `src/demo/Main.tsx` 的写法：`<Series>` 里每镜一个 `<Series.Sequence durationInFrames={秒 * fps}>`，配音 `<Voice>` 和字幕放在同一镜的 Sequence 里；背景音乐 `<Bgm>` 放在最外层。`src/Root.tsx` 注册 `Main`（1920×1080，30 fps）。

---

## 2. 组件清单

| 组件 / 函数 | 作用 |
|---|---|
| `useBlueprint(asset, {pose, camera, edgeAngle?})` | 素材库模型加载器 + 每帧姿态 + 相机 + 投影。返回 `bp` |
| `BlueprintStage` | 蓝图舞台：一个 `<ThreeCanvas>`，含晒图纸着色器、地面制图格与中心线、灯光、模型 |
| `BlueprintShot` | 镜头外壳（桌布底色、默认字体） |
| `focusBox` / `camTrack` / `mixCam` / `orbit` / `dolly` | 相机：聚焦、关键帧轨道、插值、环绕、推拉 |
| `explodeTimeline` / `activeStep` / `partsBoxAt` | 按 asset.json 步骤拆开/合上；当前步骤；某拆解状态下的包围盒 |
| `PartCallouts` / `Callout` | 跟随 3D 零件的引线标注（编号气球 + 名称 + 小字），左右两栏自动错开 |
| `PartBalloons` | 专利图式编号气球，跟着零件飞 |
| `Dimension` | 尺寸线（两条界线 + 箭头 + 数字），数字可以每帧变（活标注） |
| `StepNote` | 拆解步骤注释框："步骤 3/8 · 拆正时皮带罩"，框常驻、换步换字（旧字划掉再写新字） |
| `SheetFrame` | 图框：双线框 + 分区编号 |
| `SheetHeader` | 页眉：图纸标题 + 双下划线 + 副标题，从左到右写出 |
| `FigTag` | 右上 FIG 图号框；给 `prev` 就先划掉旧号再写新号（镜头间的转场） |
| `TitleBlock` / `Stamp` | 标题栏（图名、字段、状态）和红色印章（整片只用一次） |
| `BlueprintCaptions` / `captionPages` / `sentenceCaptions` | NOTE 注释框字幕；分句工具 |
| `WriteOn` / `InkPath` / `Nib` / `SvgLayer` | 笔触基础件：文字写出、折线画出、发光笔头、全屏 SVG 层 |
| `Bgm` / `Voice` | 背景音乐（循环、淡入淡出）、一镜的配音（`@remotion/media` 的 `<Audio>`） |
| `useShotTime` / `EASE` / `TIMING` / `progress` / `envelope` / `keyframes` | 统一的帧动画工具和节奏常量 |
| `BP` / `FONT` / `SAFE` / `LAYOUT` / `LW` / `DASH` | 颜色、字体、安全区、版面分区、线宽、制图虚线 |

---

## 3. 素材库模型

### 3.1 注册一个模型（每个模型做一次）

素材库每个模型是 `model.js`（three.js 工厂函数）+ `asset.json`（部件、拆解步骤）。**原样复制，不要改**：

```
src/models/<id>/model.js     ← input/models/<id>/model.js
src/models/<id>/asset.json   ← input/models/<id>/asset.json
src/models/<id>/index.ts     ← 自己写，3 行
```

```ts
// src/models/m02/index.ts
// @ts-ignore 素材库的工厂函数是 JS
import { createXxxModel } from "./model.js";     // 函数名看 asset.json 的 "factory"
import card from "./asset.json";
import { defineAsset } from "../../kit/blueprint";
export const M02 = defineAsset("m02", createXxxModel, card);
```

`defineAsset` 会用 zod 校验 asset.json（缺 `name`/`parts` 会直接报错）。零件 id、中文名、拆解步骤全部来自素材卡：
- 标注文字默认用 `parts[].name`（中文名），`bp.name(id)` 可取；
- 拆解位移来自模型的 `userData.sculptRuntime.explode`，步骤名称来自 `asset.json` 的 `explode.steps[].label`；
- `parts[].note` 里写着转轴位置等信息，做零件转动时看它。

### 3.2 `useBlueprint(asset, opts)`

- 内部用 `useMemo` 调工厂函数，以 `<primitive object>` 放进画布；卸载时释放几何体、材质、贴图。**镜头里不要自己调工厂函数，也不要 `new` 模型。**
- 模型自动换成蓝图画法：按原材质明暗映射三档蓝色平涂 + 白色外轮廓（inverted hull）+ 折边线（30° 以上的棱）+ 一层很淡的宽线（晒图线微微晕开）。线宽按相机距离 `缩放^0.65` 自动变。
- `opts.pose`、`opts.camera` 可以是对象，也可以是 `(rig) => ...` 函数（要用 `rig.steps`、`explodeTimeline(rig, …)`、`rig.explodedBox` 时用函数）。
- `opts.edgeAngle`：折边角度阈值（默认 30，越小线越多；零件很圆滑、线太少时调到 20）。

返回的 `bp`：

| 字段 | 说明 |
|---|---|
| `bp.rig` | 装配体：`steps`（拆解步骤 `{label, parts:[{id, offset}]}`）、`stepParts(i)`、`assembledBox`、`explodedBox`、`size`、`groundY`、`name(id)` |
| `bp.point(ids, anchor?)` | 零件（或几个零件合起来）在画面上的像素位置 `{x, y, visible}`；anchor：`"center"`（默认）`"top"` `"bottom"` `"left"` `"right"` `"front"` `"back"` 或 `[u,v,w]`（包围盒内 0~1） |
| `bp.project([x,y,z])` | 任意模型坐标点 → 像素 |
| `bp.box(ids?)` | 零件当前姿态下的包围盒 |
| `bp.pose` / `bp.camSpec` / `bp.cam` | 这一帧实际用的姿态、相机参数、three 相机 |

---

## 4. 姿态：拆解、高亮、虚化、显隐、转动、画出

`pose`（`BlueprintPose`）每帧从静止位置重新算，不累加，任意跳帧结果一样：

| 字段 | 类型 | 说明 |
|---|---|---|
| `explode` | `number` 或 `number[]` | 数字：0 装好 ~ 步数全拆开（第 i 步在 i~i+1 间完成）；数组：每步进度 0~1，用 `explodeTimeline` 生成 |
| `highlight` | `{[id]: 0~1}` | 高亮：平涂提亮 + 45° 剖面线 + 线条加粗。讲到哪个零件亮哪个 |
| `ghost` | `{[id]: 0~1}` | 虚化：平涂消失、线变成隐藏线虚线，用来"透过外壳看里面"。≥0.5 时切成虚线 |
| `visible` | `{[id]: 0~1}` | 可见度：拆下的或挡视线的零件淡出（不写为 1） |
| `transforms` | `{[id]: {offset?, rotation?}}` | 额外位姿：在拆解位置上再平移（模型单位）/ 设转角（弧度）。键可以是零件 id，也可以是 `sculptRuntime.meshes` 里的网格名 |
| `draw` | `0~1` | 线稿画出（制图顺序：线段从左到右依次长出，先线后平涂）。默认 1 |
| `fill` | `0~1` | 平涂扫出（默认跟在线稿后面）；扫描前沿有一道曝光亮带 |
| `lineScale` | `number` | 线宽倍数（默认按相机距离自动算，一般不写） |

### 4.1 拆开 / 合上：`explodeTimeline(rig, frame, opts)`

```ts
pose: (rig) => ({
  explode: explodeTimeline(rig, T.f, {
    start: T.s(0.5),        // 开始帧
    stepFrames: T.s(0.8),   // 每步位移帧数（讲解片每步 1~2 秒；一口气全拆 0.6~0.9 秒）
    gapFrames: T.s(0.42),   // 相邻两步的间隔（< stepFrames 就重叠错开；默认一步做完再下一步）
    mode: "open",           // "open" 拆开（第 1 步先走）| "close" 合上（最后一步先回，默认回弹缓动 = "咔哒"装回）
    count: 8,               // 只做前几步（默认全部）
  }),
}),
```
- 当前步骤：`activeStep(bp.pose.explode as number[])`（-1 = 还没开始），配合 `StepNote` 和高亮。
- 某一步的零件：`rig.stepParts(i)`；步骤名称：`rig.steps[i].label`。
- 上一镜拆到一半、这一镜接着合上：`mode: "close", from: [...]` 传每步起始进度。

### 4.2 机构运动（齿轮、曲柄、凸轮）

运动学写成模型专用的小函数，放在 `src/models/<id>/`，输出 `transforms`。转角必须是时间的函数（不累加）。示例 `src/models/m01/kinematics.ts` 的 `crankTransforms(th)`：曲轴、飞轮转 `th`，凸轮轴转 `th/2`，活塞按曲柄连杆上下、连杆摆动。按原画风"机构走拍子"：可以让转角按拍子步进（每个八分音符转一齿，0.35 拍缓出）。

---

## 5. 相机（按帧计算）

相机用 `CamSpec` 描述：`{ target:[x,y,z], dist, az(度), el(度), fov?(默认 28), shiftX?, shiftY? }`
- `az` 方位角：0 从 +Z 正面看，正值向 +X 绕；`el` 仰角：正值从上往下看；
- `shiftX/shiftY`（-1~1）：平移取景框，不改透视。`shiftX` 正值让主体往画面左边让（给右栏腾地方），`shiftY` 正值让主体往上让。

| 工具 | 用法 |
|---|---|
| `focusBox(box, {az, el, fill?, fov?, shiftX?, shiftY?})` | 聚焦：按包围盒投影大小反复算距离，让它高占画面 `fill`（默认 0.6 = 主体区高度）、宽不超过 `fill×1.2` |
| `camTrack(frame, [[帧, CamSpec], ...], ease?)` | 关键帧轨道，段间三次缓入缓出；距离按对数插值，推拉速度均匀 |
| `orbit(c, deg, elDeg?)` / `dolly(c, factor)` | 环绕 / 推拉（factor < 1 推近） |
| `mixCam(a, b, t)` | 两个相机之间插值 |

取景用的包围盒：
- 整机：`rig.assembledBox`；**拆开后：`rig.explodedBox`**（拆解镜头必须在零件飞出去之前就拉到这个框，否则会出画、撞进页眉）；
- 聚焦某几个零件：`partsBoxAt(rig, ids, explode)`（在 `camera: (rig) => …` 里调，用目标拆解状态算，镜头才稳）。

镜头语法（原画风）：镜头内连续运动、镜头间在拍点硬切，不叠化；讲故事的镜头要近，整机远景少用；"聚焦部件"= 推近 + 该部件高亮；"看里面"= 外壳 `ghost` + 推近；慢环绕 10°~20°/5 秒，不要转圈。

---

## 6. 标注、尺寸线、步骤注释

### `PartCallouts`（跟随零件的引线标注）

```tsx
<PartCallouts bp={bp} items={[
  { id: "valve-cover", n: 1, sub: "顶部四个点火线圈", side: "right", y: 300, start: T.s(1.9) },
  { id: "piston-1", anchor: "top", n: 8, side: "left", y: 380, start: T.s(2.9), end: T.s(4.6) },
  { id: ["rod-cap-1", "rod-cap-2"], text: "连杆盖", start: T.s(3.2) },
]} />
```
| 字段 | 说明 |
|---|---|
| `id` | 零件 id，或几个 id 合起来标一个 |
| `text` | 默认素材卡中文名 |
| `sub` | 第二行小字（作用、参数），≤ 12 字 |
| `n` | 编号气球里的数字（同一部片子里同一零件编号不变） |
| `anchor` | 零件上的取点（见 3.2） |
| `side` | `"left"` / `"right"`；默认按零件在画面左右半边。**零件会横穿中线时必须写死** |
| `y` | 标签高度（像素，220~860）；默认跟零件同高并自动错开（最小间距 84） |
| `start` / `end` | 开始画的帧 / 开始退场的帧 |

画法：零件点（实心点 + 圆圈）→ 引线带笔头画出（0.33 秒）→ 气球画圈 → 名称写出（0.35 秒）→ 小字。标签栏：左栏文字右对齐到 x=470，右栏从 x=1450 开始。一次最多 3~4 个标注，按讲解顺序每拍出一个。

### `PartBalloons`（编号气球）
`items: [{ id, n, offset:[dx,dy], anchor?, start, end? }]`，气球在零件点偏移 `offset` 像素处，跟着零件飞。分解图零件多、只要编号时用。

### `Dimension`（尺寸线）
```tsx
<Dimension a={bp.project([x0, y0, z0])} b={bp.project([x1, y1, z1])} offset={-40} text="630" start={T.s(3.2)} />
```
`offset` 是尺寸线离被测边的像素距离（垂直于 a→b，正负决定在哪一侧）。数字用毫米、不写单位（图纸惯例）。**活标注**：每帧用零件当前包围盒算数字（示范 Shot2 量气门室盖抬起的间距）。

### `StepNote`
`<StepNote step={k} total={rig.steps.length} label={rig.steps[k]?.label ?? ""} prev={rig.steps[k - 1]?.label} since={这一步开始的帧} />`，放在页眉下方左侧；换步时只换字：旧字先划掉（`TIMING.exit`）再写新字，`prev` 给上一步的名称。

---

## 7. 图纸部件

| 组件 | 参数 | 说明 |
|---|---|---|
| `SheetFrame` | `draw?`(0~1，默认 1)、`cols?`(8)、`rows?`(4) | 每个镜头都放。片子第一镜可以 `draw={T.p(0, 0.8, EASE.out)}` 画出来 |
| `SheetHeader` | `title`、`subtitle?`、`start?` | 只有片子第一次出现时给 `start`（写出）；之后的镜头不给（已在纸上） |
| `FigTag` | `fig`、`name`、`prev?`、`start?` | 每镜一个图号；从第二镜起给 `prev`（上一镜的图号），图号换写就是转场 |
| `TitleBlock` | `title`、`fields?`(2~4 个 `{label,value}`)、`status?`、`stamp?`、`start?` | 放在右栏底部（字幕区上方）；放了标题栏的镜头，右栏标注只用 y < 640 |
| `Stamp` | `text`、`start`、`rotate?` | 红色橡皮章：**整片只用一次**，表示结论（合格 / 通过 / 作废），一般盖在 `TitleBlock` 的状态格（用 `TitleBlock` 的 `stamp` 参数） |

---

## 8. 构图和安全区

画面 1920×1080，四周 5% 安全区（左右 96 px、上下 54 px）。所有文字、标注、主体都在安全区里；图框的双线和分区编号在安全区外侧的装饰带里。

```
y  54 ┌──────────────────────────────────────────────────────────┐
      │ 页眉：标题（左）                      FIG 图号框（右）      │  LAYOUT.header 54~190
y 200 │ 步骤注释（左上）                                          │
      │ 左标注栏      主体区（模型取景）          右标注栏          │  LAYOUT.stage 200~870
      │ x 96~470                                x 1450~1824       │
      │                                         标题栏（右下）     │
y 870 ├──────────────────────────────────────────────────────────┤
y 900 │            字幕区：NOTE 注释框（宽 1240，居中）            │  LAYOUT.caption 900~1026
y1026 └──────────────────────────────────────────────────────────┘
```
- 主体用 `focusBox(..., {fill: 0.55~0.7})` 取景，正好落在主体区；拆开时用 `explodedBox`。
- 标注只在左右两栏；右栏有标题栏时，右栏标注 y 不超过 640。
- 底部 900~1026 只放字幕；任何组件不能进字幕区。
- 坐标、颜色、字号都从 `SAFE` / `LAYOUT` / `BP` / `FONT` 取，镜头代码里不写颜色常量。

---

## 9. 动效节奏

全部用 `useShotTime()`（`T`）和 `TIMING`，不要自己写 `Math.sin(frame)` 之类的漂浮动画。

| 常量 | 值 | 用在哪 |
|---|---|---|
| `TIMING.beat` | 0.556 s（108 BPM） | 一层画线、一个标注、一次强调落在拍上 |
| `TIMING.eighth` | 0.278 s | 拆解时零件一个接一个离开的间隔 |
| `TIMING.enter` | 0.5 s，缓出 | 入场：`T.enter(秒)` |
| `TIMING.exit` | 0.33 s，缓入 | 退场：`T.exit(秒)` |
| `TIMING.write` | 0.35 s | 一行字写出 |
| `TIMING.leader` | 0.33 s | 引线画出 |
| `TIMING.emphasis` | 0.4 s | 高亮升起/落下：`T.pulse(秒)`、`T.on(开始, 结束)` |
| `TIMING.step` | 0.9 s | 拆解一步的位移 |
| `TIMING.draw` | 1.4 s | 模型线稿画出 |

`T` 的用法：`T.s(1.5)` 秒→帧；`T.p(1, 0.5, EASE.out)` 第 1 秒起 0.5 秒 0→1；`T.enter(1)`；`T.exit(4)`；`T.on(1, 4)` 包络；`T.pulse(2)` 强调；`T.beat(n)` 第 n 拍的秒数。缓动 `EASE.inOut`（镜头、拆合）、`EASE.out`（入场、画线、写字）、`EASE.in`（退场）、`EASE.back`（指针过冲、装回）、`EASE.smooth`。

制图顺序（每层落在一拍上）：模型线稿画出 → 平涂扫出 → 尺寸线 → 编号气球 → 名称。入场一律"画出 / 写出"，不用淡入、不用缩放弹出；退场可以淡出（0.33 s）。

**镜头开头**：纸、地面、图框、页眉、图号从第 0 帧就在，不从空白开始。只有片子第一镜可以让模型线稿画出（`draw`），之后的镜头模型从第 0 帧就完整。

---

## 10. 字幕

```tsx
<BlueprintCaptions note={镜头号} captions={[
  { text: "这是一台直列四缸汽油发动机。", startMs: 300, endMs: 2300, timestampMs: 1300, confidence: null },
]} />
```
- 字幕框常驻（同一位置、同一尺寸），换句只换字，新句 0.35 秒从左到右写出（带笔头）。
- `captions` 是 `@remotion/captions` 的 `Caption[]`，时间相对本镜开头（毫秒），**直接内联写在 prop 里**；可以是逐字/逐词时间，也可以是整句。
- 分句用 `createTikTokStyleCaptions`（`captionPages()` 已封装）：中文按句末标点（。！？；）分页；整句时间可用 `sentenceCaptions([{text, from, to}])`（秒）。
- 显示时去掉句末句号逗号；一页 ≤ 24 字（超长会先缩字号到 32 px，再折两行 30 px）。
- 最后一句停留 ≥ max(1.8 s, 说话时长 + 0.6 s)，所以最后一句的 `endMs` 要写真实值。
- 字幕和这一镜的 `<Voice>` 放在同一个 `<Series.Sequence>` 里。

---

## 11. 声音

```tsx
// Main.tsx 最外层
<Bgm file="bgm-calm.mp3" volume={0.13} />          // 曲目见 public/bgm-catalog.json：calm 原理讲解 / tech 发布会 / bright 产品介绍
// 每一镜的 Series.Sequence 里
<Voice file="voice/01.mp3" />
```
有旁白时配乐 `volume` 保持 0.1~0.15（≈ 压到旁白的 0.36 倍）；没有旁白可以到 0.22。

---

## 12. three.js 规范（组件已经做好，自己加 3D 元素时也要遵守）

- 所有 3D 都在 `BlueprintStage` 的那一个 `<ThreeCanvas width height>` 里；**每个镜头只有一个画布**，额外的 3D 物体作为 `BlueprintStage` 的 children。
- 不用 `useFrame`；动画只由 `useCurrentFrame()`（`T`）驱动；着色器没有 time uniform。
- 画布里的 `<Sequence>` 必须写 `layout="none"`。
- 自己建的几何体、材质要 `useMemo` 建、`useEffect` 返回函数里 `dispose()`。
- 颜色：画布是 `flat`（不做色调映射），自建材质加 `toneMapped: false`，颜色只用 `BP` 里的蓝和白。

---

## 13. 常见错误和禁忌

1. **在 `useBlueprint` 之外改模型**（自己 `position.set`、自己调 `explodeAt`）→ 下一帧被重置、标注对不上。所有动作写进 `pose`。
2. **姿态累加**（`angle += 0.1`）或用 `Date.now()`、`Math.random()` → 渲染闪烁、跳帧不一致。转角写成时间的函数；要随机用 `random(seed)`（remotion）。
3. **一个镜头放两个 `BlueprintStage` / `ThreeCanvas`**，或者把 HTML 叠层放进画布里 → 禁止。
4. **拆解镜头用 `assembledBox` 取景** → 零件飞出画面、撞进页眉。用 `explodedBox`，并在零件飞出前拉远。
5. **标注 `side` 不写死，零件横穿画面中线** → 标签从左栏跳到右栏。会移动的零件写死 `side` 和 `y`。
6. **标注、尺寸线、标题栏进字幕区（y > 870）**，或文字贴着画面边（出安全区）。
7. **字幕框跟着句子变长变短、每句淡入淡出、或放在画面中间** → 字幕框常驻底部，只换字。
8. **新的颜色**：只有蓝和白；红色印章整片只用一次；不要渐变彩色、发光霓虹、HUD 风格。
9. **CSS `transition` / `animation` / Tailwind 动画类** → 渲染时不生效或闪烁。全部用 `T.p` / `interpolate`。
10. **镜头间叠化、推拉缩放转场** → 原画风是拍点硬切，转场靠 `FigTag` 换图号。
11. **镜头从空白开始**、或每镜都让模型重新画出 → 只有第一镜画出，其余镜头纸、地面、模型从第 0 帧就在。
12. **改素材库的 `model.js` / `asset.json`** → 禁止；零件动作、材质、灯光都在镜头代码里做。
13. **镜头里写死画面坐标的颜色/字号/线宽** → 用 `BP` / `FONT` / `LW` / `LAYOUT`。
14. 画面文字、旁白、字幕里不要出现画风名、组件名、"蓝图规范"之类的内部资料；画面文字一律简体中文（FIG、NOTE 等制图惯例字样除外）。

---

## 14. 检查

```bash
cd remotion && npx tsc --noEmit -p .          # 类型检查
slate-remotion-still 0 75 149 150 300 449      # 抽帧（一次多个帧号），图片在 remotion/out/still-<帧>.png，用 Read 看
slate-remotion-render out/demo.mp4             # 渲染整片 + 单帧闪烁检测（参数已配好，不要改）
```
抽帧至少看：每镜第 0 帧（不空白、纸和地面在）、拆开最大时（不出画、不撞页眉）、标注最多时（不重叠、不进字幕区）、每镜最后一帧。
