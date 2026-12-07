---
name: glass-product-kit
description: 「玻璃质感产品」Remotion 3D 组件库的接口：玻璃影棚舞台、灯条和光扫、玻璃 / 磨砂 / 金属 / 导光材质和光脉冲、地面焦散和声波环、爆炸视图、原创道具、片名、引题、磨砂玻璃字幕。
---

# 玻璃质感产品组件库（glass-product）

统一从 `../../kit/glass-product` 导入。单位：3D 里是**毫米**，2D 尺寸是 **1080 短边下的 px**（组件按 `短边/1080` 自动缩放，横竖屏通用）。时间都是**秒**。

## 1. 一个镜头的标准写法

```tsx
import React from "react";
import * as THREE from "three";
import {
  GlassShot, GlassStage, GlassCaptions, useGlassWorld, makeLensPod, poseAlong, glowAt, setPulses,
  syncopatedKicks, useShotTime, eio, ss, seg, lerp, during, BlackFade,
} from "../../kit/glass-product";
import { captionsOf } from "../../slate/captions";

const KICKS = syncopatedKicks(2, 2);           // 鼓点：从 2 s 起两小节（模块顶层的常量，不要每帧变）

const Shot: React.FC = () => {
  const T = useShotTime();                      // T.t 秒、T.f 帧、T.dur 镜头总秒数、T.fps
  const t = T.t;
  // ① 场景只建一次：产品在这里 new、加进 scene
  const w = useGlassWorld((scene) => {
    const pod = makeLensPod(1);
    scene.add(pod.root);
    return { pod };
  });
  const { pod } = w.objs;
  // ② 每帧从头摆姿态、调材质（纯函数，不累加）
  const p = new THREE.Vector3(0, 18, 0);
  poseAlong(pod.root, p, [0.1, 1, 0.4], 0.3 + t * 0.1);
  const g = glowAt(t, t < 2 ? "idle" : "beat", KICKS);
  setPulses(pod.ring, g.ring, g.ringBase);
  setPulses(pod.spiral, g.line, g.lineBase);
  pod.glow.intensity = g.pointLight;
  const s = during(t, 0.4, 1.6);                // 光扫 0.4～1.6 s
  const u = eio(seg(t, 0, T.dur));              // 整镜慢推
  // ③ 这一帧的相机、布光、地面、景深、辉光
  return (
    <GlassShot>
      <GlassStage
        world={w}
        view={{
          camera: { pos: p.clone().add(new THREE.Vector3(lerp(12, 8, u), 14, lerp(66, 56, u))), look: p, fov: 28 },
          light: { sweep: s != null ? { x: lerp(-1, 1, s), I: 6 * Math.sin(s * Math.PI) } : null, accentCard: { I: g.flash * 0.9 }, bg: 0.3 },
          floor: { time: t * 0.6, caustics: [{ x: p.x, z: p.z, r: 10 + (p.y + 15) * 0.3, I: 0.6 * (0.35 + g.flash * 0.5) }] },
          dof: { focus: p, aper: 300 },
          bloom: 0.2 + g.flash * 0.05,
        }}
      />
      <GlassCaptions lines={captionsOf("01")} />
      <BlackFade opacity={1 - ss(seg(t, 0.1, 0.5))} />
    </GlassShot>
  );
};
export default Shot;
```

**图层顺序固定**：`GlassShot` 的第一个子元素必须是 `GlassStage`（暗角自动插在它上面）→ 片名 / 引题 → `GlassCaptions` → `BlackFade`（最上）。

## 2. 组件和函数

