# 浮世绘 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/ukiyoe/`。
   - 素材在 `kit-public/ukiyoe/`（`paper`/`fiber`/`grain`/`baren`/`baren-paper`/`speck`/`reveal`，和纸纹理、木纹、擦痕、斑点贴图，做片时放 `public/ukiyoe/`），由 `Block`/`Sheet` 自动引用，不要自己拼贴图路径。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图。

## 每镜怎么拼

- 每镜一个组件，用 `<PrintShot screen={<PrintCaptions .../>}>` 包住，内部 `<Sheet>` 是一张版画（画框裁切 + 墨线边框 + 纸纤维）。
- 组件从 `../../kit/ukiyoe` 引入：`import { … } from "../../kit/ukiyoe";`。
- **不放任何声音组件、不用 CSS 动画**，随机都用 `mulberry(种子)`。
- 坐标是设计单位，短边 = 1080（横屏 1920×1080，竖屏 1080×1920），`useSheet()` 取 `{W, H, FR, unit, portrait}`，`FR` 是画框位置。时间一律秒：`t = frame / fps`；人物/自然用 `q8(t)`（8 格/秒）、雨/浪爪用 `q12(t)`（12 格/秒），相机用连续的 t。
- 图层顺序固定：`PrintShot` → `Mount`（有手卷时）→ `Sheet`（children：色版 `g1`/`g3`/`g2` 按需要的前后，墨线版 `g0` 放最后；`top`：题签/印章/片名签；`breakout`：冲出上边框的东西）→ `screen`：`PrintCaptions`、`WashToPaper`。
- 自己写的 `<linearGradient id>`/`<clipPath id>` 要加镜头前缀（如 `s03sky`），避免跨镜重名冲突。

```tsx
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  PrintShot, Sheet, Block, Bokashi, Mountain, Traveler, Cartouche, PrintCaptions,
  PAL, REVEAL_SEC, clamp, q8, useSheet,
} from "../../kit/ukiyoe";
import { captionsOf } from "../../slate/captions";

export default function Shot() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { W, H } = useSheet();
  const t = frame / fps, tq = q8(t);
  const rev = (start: number) => clamp((t - start) / REVEAL_SEC);
  return (
    <PrintShot screen={<PrintCaptions captions={captionsOf("01")} />}>
      <Sheet border={rev(0.2)} top={<Cartouche cx={W - 120} y0={74} title="一 渡口" series="四季" p={clamp((t - 3) / 0.35)} />}>
        <Block g={1} reveal={rev(0.6)} grain={0.12} seed={1}>
          <Bokashi x0={0} y0={38} x1={W} y1={380} color={PAL.prus} a0={0.92} a1={0} />
          <Mountain cx={W * 0.3} by={560} w={300} h={150} body={PAL.prusL} snow={PAL.white} />
        </Block>
        <Block g={3} reveal={rev(1.4)} seed={3}>
          <Traveler x={W * 0.55} y={820} s={120} mode="walk" ph={tq * 1.05} t={tq} />
        </Block>
        <Block g={0} reveal={rev(0.2)} seed={4}>
          <Mountain cx={W * 0.3} by={560} w={300} h={150} lines lw={2} snowLine={PAL.sumi} />
        </Block>
      </Sheet>
    </PrintShot>
  );
}
```

## 风格规则 → 组件

### 分版印刷和纸

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 分版平涂的色块，黑色主线最后画 | `Block({g: 0|1|2|3, ...})`，`g=0` 墨线版放最后；同一道具的色和线分两次画（色在色版 `Block`、线在墨线版 `Block`），这样套色才能错位对位 |
| 各色分版印刷，略微错位露出纸色 | `Block.reg`（套色错位，默认 `REG[g]`） |
| 大面积色块带木纹和刷印痕迹 | `Block.grain`（木纹）/`baren`（擦痕）/`speck`（斑点），默认色版和墨线版的值不同，照 kit 默认走 |
| 和纸纹理 | `Sheet` 自动铺纸纤维纹理；镜像用 `Sheet.flip` |
| 天空水面用手擦晕染渐变 | `Bokashi({x0,y0,x1,y1,color,a0,a1})`：天空 `y0=38,y1≈360,a0 0.92→a1 0`；地平线回光 `a0 0→a1 0.35~0.8` |
| 淡色雾带（霞带） | `Kasumi`（两端圆头、淡出，h 13～46） |

### 构图母题

| 风格规则 | 实现 |
|---|---|
| 山、松、岩、水面、雨、雁、浪 | `Mountain`（墨线版传 `lines`，色版传 `body/grad/shade/snow`）、`Pine`（色版 `lines={false}`，墨线版 `fills={false}`）、`Rock`、`Sea`/`WaveWall`/`Claw`（涌浪、立浪、浪爪分形）、`Rain`、`Goose`/`Geese` |
| 旅人 | `Traveler({x,y,s,mode,ph,t})`（`mode: walk/stand/back`，脚底坐标，`flip` 朝右） |
| 竖排题签、印章、片名签 | `Cartouche`（竖题签 + 可选 `seal`）、`Seal`（朱印，单独用）、`TitleSlip`（横片名签）、`VText`（竖排文字） |
| 字幕 | `PrintCaptions`（题签式，`screen` 层，签条常驻只换字） |

### 相机和转场

| 风格规则 | 实现 |
|---|---|
| 镜头如展开手卷 | `Mount`（手卷裱纸）+ `sheetX(i, W)`/`sheetCam(i, W, H)` 定位第 i 张纸，`handscroll(t, from, to, t0, t1, W, H)` 做平移（0.6～1.0 秒） |
| 极慢推近 | `slowPush(t, t0, t1, base, dx, dy, zEnd)`，或 `camTrack(t, [[秒, Cam], …])` 关键帧 |
| 收尾洗回白纸 | `WashToPaper({p})`，放在 `screen` 层 |

## 不要用 / 常见坑

- 不要把同一道具的颜色和墨线画在同一个 `Block`：必须分到色版（`g=1/2/3`）和墨线版（`g=0`）两次画，否则 `reg` 套色错位效果出不来。
- `Bokashi`/`Kasumi` 等晕染效果不要叠加太厚——天空渐变 `a0` 已经给了合理默认值，照抄就行，不要为了"更浓"而手动加大。
- 关键动作至少停 1 秒（印刷显现 `REVEAL_SEC=0.34`、版间隔 0.4～0.65，节奏偏慢，不要压缩）。
- 不放声音组件、不用 CSS 动画。
