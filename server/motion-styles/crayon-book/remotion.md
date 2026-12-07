# 蜡笔儿童绘本 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md`（手册上一级目录）的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/crayon-book/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图。

## 每镜怎么拼

- 每镜一个组件，从 `../../kit/crayon-book` 引入。
- 画面是 `<CrayonPage camera={cam}>` 包住的若干 `<Layer>`：图层从下到上通常是背景（`boil={0.6}`）→ 角色层（默认 boil）。
- 镜头 `camPath(T.t, [[秒, {x, y, s}], …])` 在一大张纸（世界坐标）上移动，`s=1` 时世界 1 单位 = 1080p 1 像素。
- 字幕用 `<PageWords captions={captionsOf("NN")} />`，永远在最上层、屏幕坐标（和 `CrayonPage` 内部的世界坐标分离）。
- **所有蜡笔东西必须放进 `<Layer>`**，不要在外面裸写涂色/线条组件（没有"蜡附着"滤镜就变成平涂矢量色块）。
- 水彩（`<Wash bands={…} />`，可选，一片最多一种颜色）放在要防染层的下面；要防染的 `<Layer>` 放在 `Wash` 上面。
- 翻页/拉到桌面用 `PageTurn` / `BookOnDesk`，各自管理自己的 `CrayonPage`（id 不同）。

```tsx
import React from "react";
import { CrayonPage, Layer, Wash, Grass, ChildHouse, Kid, FaceBall, HandText, PageWords,
  useShotTime, camPath, alt2, K } from "../../kit/crayon-book";
import { captionsOf } from "../../slate/captions";

export default function S03() {
  const T = useShotTime();
  const cam = camPath(T.t, [[0, { x: 1600, y: 900, s: 0.6 }], [2.5, { x: 2100, y: 650, s: 1.05 }]]);
  return (
    <>
      <CrayonPage camera={cam}>
        <Layer boil={0.6}>
          <Grass x0={-60} x1={3260} y={1618} bottom={1860} />
          <ChildHouse x={1100} y={1640} lineDraw={T.d(0.2, 1.4)} fillDraw={T.d(1.0, 2.4)} />
        </Layer>
        <Layer>
          <FaceBall x={2450} y={560} r={240} look={[-0.6, 0.5]} bags mouth="flat" />
          <Kid x={1600} y={1020} h={260} pose="wave" alt={alt2(T.t12, 0.5) as 0 | 1} />
          <HandText text="第一章" x={140} y={260} size={150} weight={900} reveal={T.d(0.3, 1.2)} />
        </Layer>
      </CrayonPage>
      <PageWords captions={captionsOf("03")} />
    </>
  );
}
```

## 风格规则 → 组件

### 纸、笔触和层次

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 暖白粗纹纸、随镜头走的纸纹、暖暗角 | `CrayonPage`（纸纹、压纹、暖暗角全自动） |
| 蜡只附着在纸纹凸起处，笔压决定盖住多少 | `Layer` 的"蜡附着"滤镜；一切蜡笔东西必须包在 `Layer` 里 |
| 轮廓靛蓝、手抖、两端收细 | `CrayonLine`（`col` 默认 `K.ink`，`wob`、`taper` 参数） |
| 之字形排线涂色、出界几像素 | `CrayonFill`（`ang`、`gap`、`over`） |
| 小面积打圈涂满（腮红、眼珠） | `Dab` |
| 遮挡：前面部件擦掉后面的线和色 | `Knock` / `Part`（`knock` 默认 true） |
| 一个部件 = 垫白纸 → 涂色 → 描边 | `Part` |
| 水彩刷过、防染 | `Wash`（放在要防染的 `Layer` 下面） |
| 一切画出来的东西每帧重画、每秒 12 张 | `useShotTime().d(a, b, ease)`；镜头/水彩前沿/闪烁用连续的 `.p()` |

### 道具和角色

| 规则 | 实现 |
|---|---|
| 孩子式透视的房子（山墙正面 + 斜侧墙） | `ChildHouse` |
| 圆树、草地、云、花 | `RoundTree`、`Grass`、`Cloud`、`Flower` |
| 大圆脸（月亮、太阳、皮球） | `FaceBall` + `DoodleFace` 的表情参数 |
| 正面小孩，换姿势不做中间帧 | `Kid`（`pose`、重复动作用 `alt={alt2(T.t12, 0.5)}` 两张交替） |
| 一格一格画出的梯子（世界在主角前面画出来） | `Ladder` |
| 白蜡藏字/藏物，水彩刷过才显现 | `WaxStars` 或自己用 `col={K.white}` 的笔触，叠在会被 `Wash` 扫过的层 |
| 手画箭头 | `CrayonArrow` |

### 文字

| 规则 | 实现 |
|---|---|
| 蜡笔字：逐字写出、每字歪斜、微抖 | `HandText`（`reveal` 逐字进度） |
| 书上印的字幕 | `PageWords`（底部居中、撕边白纸补丁常驻，0.35 秒写出） |

### 翻页和拉远

| 规则 | 实现 |
|---|---|
| 翻页转场（约 0.9～1.2 秒） | `PageTurn`（`front`/`back` 各一个 `CrayonPage`，id 不同） |
| 拉出到桌上的书 | `BookOnDesk`（`zoom` 0→1；右页 `vignette={1-zoom}`，左页 `vignette={0}`） |

## 不要用 / 常见坑

- 不要在 `Layer` 外面裸写 `CrayonLine` / `CrayonFill` / `Dab`：没有蜡附着滤镜就是平涂色块，失去画风的辨识度。
- 不要把轮廓改成和涂色同色；轮廓和字一律靛蓝 `K.ink`，草叶梯子这类"本身就是线"的东西才用彩色线；原片没有用过纯黑。
- 一盒约 12 支蜡笔，不要超量换色；一片最多一种水彩颜色，且不涂在角色上（角色层放在 `Wash` 上面）。
- 不要用 `Math.random`；随机一律带种子（`hash`、`mulberry`）。
- 同一画面有两页（翻页中、桌上的书）时每页必须给不同的 `id`，否则纸纹/图层会互相污染。
- 不加光效：没有画面内光源、辉光、镜头光斑；明暗只靠笔压。
