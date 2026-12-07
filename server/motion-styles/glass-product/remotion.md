# 玻璃质感产品 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。这里只讲：用组件库里的哪个组件实现哪条规则、每镜怎么拼、import 路径、哪些不要用、示范镜头在哪。

## 0. 动手前

- 先读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法），特别是"3D 只在 3D 画风里用"那条。
- 组件库源码在 `kit/`，做片时在 `src/kit/glass-product/`。镜头里：`import { … } from "../../kit/glass-product";`
- **组件清单、参数和标准写法在 `kit/SKILL.md`，写镜头前读完。**
- 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬产品和机位：D1 微距、D2 爆炸视图、D3 片尾片名。
- 本画风**没有图片素材**，`kit-public/` 为空：产品永远是虚构的几何体（透镜舱 `makeLensPod`、鹅卵石盒 `makePebbleCase`、玻璃电芯 `makeGlassCell`），自己加新产品也用 `lathe`/`smoothProfile`/`ellArc` 这类几何工具现造，不贴用户的产品照片。

## 1. 每镜怎么拼

图层顺序固定：`GlassShot`（黑底 + 字体 + 暗角）→ `GlassStage`（唯一的 3D 画布：舞台光、材质、地面焦散、景深、辉光）→ 2D 文字层（`GlassTitle`/`GlassKicker`）→ `GlassCaptions` → `BlackFade`（最上层）。

```tsx
import React from "react";
import * as THREE from "three";
import {
  GlassShot, GlassStage, GlassCaptions, useGlassWorld, makeLensPod, poseAlong, glowAt, setPulses,
  syncopatedKicks, useShotTime, eio, ss, seg, lerp, during, BlackFade,
} from "../../kit/glass-product";
import { captionsOf } from "../../slate/captions";

const KICKS = syncopatedKicks(2, 2);

const Shot: React.FC = () => {
  const T = useShotTime();
  const w = useGlassWorld((scene) => { const pod = makeLensPod(1); scene.add(pod.root); return { pod }; });
  const { pod } = w.objs;
  const p = new THREE.Vector3(0, 18, 0);
  poseAlong(pod.root, p, [0.1, 1, 0.4], 0.3 + T.t * 0.1);
  const g = glowAt(T.t, T.t < 2 ? "idle" : "beat", KICKS);
  setPulses(pod.ring, g.ring, g.ringBase);
  return (
    <GlassShot>
      <GlassStage world={w} view={{ camera: { pos: [12, 14, 66], look: p, fov: 28 }, bloom: 0.2 + g.flash * 0.05 }} />
      <GlassCaptions lines={captionsOf("01")} />
      <BlackFade opacity={1 - ss(seg(T.t, 0.1, 0.5))} />
    </GlassShot>
  );
};
export default Shot;
```

- 场景只建一次（`useGlassWorld` 的 `build` 回调），每帧只改姿态/材质参数，不要每帧 `new` 几何体。
- 鼓点节奏用 `syncopatedKicks` 在模块顶层算好（常量），不要每帧重算；`glowAt` 按鼓点驱动环形/直线导光和内部点光。

## 2. 风格规则 → 组件

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 黑色无限影棚、发光灯条勾边 | `GlassStage` + `StudioLight`：`strips.{left,right,top,front,back,key}`、`sweep`（光扫，背后弧上 ±1.35 rad）、`accentCard`（闪光染色） |
| 不用 HDRI，自己烘环境贴图 | `useGlassWorld`/`GlassStage` 内部每帧烘环境贴图，不要自己加 `Environment`/HDRI |
| 透明/磨砂玻璃、金属、导光 | `glass(o?)`、`frosted(o?)`、`frostToClear(mat,k)`、`metal(color,roughness,o?)`、`silicone(o?)`、`guideMat(wrap,accent?)` |
| 内部光脉冲随鼓点流动 | `glowAt(t, mode, kicks)` → `setPulses(mat, pulses, base?)` 喂给导光材质；`mode: "off"\|"idle"\|"beat"\|"cruise"` |
| 地面焦散、声波环 | `StudioFloor.caustics`/`.waves`；`wavesAt(t, kicks, centers)` |
| 爆炸视图，拍点上合拢 | `explodeCurve(t, {start, open, snap, drift?})` → `explodeParts(parts, e, spin?)`；合拢微震用 `snapShake(t, snap, fps, amp?)` 加到相机位置上 |
| 唯一主角悬浮，慢而准、卡拍 | `poseAlong(obj, pos, dir, roll?)` 摆姿态；镜头推拉用 `fitDistance(size, fill?, fov?)` 先定距离再做 10%～15% 的慢推/环绕 |
| 原创道具 | `makeLensPod`、`makePebbleCase`、`makeGlassCell`；自造新产品用 `lathe`/`smoothProfile`/`ellArc`，零件登记成 `ExplodePart` 结构才能用 `explodeParts` |
| 极细宽字距片名、磨砂字幕条 | `GlassTitle`（200 字重、超宽字距）、`GlassKicker`（引题/口号）、`GlassCaptions`、`GlassCredits`（片尾署名） |
| 黑场转场 | `BlackFade` |

## 3. 取景参考

先用 `fitDistance` 定距离，再做慢推/环绕（距离变化 10%～15%）：微距相机离产品 25～40 mm（`fov` 30、`aper` 700～900）；正面英雄 55～65 mm（`fov` 28、`aper` 300）；爆炸视图 60～90 mm（`fov` 34、视线偏 0.7 rad、上扬 0.2～0.4 rad，`aper` 70）；一对/全景 110～130 mm（`aper` 200）；俯拍地面焦散相机在 (0,150,70) 看 (0,-8,0)、`fov` 34。产品大小不同按比例缩放。

## 4. 不要用

- 不要自己加 `Environment`/HDRI 贴图（窗户反光会在玻璃上印出乱条，`GlassStage` 已经用程序化灯条每帧烘环境）。
- 不要给产品套用户的真实照片或 2D 高光贴图；高光一律来自真实灯条反射。
- 磨砂玻璃内部的发光体只用冷白、偏暗，不要放彩色（会把整个壳染色）。
- 不要用 `Math.random`；确定性动效用 kit 自带的时间工具（`seg`/`eio`/`hash`/`beat`/`bar`）。

## 跨镜转场

本画风的 kit 没有自带的转场演示组件（`kit.json` 未声明 `transitions`），跨镜转场一律用平台通用转场（`fade`/`dipWhite`/`dipBlack` 等，见 formats.md）。镜头组件自己**不要**在结尾淡出/开头淡入，最后一帧要是完整画面。`GlassCaptions` 在最后一句说完后自己消失，不要另加常驻字幕。
