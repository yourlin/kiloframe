# 红色窗花剪纸 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/papercut-red/`。
   - 素材在 `kit-public/papercut-red/`（底纸贴图：`grain`、`paper-black/indigo/ink/jade/rice`，做片时放 `public/papercut-red/`），由 `PaperGround` 自动引用，不要自己拼贴图路径。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图。

## 每镜怎么拼

- 每镜一个组件，用 `<PaperShot ground="...">` 包住，内部整屏 `<PaperSvg>` 放所有剪纸片，`<PaperCaptions>` 永远放最后（最上层）。
- 组件从 `../../kit/papercut-red` 引入：`import { … } from "../../kit/papercut-red";`。
- **不放任何声音组件。**
- 时间统一用 `usePaperTime()` 取 `{ t, ts }`（`ts = step12(t)`，12 步/秒，姿态切换用它），尺度用 `useU()` 取 `{ W, H, u }`（`u` 是短边 1080 的缩放系数，横竖屏通用）。
- 图层顺序固定：`PaperShot`（底纸）→ 布景 `PaperSvg`（远→近）→ `NightLight`（夜景才用）→ 发光层 `PaperSvg`（`BacklitRosette part="glow"`、`ProjectedPattern`、`Bloom`）→ `PaperCaptions`。
- 一片剪纸是一个 `<Piece box={[x0,y0,x1,y1]}>`，里面按顺序叠 `<Add>`（留下形状）/`<Cut>`（剪掉）/`<Inset>`（内刻线，人物和大块红纸都要加）：后写的盖前写的。

```tsx
import React from "react";
import { PaperShot, PaperSvg, Tuanhua, CutTitle, PaperCaptions, usePaperTime, useU } from "../../kit/papercut-red";
import { captionsOf } from "../../slate/captions";

export default function S01() {
  const { t } = usePaperTime();
  const { W, H, u } = useU();
  return (
    <PaperShot ground="rice">
      <PaperSvg>
        <Tuanhua x={W / 2} y={H * 0.45} r={300 * u} />
        <CutTitle text="团圆" x={W / 2} y={H * 0.8} size={140 * u} t={t} t0={0.3} />
      </PaperSvg>
      <PaperCaptions captions={captionsOf("01")} t={t} />
    </PaperShot>
  );
}
```

## 风格规则 → 组件

### 纸和刻法

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 所有东西都是剪刀剪出的纸片 | `Piece` + `Add`/`Cut`；每片一个 `Piece`，`box` 必须包住外形 |
| 细节全靠镂空，不画不描边 | `Inset`（内刻线）、`AddLine`/`CutLine`（阳刻线/等宽缝）；不要用 `stroke` 画外轮廓当细节 |
| 锯齿、月牙、云纹等民间剪法 | `motifs.ts`：`sawRow`/`sawEdge`（锯齿）、`crescent`/`crescentRows`（月牙鳞）、`swirl`/`cloudCut`（云纹涡）、`plum`/`rosette`（孔花）、`coin` |
| 折纸一剪，展开成对称团花 | `Tuanhua`（45° 楔形 × D4 镜像 8 份自动生成），或 `FoldCutUnfold` 做"折—剪—展开"全过程镜头 |
| 关节剪纸人一顿一顿地动 | `Rig.tsx` 的 `CutFigure` + `POSES`（`stand/walkA/walkB/cheer/point/duck`），姿态切换按 `step12(t)` 一步一步换，不要用连续插值 |
| 背光时镂空花纹投到地面上 | `ProjectedPattern`（clip 可限定在角色外形里，`spot` 加暖光团）、夜景整体用 `NightLight` |

### 色和布景

| 风格规则 | 实现 |
|---|---|
| 中国红窗花 + 多种底纸（宣纸/夜色/墨色/翡翠/黑） | `PaperShot ground="rice"\|"indigo"\|"ink"\|"jade"\|"black"` |
| 远近景、山水房屋 | `Scenery.tsx`：`Layer`（视差）、`Hills`、`House`（窗洞是孔，配 `GlowWindow` 放发光） |
| 夜景暖光池、窗花团窗透光 | `NightLight`（盖在布景上 multiply）、`BacklitRosette`（背光团花窗，`part="window"`/`"glow"` 分两层） |

### 文字和转场

| 风格规则 | 实现 |
|---|---|
| 剪字片名逐字弹出 | `CutTitle`（阳刻剪字，12 步弹出，`stagger` 控制逐字间隔） |
| 横批字幕常驻、只换字 | `PaperCaptions`（首次两步落下） |
| 印章 | `Seal`（红方块、字剪成孔） |
| 一页翻到下一页 / 整张飞走 / 折过去再滑走 | `Transitions.tsx`：`PagePeel`/`SheetFly`/`FoldOver`（镜内转场用，不要自己写 `TransitionSeries`） |

## 不要用 / 常见坑

- 不要用 `Math.random`：路径抖动用 `geom.ts` 的 `rnd(k, s)`，纹样和随机都要确定性可复现。
- 人物、植物等有机轮廓用 `P(pts)`（平滑+抖动）；建筑、机器等硬边轮廓用 `Pl(pts)`（尖角+抖动），不要混用。
- 大块红纸、人物一定要加 `Inset` 内刻线，否则看起来像纯色块贴纸，不像剪纸。
- `FoldCutUnfold` 每折至少间隔 0.55s，剪的过程至少 2s，展开间隔至少 0.25s——照着 `FOLD_DEMO` 的节奏改，不要压缩。
- 不放声音组件。
