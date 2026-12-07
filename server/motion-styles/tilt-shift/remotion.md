# 移轴微缩 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。这里只讲：用组件库里的哪个组件实现哪条规则、每镜怎么拼、import 路径、哪些不要用、示范镜头在哪。

## 0. 动手前

- 先读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（工程结构、按帧驱动、3D 写法、字幕）。
- 组件库在 `kit/`，做片时在 `src/kit/tilt-shift/`。镜头里：`import { … } from "../../kit/tilt-shift";`
- **组件清单、参数和标准写法在 `kit/SKILL.md`，写镜头前读完。**
- 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法（时间窗、步进、清晰带跟随、俯冲），不要照搬故事、招牌字和鸭子。
- 本画风**没有图片素材**，`kit-public/` 为空：小城、车流、行人全是 `buildTown()` 程序化生成的写实几何（立面/屋顶/车辆按参数拼），不是真实城市照片或卫星图。
- 3D 画风，在显卡上渲染。每镜一个 `<TiltShiftStage>`；`buildTown()`、`makeLanes()`、`simulate()` 放进 `useMemo` 只算一次（同一个种子 = 同一座城）。

## 1. 每镜怎么拼

图层顺序固定：`<TiltShiftStage>`（3D：相机、太阳、移轴后期）里放 `Town`/`Fleet`/`People`/`Train` → 2D 层（`TimeLapseClock`/`SignCaption`/`SignTag`/`EndSign`，放 `Hud.tsx` 组件）。

```tsx
import React, { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { TiltShiftStage, Town, Fleet, People, buildTown, makeLanes, simulate, sampleSim, carsFromSim,
  sidewalkPeople, crowdPeople, makeTimeLapse, constRate, sunElevAt, clockOf, oblique, lerp, seg, eio,
  TimeLapseClock, SignCaption, captionAt } from "../../kit/tilt-shift";
import { captionsOf } from "../../slate/captions";

export default function S01() {
  const frame = useCurrentFrame(), { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps, dur = durationInFrames / fps;
  const town = useMemo(() => buildTown({ seed: 7 }), []);
  const lanes = useMemo(() => makeLanes(town), [town]);
  const TL = useMemo(() => makeTimeLapse({ dur, clock0: clockOf("07:12"), rate: constRate(24) }), [dur]);
  const IX = { X: -90, Z: 60 };
  const signals = useMemo(() => ({ C: 96, off: TL.clockAt(1.0), hero: IX }), [TL]);
  const sim = useMemo(() => simulate(lanes, { t0: TL.clockAt(0), t1: TL.clockAt(dur), density: 0.11, signals, seed: 5 }), [lanes, TL]);
  const clock = TL.clockAt(TL.stepT(t));
  const look: [number, number, number] = [IX.X + 3, 0, IX.Z + 3];
  const cam = oblique(look, 160 * lerp(1.06, 0.94, eio(seg(t, 0, dur))), 52, -34, 27);
  return (
    <AbsoluteFill>
      <TiltShiftStage cam={cam} elev={sunElevAt(clock)} sunAz={140} aper={7000}>
        <Town town={town} signals={signals} clock={clock} />
        <Fleet cars={carsFromSim(sampleSim(sim, clock), [IX.X, IX.Z, 400])} />
        <People people={[...sidewalkPeople(town, clock, [IX.X, IX.Z, 160]), ...crowdPeople(town, IX.X, IX.Z, clock, 96, signals.off)]} />
      </TiltShiftStage>
      <TimeLapseClock clock={clock} rate={TL.rate(t)} />
      <SignCaption text={captionAt(captionsOf("01"), t)} />
    </AbsoluteFill>
  );
}
```

- 世界（车、人、灯、太阳）按时钟**低频步进**（`TL.stepT(t)`），镜头相机**每帧平滑**（用原始 `t`）——这是本画风的灵魂，不要反过来。
- 一镜里切两个时间窗时，按 `t < CUT` 分支，各用自己的 `makeTimeLapse` 和机位，但 `<TiltShiftStage>` 和 `town` 不变（见 demo/D1）。

## 2. 风格规则 → 组件

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 永远在高处、斜俯或正上方 | `oblique(look, dist, pitch?, az?, fov?)`（45～55° 俯角、离主体 110～200 m）、`topDown(look, h, yaw?, fov?)`；演员特写才下到地面 |
| 移轴清晰带，带跟主体走 | `<TiltShiftStage band={{y?, w?, amp?, mix?, tilt?, pow?, follow?}}>`；`follow` 给世界坐标时 `y` 自动跟随（限制 0.25～0.75） |
| 高饱和晴天色、干净蓝影 | `<TiltShiftStage grade={{sat, contrast, warm, vignette, expo, lift, bloom, fade}}>`（默认饱和 ×1.55、对比 +0.42、暗角 0.3） |
| 延时跳帧，镜头平滑 | `makeTimeLapse({dur, clock0, rate})` → `rate(t)`/`stepT(t)`/`clockAt(t)`；倍率 `constRate`/`rampRate`/`keyRate`；`stepHz(r)` |
| 侧光不要顺光，每镜单独配太阳方位 | `sunAz`（太阳方位，默认 140）与机位方位 `180 − az` 相差 ±60～110°；`elev={sunElevAt(clock)}` 跟清晨时钟走 |
| 写实小城：立面、屋顶、底商 | `buildTown(opts: {seed, av, st, mainAv, mainSt, special, rail, height})` → `TownData.{lots,blocks,trees,crossings,rail,avW,stW,ext,zTop}`；`<Town town signals? clock? />` |
| 车流、信号灯 | `makeLanes(town)`、`simulate(lanes, {t0,t1,density,signals,seed?})`、`sampleSim`/`carS`/`laneXZ`/`laneYaw`、`lightState(sg,X,Z,ns,clock)` |
| 车、人、电车 | `<Fleet cars={CarPut[]} />`（`carsFromSim`/`parkedCars`）、`<People people={Person[]} />`（`sidewalkPeople`/`crowdPeople`）、`<Train head z cars? dir? />` |
| 车灯轨迹（夜景长曝光） | `<Trails ribbons={Ribbon[]} />`、`simTrails(sim, clock, shutter, I, w?, near?)`（白天不要） |
| 城市自己的语言写字 | `<NeonSign lines lit position rotY? h? colors? />`（屋顶招牌）、`<SignTag text from to y? />`、`<TimeLapseClock>`、`<SignCaption>`、`<EndSign>` |
| 近景演员 | `<Duck x z y? yaw? adult? hop? hopH? walk? />` 之类的近景道具，按真实大 20%～30% |
| 移轴后期 CoC 混合 | `aper`（物理景深强度）、`focus`、`maxCoc`；取值表见 kit/SKILL.md 第 2 节（高位全景 w 0.055～0.06、俯冲中 w 0.06→0.035） |

## 3. 不要用

- 不要让世界状态每帧变化——车、人、灯、太阳必须走 `TL.stepT(t)` 的低频步进，否则延时质感消失。
- 不要用顺光或太阳在相机正背后（< 40° 差）——阴影会躲在楼后或逆光发灰，参考 kit/SKILL.md 给的三组旧版取值。
- 不要出现真实地标、品牌、logo，或 UI 式游戏界面。
- 06:00～06:45 的黎明色偏暗偏暖，只适合片头/夜景/长曝光光轨；明亮晴天模型感要 07:00（太阳 ≥10°）以后。

## 跨镜转场

本画风的 kit 没有自带转场演示组件，跨镜转场用平台通用转场。镜头组件不要自己做淡入淡出；`SignCaption` 常驻框只换字，不要另加字幕。
