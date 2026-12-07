# 纸雕灯影 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/paper-lantern/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图。

## 每镜怎么拼

- 每镜一个组件，用 `<LightBox>` 包住所有画面组件（一镜一个），字幕 `<LanternCaptions>` 放在 `LightBox` **外面**（不受景深、调色影响）。
- 组件从 `../../kit/paper-lantern` 引入：`import { … } from "../../kit/paper-lantern";`。
- **不放任何声音组件。**
- 层的顺序不用手动排：每个 `<Sheet>` 按自己的 `z`（深度，米，负值更远）自动排前后。标准深度常量在 `DEPTH`（`sky → moon → back → far → mid → story → water → near → front → hang`）。
- 一镜的典型骨架：
  1. `LightBox`（舞台：相机、背光点、整体调色）
  2. `SkyPanel` / `Moon`（天幕，`z=DEPTH.sky/moon`，夜景才放）
  3. 若干 `Sheet`（远→近：`far` 远山、`story` 主体建筑/人物层、`front` 近景草木），每层自己的 `draw` 用 `Pen`（Canvas2D 风格）画纸雕轮廓
  4. 发光细节：`Sheet` 的 `glow`/`glowDraw`（窗、灯笼、字）、`Burst`/`Rays`（涌光）、`LightArcs`
  5. `PaperTitle`（纸字片名，可带 `seal`）
  6. `LanternCaptions`（字幕，`LightBox` 外）
- 坐标单位是**米**（y 向上），时间 t 秒；角度弧度（只有 `cam.fov` 用度）。开灯/熄灯节奏用 `lampOn(t, t0, speed)` / `lampOff(t, t0, d)` 统一驱动一镜里所有层的亮度，不要分别手写淡入淡出。

```tsx
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  LightBox, Sheet, SkyPanel, Moon, PaperTitle, LanternCaptions, lampOn,
  LADDERS, TRANS, DEPTH, karst, jiangnanHouse, eio, lerp, clamp,
} from "../../kit/paper-lantern";
import { captionsOf } from "../../slate/captions";

const C = LADDERS.night;

export default function S01() {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps, dur = durationInFrames / fps;
  const L = lampOn(t, 0, 1.4);
  const u = eio(clamp(t / dur));
  return (
    <>
      <LightBox cam={{ x: 0, y: 0, z: lerp(0.56, 0.5, u), tz: -0.07 }} light={[0.08, 0.07]} lightCol={C.light}
        lit={L.lit} keyLight={L.key} amb={L.amb}>
        <SkyPanel stops={C.sky} stars={200} gain={L.sky} />
        <Moon x={0.08} y={0.07} r={0.035} k={L.moon} />
        <Sheet z={DEPTH.far} trans={TRANS.far} lit={L.layer(0)} draw={(x) => { x.fillStyle = C.far; karst(x, { x0: -0.28, x1: 0.28, base: -0.03, peaks: [[-0.15, 0.06, 0.03]] }); }} />
        <PaperTitle lines={["灯下", "团圆"]} x={0.16} y={0.1} z={-0.1} t={t} at={[3.0, 3.5]} />
      </LightBox>
      <LanternCaptions lines={captionsOf("01")} />
    </>
  );
}
```

## 风格规则 → 组件

### 纸、光和层次

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 多层纸雕前后叠放，六到九层 | 多个 `<Sheet z={DEPTH.xxx}>`，`DEPTH` 常量已给好标准档位 |
| 后层亮而冷、前层近黑，明暗分层次 | `Sheet.trans`（透光率，`TRANS` 常量：`back .9 → front .05`，越靠后透光越多） |
| 暖光透纸，镂空窗户亮起发光 | `Sheet.glow` + `glowDraw`（窗洞、字、灯笼用白画亮、黑遮住） |
| 层层投下柔和阴影 | `LightBox.shadow`（默认开，`dy/blur/alpha`） |
| 可拉出盒外看到桌上的实物灯 | `<RoomBox>`（放在 `LightBox` 里，暗房 + 木桌 + 灯盒框 + 溢光），配合 `cam.z` 拉远 |

### 色调和场景库

| 风格规则 | 实现 |
|---|---|
| 场景整体色调（夜景/室内/城市/沙漠/冬景） | `LADDERS.night / interior / city / desert / winter`，每套给齐 `sky/back/far/mid/story/near/front/water/light/window` 等色 |
| 现成母题（山、民居、灯笼、人物剪影、室内道具） | `art.ts`/`people.ts`/`props.ts`：`karst`、`jiangnanHouse`、`pavilion`、`lantern`、`elderStand/elderSit/youthStand/youthSit/childStand` 等剪影人物、`roundWindow`、`steamers` 等道具 |

### 动作和相机

| 风格规则 | 实现 |
|---|---|
| 开灯/熄灯节奏统一驱动全镜 | `lampOn(t, t0, speed)` / `lampOff(t, t0, d)`，返回的 `lit/key/amb/layer(i)/windows/lanterns` 分别喂给对应组件 |
| 推近/横移 | `LightBox.cam` 随 t 变化（`lerp` + `eio`），不要用 CSS transform |
| 虚化、景深 | `LightBox.focusZ` + `aper`，对焦面放在主体所在的 `z` |
| 手持微动 | `LightBox.hand`（默认 0.0006 米），锁死相机传 0 |

### 点睛和转场

| 风格规则 | 实现 |
|---|---|
| 片名纸字一列列长出，可配印章 | `PaperTitle`（`vertical` 竖排，`seal={{text, at}}`） |
| 近景祥云幕开合 / 圆形打开 | `CloudCurtain`（`close` 0→1）/ `Iris`（包在 `LightBox` 外面） |
| 窗口射向灯源的虚线光弧 | `LightArcs` |
| 字幕 | `LanternCaptions`（放在 `LightBox` 外，不受调色/景深影响） |

## 不要用 / 常见坑

- 不要在 `draw`/`glowDraw` 回调外自己叠半透明纸模拟"纸的消失"：`opacity` 只用于纸整体出现/消失，半透明纸看起来不像实物。
- 不要用 `Math.random`：随机一律用 `mulberry(seed)` / `rng(seed)` / `vnoise(x)`，保证逐帧形状不跳变。
- 层间前后顺序交给 `z`，不要手动给 `Sheet` 排 DOM 顺序凑视觉层次。
- `LanternCaptions` 和 `PaperTitle` 都不放在 `LightBox` 内部（会被景深/调色影响）。
- 不放声音组件。
