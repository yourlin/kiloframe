# 装饰艺术 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完——组件库在 `kit/`，做片时位于 `src/kit/art-deco/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法（怎么拼组件、怎么排时间、怎么写转场），不要照搬构图和内容。
4. 所有组件都是 SVG 元素，必须放在 `<DecoShot>` 里面；坐标是画面像素，线宽字号按 1080 高给的数字乘 `u = H/1080`。
5. `kit-public/` 这一版没有位图素材：所有母题、灯泡、门和人物都是组件库按参数画出来的矢量，没有生图环节，不配 `gen.md`。

## 每镜怎么拼

- 每镜一个组件，用 `<DecoShot ground="lacquer">` 包住（默认暖黑漆面；只有真的室外夜景才用 `ground="night"`）。
- 图层按构图从底到上叠：漆面/夜空底 → 远景母题（`Sunburst`/`Skyline`/`PerspectiveFloor`）→ 中景（`ArchFrame`/建筑/标题牌）→ 人物/主体（`DecoFigure`/`GoldShape`）→ `TitleBar`/`BulbSign`/数字组件 → `DecoCaptions`（永远最上层）。
- 字幕用 `<DecoCaptions captions={captionsOf("NN")} t={t} />`，`t` 是 `useShotTime()` 的镜头内秒数。
- **每一镜都要有镜头动作**：至少一次慢推，或者摇、升降、拉远，或者一次门转场换景别——不要整镜机位不动的纯海报镜头（那种只适合 2 秒以内的插入）。

```tsx
import React from "react";
import { DecoShot, useShotTime, Sunburst, TitleBar, BulbSign, buildSign, litSequence, DecoCaptions, seg } from "../../kit/art-deco";
import { captionsOf } from "../../slate/captions";

const Scene: React.FC = () => {
  const { t, W, H, u } = useShotTime();
  const sign = buildSign("OPEN", H * 0.2);
  return (
    <DecoShot>
      <Sunburst cx={W / 2} cy={H * 0.45} rays={64} r1={W} mode="wedges" part={seg(t, 0, 1)} />
      <BulbSign sign={sign} x={(W - sign.width) / 2} y={H * 0.3} lit={litSequence(t, [0.5, 0.8, 1.1, 1.4], { chaseFrom: 2 })} />
      <TitleBar text="新店开张" cx={W / 2} cy={H * 0.72} size={56 * u} p={seg(t, 1.2, 2.6)} />
      <DecoCaptions captions={captionsOf("01")} t={t} />
    </DecoShot>
  );
};
export default Scene;
```

## 风格规则 → 组件

### 身份和材质

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 暖黑漆面 + 分带金属金线 | `DecoShot`（底色、暗角、颗粒）、`GLine`（暗刻线底 + 金渐变 + 发丝高光） |
| 喷枪质感硬边体块 | `Airbrush`（固定光向 `dir`，亮侧金边 `rim`） |
| 一根中轴对称 | 构图自己把主体放在 `cx = W/2` 上；`TitleBar`/`ArchFrame`/`Fan` 都以中心点为轴 |
| 光源中心、放射线 | `Glow`（暖金光池）+ `Sunburst`（楔形/射线） |

### 母题和建筑

| 风格规则 | 实现 |
|---|---|
| 阶梯拱当画框 | `ArchFrame` |
| 扇形 | `Fan` |
| 塔楼立面 / 远景楼群 | `TowerFacade` / `Skyline` |
| 建筑剖面（穿过结构） | `SectionTower`（`hi` 高亮一层） |
| 一点 / 两点透视 | `makeCam` 针孔相机 + `project`、`PerspectiveFloor` |

### 字、数字、仪表

| 风格规则 | 实现 |
|---|---|
| 标题牌逐字升起、两翼弹出 | `TitleBar`（时间分配：中线展开 → 字升起 → 两翼和闪光，入场 1.2～1.6 秒） |
| 西文/数字几何单线字 | `DecoLetters`/`DecoText`（只支持大写拉丁、数字、少量标点） |
| 高瘦数字、表盘、时钟、徽章 | `DecoDigits`、`Dial`、`ClockFace`、`FloorMedallion`、`YearBadge` |
| 灯泡招牌逐字点亮 | `buildSign` + `BulbSign` + `litSequence`（可选 `chaseFrom` 追光，或 `litOff` 倒着熄灭） |
| 字幕牌 | `DecoCaptions`（镜头开头从中线展开 0.5 秒，之后常驻只换字） |

### 转场和人物

| 风格规则 | 实现 |
|---|---|
| 中缝开门 / 门扇合上 / 旋转门扫过 | `DoorSplit`（outgoing 定格在转场开始那一刻）/ `DoorsClose` / `RevolveWipe` |
| 万花筒收束成符号 | `Kaleido` |
| 简化装饰风人物 | `DecoFigure`（`walk`/`turn`/`face` 参数，先 `onTwos` 再用） |

## 竖屏（9:16）

- 中轴不变；`TitleBar` 宽度按 `W` 算，超宽时换两行或缩小字号；拱门 `h = H×0.55~0.65`、`w = W×0.85`。
- `DecoCaptions` 自动变成画宽 80%、两行高，位置 `H×0.86`。

## 不要用 / 常见坑

- 一个金点放在纯黑上渐染检查会当黑屏：片头第一帧就要有放射楔形和光晕。
- 门扇合上时不要画一块平的"室内"，只画门扇盖在当前画面上（`DoorsClose` 已这样做）。
- 单线字（`DecoLetters`）只有大写拉丁、数字和少量标点，不要用它拼中文。
- SVG 组件不能放在 `DecoShot` 外面；要嵌 HTML 文字用 `<foreignObject>`。
- 情绪高点主角太小会被当成装饰的道具：至少占画面高度 1/3。
- 不要在循环里生成上千条带 `glow` 的 `GLine`（辉光是模糊滤镜，最费）。
- 不要用普通的溶解和平移滑动转场，原片只用门、旋转门、形状匹配剪辑。
