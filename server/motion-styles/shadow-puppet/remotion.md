# 皮影戏 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/shadow-puppet/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图。示范镜头里没放字幕，做片时每镜都要放。

## 每镜怎么拼

- 每镜一个组件，用 `<PuppetShot>` 包住，内部放一个 `<ShadowScreen>`（幕布合成），字幕 `<PlacardCaptions>` 放最上层。
- 组件从 `../../kit/shadow-puppet` 引入：`import { … } from "../../kit/shadow-puppet";`。
- **不放任何声音组件。**
- 坐标是**幕布坐标**（1 单位 = 1080 高画面的 1 像素，横屏布 0,0～1920,1080，竖屏 0,0～1080,1920），镜头用 `Cam3 = [cx, cy, zoom]`（zoom 1 = 布正好铺满画面），推近时用 `clampCam` 防止露黑边。
- `ShadowScreen` 的 `draw` 回调画**透射率画布**（起白，皮件 `multiply` 叠色，决定透光/染色）；`front` 回调画**前景层**（透明起 `source-over`：戏台框、观众、立柱）。两层分工不要混。
- 刻皮很慢，`piece(box, draw)` 一定要在模块级缓存（`let P = null; const get = () => P ??= piece(...)`），不要在 `draw` 回调里每帧重新刻。
- 图层顺序固定：`PuppetShot` → `ShadowScreen`（`draw` → `front` → 后期：曝光/辉光/暗角/布纹）→ `PlacardCaptions`（最上层）。

```tsx
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  PuppetShot, ShadowScreen, PlacardCaptions, Lamp, Cam3, drawLand, drawSun,
  place, flicker, lampFlare, onCloth, lerp, E, clampCam,
} from "../../kit/shadow-puppet";
import { captionsOf } from "../../slate/captions";

export default function Shot() {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const lamps: Lamp[] = [[1450, 180, flicker(t, 0), 0.95], [700, 160, lampFlare(t, 1.2) * flicker(t, 1), 0.95]];
  const cam = clampCam([960, 560, lerp(0.8, 1.0, E(t, 0, 2.5))] as Cam3, width, height);
  return (
    <PuppetShot>
      <ShadowScreen
        cam={cam} lamps={lamps}
        draw={(g, C, ctx) => {
          drawLand(g, C, { t });
          const L = onCloth(ctx.t, 1.2);
          drawSun(g, place(C, 700, 170, 0.95 * L.scale), { blur: L.blur * ctx.k, alpha: L.alpha });
        }}
        front={() => {}}
      />
      <PlacardCaptions lines={captionsOf("01")} seal="说" />
    </PuppetShot>
  );
}
```

## 风格规则 → 组件

### 皮件和光

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 镂空如蕾丝的染色兽皮偶 | `carve.ts`：`piece(box, draw)` 定义一片皮，`fill`（染色）、`cut`（镂空）、`ink`（深色刻线，每块都要）、`within`（限定纹样范围） |
| 颜色靠透光呈现，镂空处最亮 | 皮件画在 `ShadowScreen.draw`（透射率画布，起白，`drawPiece` 已自带 `multiply`），不要画在 `front` |
| 民间纹样（鳞甲、锦纹、云头、联珠、梅花孔、水波缝、回纹、山纹） | `carve.ts` 纹样函数：`scales`/`scalesOpen`、`lattice`、`cloud`、`beads`/`beadLine`、`plum`、`waves`、`meander`、`strata` |
| 关节铆钉和操纵杆清晰可见 | `rivet(g, x, y, r)`（画在透射率画布，像素坐标）、`drawRods(g, pts, ends, blur, alpha)` |
| 灯焰闪烁，偶人微颤、配件摆动 | `flicker(t, k)`（各灯独立闪烁）、`tremor(t, tens, seed)`（手颤叠到姿势上）、`makeSwing(drive, dur)`（翎子/腿的预模拟惯性摆） |

### 戏台和幕后

| 风格规则 | 实现 |
|---|---|
| 油灯从背后照亮白布幕 | `ShadowScreen.lamps`（`Lamp = [x, y, I, core?]`，最多 10 盏），`exposureFor(lamps)` 自动算曝光 |
| 戏台框、观众剪影 | `front` 回调里 `drawFrame`（黑红漆戏台框）、`drawAudience`（前排观众后脑剪影） |
| 走到幕后视角（镜像） | `ShadowScreen mirror`（`C[0]` 变负，皮件画法不变），`front` 里画暗场 + `silhouette`（握灯/握杆的手剪影） |
| 点灯/熄灯过程 | `lampFlare(t, tOn, dur, over)`（带过冲）、`matchGlow`（点灯前划火柴微光）、`lampSnuff`（熄灯快闪） |

### 角色和场景母题

| 风格规则 | 实现 |
|---|---|
| 关节偶的姿势切换 | `puppet.ts` 示范角色 `drawArcher` + `ARCHER_POSES`（`rest/stride/liang/draw/spare`），自己做角色照它的结构（每片一个 `piece`，父子矩阵 `mul(T, R)`，关节铆钉） |
| 大地、山、太阳、金乌 | `scenery.ts` 的 `drawLand(g, C, st)`（`st.burn/flames/river/canopy` 控制燃烧/河流/树冠状态）、`suns.ts` 的 `drawSun`（带金乌）/`drawCrow` |
| 说书人题板字幕 | `PlacardCaptions`（`seal` 给题板印章字） |

## 不要用 / 常见坑

- 不要把皮件画进 `front`：`front` 是不透光前景（source-over），皮件必须在 `draw`（透射率画布，multiply）才会呈现"透光染色"的效果。
- `piece()` 刻皮一定要缓存，绝不能放进每帧都跑的 `draw` 回调里现刻。
- 随机一律用 `mulberry` / `hash` / `vnoise`（带种子），不要用 `Math.random`。
- 推镜头只改 `Cam3` 的 `zoom`，并用 `clampCam` 夹住，不要用 CSS transform 缩放画面。
- 不放声音组件。