### 舞台
| 名字 | 类型 / 用法 |
|---|---|
| `useGlassWorld(build, accent?)` | `build: (scene: THREE.Scene, studio: Studio) => T`，只调一次；返回 `{ scene, studio, camera, objs: T }`。`accent: [string, string]` 换地面焦散 / 声波环的强调色 |
| `GlassStage` | `{ world, view: GlassView, ssaa?: number /*默认 2*/ }`。全屏 3D 画布，自己接管渲染：布光 → 每帧烘环境贴图 → 地面反射 → 景深 → 辉光 → Neutral 色调映射 |
| `GlassView` | `{ camera: { pos, look, fov? }, light?: StudioLight, floor?: StudioFloor, dof?: { focus: 点或距离mm, aper: number } \| null, bloom?: number, exposure?: number }`；`pos/look` 是 `[x,y,z]` 或 `THREE.Vector3` |
| `StudioLight` | `{ strips?: { left?, right?, top?, front?, back?, key? }（原强度的倍数；不写 = 1，key 不写 = 0）, sweep?: { x: -1～1, I, tilt?, y? } \| null, accentCard?: { I, color? }, topBox?: { I, at: [x,y,z] }, bg?: 0～1.1 }` |
| `StudioFloor` | `{ y?: 默认 -15, reflect?: 默认 .32, spot?: 0～.06, caustics?: Caustic[]（≤3）, waves?: Wave[]（≤12）, time?: 秒×.6, hidden?: boolean }`；`Caustic/Wave = { x, z, r, I }` |
| `wavesAt(t, kicks, centers)` | 鼓点 → 声波环数组（每个鼓点 2.2 s 内从每个中心外扩） |

常用布光：开场黑场 `strips: { left: .07, right: .07, top: .03, front: 0, back: .12 }`（随第一道光扫慢慢升到这个值）、`bg: 0`；爆炸视图 `strips: { left: 1.4, right: 1.4, top: 1.5, front: .6, back: 1.6, key: 1.3 }`、`topBox: { I: 5～9, at: 产品中心 }`、`bg: .9`；片尾 `strips: { back: 2.6, left: 1.3, right: 1.3, front: 0, top: 1.5 }`、`bg: 1.1`、`bloom: .3`。

### 材质（`three` 材质，可以直接给素材库模型换上）
| 名字 | 说明 |
|---|---|
| `glass(o?)` | 透明玻璃 `MeshPhysicalMaterial`（参数见说明书第 2 节，`o` 覆盖任意参数，常改 `thickness`、`dispersion`） |
| `frosted(o?)` | 磨砂玻璃 |
| `frostToClear(mat, k)` | 磨砂 → 透明（k 0～1，每帧调） |
| `metal(color, roughness, o?)` | 金属（roughness ≥ .14） |
| `silicone(o?)` | 乳白软质（耳塞、按钮） |
| `pcbMat()` / `brushedTex()` / `pcbTex()` | 电路板材质、同心拉丝粗糙度贴图、电路板贴图 |
| `guideMat(wrap, accent?)` | 导光材质：`wrap=true` 环形（首尾相接），`false` 直线 / 螺旋（uv.x 从 0 流到 1） |
| `setPulses(mat, pulses, base?)` | 写这一帧的光脉冲（≤8 个 `Pulse = { p, w, a, h }`）和底亮 |
| `setGuideAccent(mat, a, b)` | 换导光的强调色族 |

### 光和动作
| 名字 | 说明 |
|---|---|
| `glowAt(t, mode, kicks, phase?)` | `mode: "off" \| "idle" \| "beat" \| "cruise"`，返回 `{ ring, line, ringBase, lineBase, flash, pointLight }`：分别喂给环形导光、直线导光、内部点光；`flash` 驱动 `accentCard.I`（×0.9）、`bloom`（+×0.05）、焦散亮度 |
| `syncopatedKicks(start, bars, pattern?)` | 切分鼓点 `Kick[] = { t, big? }[]` |
| `explodeCurve(t, { start, open?: 3, snap, drift?: .03 })` | 爆炸进度 0～1：飘开 → 悬停 → 0.25 s 合拢在 `snap` |
| `explodeParts(parts, e, spin?)` | 按进度摆零件（`spin` 一般给 `t × 1.4`） |
| `snapShake(t, snap, fps, amp?)` | 合拢微震 `[dx, dy]`（mm），加到相机位置上 |
| `poseAlong(obj, pos, dir, roll?)` | 放在 `pos`，本地 +Y 指向 `dir`，再绕自身轴转 `roll`（rad） |
| `seg / eio / eo / ei / ss / lerp / clamp / during / hash / beat / bar` | 时间工具；`during(t, a, b)` 区间外返回 `null`（光扫用） |
| `useShotTime()` | `{ f, fps, t, dur }` |
| `fitDistance(size, fill?: .45, fov?: 28)` | 让高 `size` mm 的主体占画面高度 `fill` 的相机距离（mm） |

