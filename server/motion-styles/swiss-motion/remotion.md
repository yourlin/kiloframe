# 瑞士动态排版 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/swiss-motion/`。
3. 示范镜头 `demo/D1～D4/index.tsx` 只用来学写法，不要照搬题材和构图。
   - D1：规则卡 + 网格生成（课程表）。D2：例外打破网格。D3：旋转揭示和作品墙。D4：3D 素材放在纸上（`ModelPlate`）。
4. 本画风不需要贴图：所有图形都是平涂矩形、圆、线和文字，由组件画出，`kit-public/` 为空，没有生图环节，不配 `gen.md`。

## 每镜怎么拼

- 每镜一个组件，文件为 `src/scenes/NN/index.tsx`，用 `SwissShot` 包住。
- 字幕用 `<SwissCaptions captions={captionsOf("NN")} />`，`captionsOf` 从 `../../slate/captions` 引入；永远放在最后、最上层。
- 组件从 `../../kit/swiss-motion` 引入：`import { … } from "../../kit/swiss-motion";`。
- 图层顺序：
  1. `SwissShot`（页面底色、字体、本镜信号色）
  2. 画面层：`ColumnBands`、`Rule`、`Numeral`、`Statement`、`Notes`、`CaptionRow`
  3. `Artifact`（里面：`ModuleGrid extend` 延伸线 → `Paper` → 纸上的 `ModuleGrid`、`Block`、`Exception` → `Playhead`）
  4. 画面坐标里的直立标注（用 `camTrack`/`toScreen` 算位置的 `RevealText`）
  5. `SwissCaptions`（最上层）
- 坐标：`useSwiss()` 拿到网格 `g`（`g.x(i)`、`g.pages.program`/`g.pages.artifact`），字号乘 `g.u`；`Artifact` 内部是作品局部坐标（纸的左上角 `(0,0)`），字号不用再乘 `u`（`Artifact` 的缩放会处理）。
- 所有落位时刻都是"**到达时刻**"：动作提前一个音符起步、正好在这个时刻落定（`snap`/`track`）。自己写动画守 `MIN_MOVE = 0.25` 秒，别用 `interpolate` 默认缓动、`spring`、CSS 过渡。

```tsx
import React from "react";
import { Artifact, Block, CaptionRow, cellRect, E16, ModuleGrid, ModuleSpec, Notes, Numeral, Paper,
  Statement, SwissCaptions, SwissShot, SW, useSwiss } from "../../kit/swiss-motion";
import { captionsOf } from "../../slate/captions";

const PW = 706, PH = 1008;
const M: ModuleSpec = { x0: 34.5, y0: 35, cw: 91, rh: 40, cols: 7, rows: 16 };

export default function Shot() {
  const g = useSwiss();
  const A = g.pages.artifact;
  const cam = { x: A.x + A.w / 2, y: A.y + A.h / 2, s: Math.min(A.w / PW, A.h / PH), r: 0 };
  return (
    <SwissShot>
      <CaptionRow items={["片名", "规则 01 / 03", "关键词"]} start={0.25} />
      <Numeral n="1" x={g.x(0)} base={1044 * g.u} height={700 * g.u} start={0.5} />
      <Statement lead="规则一" text="一天只占一栏" start={0.75} />
      <Notes lines={["栏 7 · 行 16", "模块 91 × 40"]} x={g.x(4)} y={962 * g.u} start={1.5} />
      <Artifact w={PW} h={PH} cam={cam}>
        <Paper w={PW} h={PH} at={0.25}>
          <ModuleGrid spec={M} start={0.5} colStep={E16} />
          <Block rect={cellRect(M, 2, 3, 4)} at={2.0} />
        </Paper>
      </Artifact>
      <SwissCaptions captions={captionsOf("01")} />
    </SwissShot>
  );
}
```

## 风格规则 → 组件

