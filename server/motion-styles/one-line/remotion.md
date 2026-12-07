# 一笔画 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md`（手册上一级目录）的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/one-line/`。
   - 素材在 `public/one-line/`（`mottle.png`、`fiber.png`、`tooth.png`，纸纹贴图），`OneLineStage` 自动引用，**不用自己写 `staticFile`**。
3. 示范镜头 `demo/D1～D3`（`D1/face.ts` 是一整张反向设计的脸）只用来学写法，不要照搬它的故事和画面。

## 每镜怎么拼

- **段表（`Seg[]`）和镜头关键帧（`CamKey[]`）必须写在模块顶层常量**，路径只建一次（按数组身份缓存），不要在组件里每帧新建。
- 整片（或一镜）是一个 `Seg[]`，按顺序连成一根不离纸的线；一镜拆成几镜时每镜用**同一个段表、同一组关键帧**，自己填 `offset`，前后镜就无缝接上。
- `useOneLine(SEGS, CAM)` 算出这一帧的路径、镜头、笔尖，传给 `OneLineStage`。
- 图层顺序固定：`OneLineStage`（纸 + 墨线 + 墨点 + 纸齿 + 暗角 + 笔影；它的 children 放手影等纸上方的东西）→ `OneLineTitle`（可选）→ `OneLineCaptions`（最上）。

```tsx
import React from "react";
import { CamKey, OneLineCaptions, OneLineStage, OneLineTitle, Seg, smooth, circle, useOneLine } from "../../kit/one-line";
import { captionsOf } from "../../slate/captions";

const SEGS: Seg[] = [
  { id: "seed", voice: "child", t: [0.6, 2.4], parts: [{ d: circle(0, 0, 18, 180) }], slowK: 3 },
  { id: "stem", voice: "adult", t: [2.4, 4.8], parts: [{ d: smooth([[18, 0], [30, -80], [10, -200]]) }], holds: [{ f: 0.999, t: 4.0, dur: 0.8, blot: false }] },
];
const CAM: CamKey[] = [
  { t: 0, x: 0, y: 0, z: 3.0, f: 0 },
  { t: 2.6, x: 10, y: -80, z: 2.0, f: 0.7 },
  { t: 6, x: 10, y: -100, z: 1.2, f: 0 },
];

export default function Shot01() {
  const ol = useOneLine(SEGS, CAM);
  return (
    <>
      <OneLineStage ol={ol} />
      <OneLineTitle text="一粒种子" from={3.2} to={5.4} x={0.94} y={0.16} />
      <OneLineCaptions captions={captionsOf("01")} />
    </>
  );
}
```

## 风格规则 → 组件

### 这根线

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 一根不离纸的线画出一切，一气呵成地变形 | `Seg[]` 按顺序连成一根线；段与段之间自动补切线连续的连接线 |
| 场景间不切镜，靠线条变形过渡 | 下一段的起点落在上一段终点附近，或落在最终大图本来该有线的地方；每个 `path` 只用一个 `M` |
| 快细慢粗、拐弯减速 | `Seg.slowK`（细节多的段 2.6～3.2，直线多 1～1.8）；线宽由速度自动算，不用自己控制 |
| 停笔洇墨 | `Seg.holds: {f, t, dur, blot?}`（`blot:false` 只停不洇） |
| 卡点对齐台词/节拍 | `Seg.marks: {f, t}` 或 `{at:[x,y], n, r, t}` |
| 不同人物/年龄的笔性 | `Seg.voice`：`child`/`teen`/`adult`/`love`/`old`（颤抖+飞白）/`kid`（低频歪扭），或自定义 `{w, a, tremble}` |
| 最多一种强调色、只用一次 | `Seg.accent: {f}`（34 单位内渐变进入，下一段 30 单位内回到墨色），颜色用 `useOneLine` 的 `accent` 选项（`ACCENT.red`/`blue`/`gold`） |

### 镜头

| 规则 | 实现 |
|---|---|
| 镜头跟着笔尖走，带延迟和预判 | `CamKey.f`（0 纯构图、1 锁住笔尖），跟拍点是笔尖 t−0.55～t+0.4 秒的高斯加权平均 |
| 微距落笔、拉远揭示整幅画 | `CamKey.z`（微距 4～4.5，跟笔 1.5～3，整幅按画高换算，下限 1.53 避免线细成铅笔稿） |
| 长线分镜间无缝接上 | `useOneLine(segs, camera, {offset})` |
| 检查整幅画 | `useOneLine(segs, camera, {all: true})` 一次画出整条线 |
| 固定镜头 | `fixedCam(x, y, z, W, H, r?)` |

### 画面和字

| 规则 | 实现 |
|---|---|
| 纸、墨线、笔影、接触墨点、暗角 | `OneLineStage`（`lift` 控制笔离纸程度，默认落笔前 0.8 秒自动落下） |
| 手的投影 | `HandShadow`（放进 `OneLineStage` 的 children），锚点用 `handBehindTip(ol, dir, dist)` |
| 片名写在空白纸上 | `OneLineTitle`（1.6 秒从左往右写出） |
| 字幕 | `OneLineCaptions`（底部居中、墨色、逐字写出） |

### 画路径的小工具

| 规则 | 实现 |
|---|---|
| 平滑曲线、圆、心跳线、数据折线 | `smooth`、`smoothTail`、`circle`、`heartbeat`、`graphPath` |
| 闭眼睛 | `lid(x0, x1, y, dip, n)` |
| 收线动作（重描旧线但不可见） | `reverseC(d)` |

## 不要用 / 常见坑

- 段表和相机关键帧必须写在模块顶层，不要在组件渲染时内联创建数组（会破坏路径缓存）。
- 每个 `path` 的 `d` 只能有一个 `M`：笔不离纸。要"跳"到别处，让下一个 part 从远处开始，连接线会自动补上，并把它设计成画里本该有的线，不要露出突兀的直线连接。
- 一镜只用一个 `useOneLine` + 一个 `OneLineStage`，不要叠两层舞台（会出现两张纸）。
- 不要用 `Math.random`，确定性种子由段表本身的位置/时间驱动。
- 不要超过一种强调色，也不要多次使用；原片没有用过第二种强调色。
- 不要自己 `staticFile` 引用纹理贴图，`OneLineStage` 已自动处理。