### 道具（原创、虚构）
| 名字 | 说明 |
|---|---|
| `makeLensPod(side?, accent?)` | 透镜舱（直径 20 mm 的无柄透镜形玻璃声学件）。返回 `{ root, body, parts, ring, spiral, glow }`。本地 +Y = 玻璃穹顶正面；爆炸约 ±40 mm |
| `makePebbleCase()` | 鹅卵石盒（66×54 mm）。返回 `{ root, lid, hinge, setGlow, edge, cradles, floorY }`；开盖 `lid.rotation.x = -LID_OPEN`（1.72） |
| `makeGlassCell(accent?)` | 玻璃电芯（直径 24、高 60 mm 透明圆柱，内有盘绕导光线圈）。返回 `{ root, parts, coil, glow }`；`coil` 是直线导光（从下往上流），爆炸时两个端盖上下飞开 |
| `lathe / smoothProfile / ellArc` | 做新产品用的旋转体工具 |
| `ExplodePart` | `{ g, y, off, rot }`：自己做的产品照这个结构登记零件，就能用 `explodeParts` |

### 2D 层
| 名字 | 参数 |
|---|---|
| `GlassShot` | `{ children, vignette?: 0.3 }` 黑底 + 字体 + 暗角 |
| `GlassTitle` | `{ text, y?: .23, size?: 124, weight?: 200, tracking?: size×.48, opacity?, glint?: 0～1 \| null, color? }` |
| `GlassKicker` | `{ text, y, size?: 19, tracking?: 9, weight?: 400, opacity?, color? }`（也用来写口号：size 36、weight 300） |
| `GlassCaptions` | `{ lines: { text, from, to }[]（秒）, accent? }`，直接传 `captionsOf("NN")` |
| `GlassCredits` | `{ line1, line2?, opacity }` 片尾署名区（底部渐变 + 细线 + 两行小字） |
| `BlackFade` | `{ opacity }` 黑场 |
| `fadeEnv(t, from, to?, fadeIn?: .6, fadeOut?: .5)` | 字的淡入淡出包络 |
| `useUnit()` | `{ u, width, height, portrait }` |
| `GP` / `ACCENTS` / `FONT` / `BEAT_GRID` | 颜色、强调色族、字体、节拍 |

## 3. 取景参考（mm，产品直径约 20 mm 时）

先用 `fitDistance` 定距离：全景 / 正面 fill 0.4～0.55，微距 0.9～1.3，然后再做慢推慢环绕（距离变化 10%～15%）。

- 微距：相机离产品 25～40 mm、`fov` 30、`dof.aper` 700～900；
- 正面英雄：距离 55～65 mm、`fov` 28、`aper` 300；
- 爆炸视图：距离 60～90 mm、`fov` 34，轴和视线约 40°（`dir` 偏离视线 0.7 rad、上扬 0.2～0.4），`aper` 70；
- 一对 / 全景：距离 110～130 mm、`aper` 200；带盒子的全景 200～250 mm、`fov` 27、`aper` 160；
- 俯拍地面焦散：相机在 (0, 150, 70)，看 (0, -8, 0)，`fov` 34。

产品大小不同时按比例缩放这些距离。