### 身份和构图

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 跨页构图：左页程序、右页作品 | `useSwiss().pages.program` / `.pages.artifact`，`Artifact` 放右页 |
| 一切卡网格，一切落在拍子上 | `snap`/`track`，缓动只用 `E`（cubic-bezier(.6,0,.25,1)） |
| 严格之中只有一个例外 | `Exception` + `exceptionState` + `CoordReadout` |
| 极端大小对比：巨型数字旁小字 | `Numeral`（巨数字）+ `Notes`（19u 小字） |

### 颜色

| 风格规则 | 实现 |
|---|---|
| 页面 / 纸 / 墨 / 信号色 | `SW.page` `SW.paper` `SW.ink` `SW.signal`；换信号色用 `SIGNALS`/`PALETTES`，`<SwissShot signal={…}>` |
| 信号色全片只给一样东西 | `<SwissShot signal>` 整镜统一，`Exception` 用同一色 |

### 字体和字幕

| 风格规则 | 实现 |
|---|---|
| 裁切式升起，从不淡入 | `RevealText`（标题、陈述句）；`Statement`（规则句：灰色导语 + 大陈述） |
| 注释行、技术注释 | `CaptionRow`（顶部三栏）、`Notes`（技术注释） |
| 字幕左下展签式常驻 | `SwissCaptions` |
| 小节计数 | `BarCounter` |

### 动作

| 风格规则 | 实现 |
|---|---|
| 唯一缓动，落位即节拍 | `E`、`snap(t, t1, d)`、`BEAT`/`E8`/`E16`/`tempo(bpm)` |
| 分级上升（巨型数字） | `steps(t, a, b, n=4)`，`Numeral` 内部用它 |
| 多段吸附轨道 | `track(keys)` |
| 删除是刀切 | `KnifeCut` |
| 重排按距离，近的先动 | `rippleRank` + `rippleTime` |
| 例外线性、不吸附、中途停顿 | `Exception`（`path.pause`/`pauseAt`）、`exceptionState` |

### 镜头语法

| 风格规则 | 实现 |
|---|---|
| 机位矩阵（中心、缩放、旋转） | `Artifact` + `camTrack(keys)` |
| 旋转揭示 90° 停住再标注 | `camTrack` 的 `r` 关键帧 → 停 → `ModuleGrid extend` → `RevealText`（用 `toScreen` 定位）→ `Playhead`/`playRow` |
| 拉远成作品墙 | `Wall`（`visible` 区间要覆盖拉远段，否则会漏进别的镜头） |
| 网格延伸出纸张铺满画面 | `ModuleGrid extend`（放在 `Paper` 外面、它前面画） |

### 3D 素材（可选）

| 风格规则 | 实现 |
|---|---|
| 右页纸上放素材库 3D 模型 | `ModelPlate`（单独 `import { ModelPlate } from "../../kit/swiss-motion/Model"`，只在用到的镜头里 import），默认 `look="line"`（线稿 + 平涂，不用 `pbr`） |
| 拆解按步数、信号色只给一个零件 | `explode` 用 `track`；`highlight={[{id, mix}]}`，`mix` 用 `snap` 在 0.25 秒内 0→1 |

## 竖屏（9:16）

- `useSwiss()` 在竖屏下给 6 栏；`pages.program`/`pages.artifact` 变成上下页（不是左右页）。
- 规则句、巨型数字放上半页；作品放下半页；注释行仍在顶部，字幕仍在左下。

## 不要用 / 常见坑

- 不要用 `interpolate` 默认缓动、`spring`、CSS 过渡；所有动作走 `snap` / `lin` / `steps`。
- 动作短于 0.25 秒看着像蹦；画面几秒不动像 PPT——节拍靠起止时刻和间隔表达，每镜留一个持续的动作（照片慢推、`Playhead`、`BarCounter`、读数）。
- 相邻格合并成一条长条旋转后会露接缝，接缝处多画 1px。
- `Wall` 的 `visible` 只覆盖拉远那一段，别的时刻会漏进画面，记得卡住区间。
- 不要淡入任何东西，哪怕一个小标签也用裁切升起（`RevealText`）。
- 信号色只给一样东西：播放线和开场红线也算信号色，此时例外以外的元素保持黑白灰。
