# 蓝图 / 工程制图 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。本画风是一套 Remotion **3D** 组件库（原蓝图画风 + 3D 套件），比其余二维画风多一道显卡渲染步骤。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完——组件库在 `kit/`，做片时位于 `src/kit/blueprint/`。
3. 示范镜头 `demo/Shot1～Shot3.tsx` 覆盖全部主要组件，写新镜头前先看一遍；示范模型的注册写法在 `demo/models/m01/index.ts`（`index.ts`、`kinematics.ts`、`model.js`、`asset.json` 配套）。
4. 本画风不需要图片素材：所有零件都是素材库给的 3D 模型（`model.js` + `asset.json`），画法由组件库自动换成蓝图线稿 + 平涂，没有生图环节，不配 `gen.md`。

## 每镜怎么拼

- 每镜一个组件，文件为 `src/scenes/NN/index.tsx`，`export default`；整片结构由生成的 `src/Root.tsx` 按分镜串起来，不用照抄示范里的 `Main.tsx`/`Series`。
- **素材库模型**：`input/models/<编号>/` 的 `model.js`、`asset.json` 原样复制到 `src/models/<编号>/`，不要改；每个模型自己写一个 `index.ts`（3 行）注册一次：

```ts
// @ts-ignore 素材库的工厂函数是 JS
import { createXxxModel } from "./model.js";
import card from "./asset.json";
import { defineAsset } from "../../kit/blueprint";
export const M01 = defineAsset("m01", createXxxModel, card);
```

- 镜头里 `import { M01 } from "../../models/m01";`，用 `useBlueprint(M01, { pose, camera })` 拿到 `bp`（装配体、投影、相机都由它保证顺序）。
- 图层顺序固定：`BlueprintStage`（唯一的画布：纸、地面、灯光、模型）→ `SheetFrame` / `SheetHeader` / `FigTag` / `TitleBlock` / `StepNote` → 标注（`PartCallouts` / `PartBalloons` / `Dimension`）→ `BlueprintCaptions`（永远最上层）。
- **字幕**每镜自己放，用这一镜配音的分句时间：

```tsx
import { BlueprintCaptions, sentenceCaptions } from "../../kit/blueprint";
import { captionsOf } from "../../slate/captions";
<BlueprintCaptions note={1} captions={sentenceCaptions(captionsOf("01"))} />
```

- **不要用声音组件**（`Bgm`、`Voice`）：配音和背景音乐由 `slate-compose` 合成。
- 每镜单独渲染再拼接：上一镜结束的拆解状态、相机姿态要接到下一镜开头（存进 `src/shared/` 共用的状态表），镜头开头保留图纸和地面（只有片子第一镜可以让模型线稿画出，`pose.draw`）。
- 显卡渲染比 2D 慢：一镜不要堆太多后期效果，不要在循环里重建几何体/材质（`useMemo` 建、卸载时 `dispose()`）。

## 风格规则 → 组件

### 画法和构图

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 普鲁士蓝晒图纸、白色线稿 | `useBlueprint` 自动按原材质明暗映射三档蓝色平涂 + 白色外轮廓（inverted hull）+ 折边线 |
| 按制图顺序画出 | `pose.draw`（线稿从左到右长出）、`pose.fill`（平涂扫出，跟在线稿后面） |
| 图框、FIG 图号、标题栏 | `SheetFrame`、`FigTag`（换号即转场）、`TitleBlock` + `Stamp`（红色印章整片只用一次） |

### 拆解和机构

| 风格规则 | 实现 |
|---|---|
| 零件按步骤拆开 / 合上 | `explodeTimeline(rig, frame, opts)`，`mode: "open"/"close"` |
| 当前步骤注释 | `activeStep(bp.pose.explode)` + `StepNote` |
| 零件高亮 / 虚化 / 隐藏 | `pose.highlight`（剖面线+提亮）、`pose.ghost`（隐藏线虚线，透过外壳看里面）、`pose.visible` |
| 齿轮、曲柄、凸轮等机构运动 | 模型专属的运动学函数（放在 `src/models/<id>/`，如 `kinematics.ts` 的 `crankTransforms(th)`），输出 `pose.transforms`，转角写成时间的函数，不累加 |

### 相机和标注

| 风格规则 | 实现 |
|---|---|
| 聚焦零件、环绕、推拉 | `focusBox`、`camTrack`、`orbit`、`dolly`、`mixCam` |
| 拆开后取景 | 用 `rig.explodedBox`（不要用 `rig.assembledBox`，否则零件飞出画面） |
| 引线标注跟着零件走 | `PartCallouts` / `Callout`（`side` 会穿越中线的零件要写死） |
| 专利图式编号气球 | `PartBalloons` |
| 尺寸线随零件实时变化 | `Dimension`（每帧用零件当前包围盒重算数字） |

### 字幕

| 风格规则 | 实现 |
|---|---|
| NOTE 注释框字幕 | `BlueprintCaptions` + `sentenceCaptions`/`captionPages`（常驻，只换字） |

## three.js 规范（库已遵守，自己加 3D 元素时也要守）

- 所有 3D 都在 `BlueprintStage` 的一个 `<ThreeCanvas>` 里，一镜一个画布；额外 3D 物体作为它的 children。
- 不用 `useFrame`、`Math.random()`、`Date.now()`；动画只由 `useCurrentFrame()` 驱动，姿态每帧从静止位置重新算（不累加）。
- 自建材质加 `toneMapped: false`，颜色只用蓝和白（库里的 `BP`）。

## 不要用 / 常见坑

- 不要在 `useBlueprint` 之外改模型（自己 `position.set`、自己调 `explodeAt`）——下一帧会被重置，标注对不上。
- 拆解镜头不要用 `assembledBox` 取景，零件会飞出画面、撞进页眉；用 `explodedBox`。
- 标注 `side` 不写死，零件横穿中线时标签会跳栏。
- 字幕框不要跟着句子变长变短或放在画面中间，一律常驻底部只换字。
- 不要渐变彩色、发光霓虹、HUD 风格；红色印章整片只用一次。
- 镜头间不要叠化或推拉缩放转场，原画风是拍点硬切，转场靠 `FigTag` 换图号。
