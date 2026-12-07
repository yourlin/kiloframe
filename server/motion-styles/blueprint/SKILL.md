---
name: film-blueprint
description: 机械蓝图画风（Remotion 3D 组件库）。普鲁士蓝晒图纸上，素材库 3D 模型以白色线稿加蓝色平涂呈现，按制图顺序画出、按步骤拆开合上，零件高亮、引线标注和尺寸线跟着零件走，配图框、FIG 图号、标题栏和 NOTE 注释框字幕。适合工程、硬件、机械原理讲解。
---

# 机械蓝图（Remotion 版）

这个画风是一套 Remotion 3D 组件库（原来的蓝图画风加 3D 套件）。`slate-remotion init` 会把它复制到工程的 `src/kit/blueprint/`。

## 先读什么

1. **组件库文档** `input/styles/film-blueprint/kit/SKILL.md`（工程里也有一份：`remotion/src/kit/blueprint/SKILL.md`）：镜头标准写法、组件清单、注册模型、姿态和拆解、相机、标注、构图、动效节奏、字幕、three.js 规范、禁忌，**写镜头前读完**；
2. **示范镜头** `input/styles/film-blueprint/demo/Shot1~3.tsx`，覆盖全部主要组件，写新镜头前先看一遍。示范用的模型注册写法在 `demo/models/m01/index.ts`。

## 在 Slate 里怎么用（和组件库文档不一样的地方以这里为准）

- **每镜一个组件**：写在 `remotion/src/scenes/NN/index.tsx`，`export default`。文档和示范里的 `Main.tsx`、`Series` 整片结构不用写，整片由生成的 `src/Root.tsx` 按分镜串起来。
- **素材库模型**：`slate-remotion init` 已经把 `input/models/<编号>/` 复制到 `src/models/<编号>/`（`model.js`、`asset.json` 不要改）。每个模型在同一目录写一个 `index.ts` 注册一次（照 `demo/models/m01/index.ts`）：

```ts
// @ts-ignore 素材库的工厂函数是 JS
import { createXxxModel } from "./model.js";
import card from "./asset.json";
import { defineAsset } from "../../kit/blueprint";
export const M01 = defineAsset("m01", createXxxModel, card);
```

  镜头里 `import { M01 } from "../../models/m01";`。全片共用的零件编号、拆解状态放进 `src/shared/`。
- **字幕**：每镜自己放，用这一镜配音的分句时间：

```tsx
import { BlueprintCaptions, sentenceCaptions } from "../../kit/blueprint";
import { captionsOf } from "../../slate/captions";
// …
<BlueprintCaptions note={1} captions={sentenceCaptions(captionsOf("01"))} />
```

- **不要用声音组件**（`Bgm`、`Voice`，文档第 11 节）：配音和背景音乐由 `slate-compose` 合成。
- 每镜单独渲染再拼接：上一镜结束的拆解状态，下一镜开头要接上（用 `src/shared/` 里的同一份状态表），镜头开头保留图纸和地面。
- 这个画风用显卡渲染（3D），单帧比 2D 慢：一镜不要堆太多后期效果，按文档第 12 节的规范写。
