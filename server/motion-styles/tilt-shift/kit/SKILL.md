# 移轴微缩组件库 `tilt-shift`（接口）

镜头里 `import { … } from "../../kit/tilt-shift"`。画面只由帧决定：所有组件的参数都按 `useCurrentFrame()` 算好再传。单位：米、秒、度；画面尺寸按 1080p 写，组件自动按 `useVideoConfig()` 缩放。

## 镜头标准写法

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
  const town = useMemo(() => buildTown({ seed: 7 }), []);              // 全片用同一个种子 = 同一座城
  const lanes = useMemo(() => makeLanes(town), [town]);
  const TL = useMemo(() => makeTimeLapse({ dur, clock0: clockOf("07:12"), rate: constRate(24) }), [dur]);
  const IX = { X: -90, Z: 60 };                                         // 主角路口（必须是 town.opts.av × st 的交点）
  const signals = useMemo(() => ({ C: 96, off: TL.clockAt(1.0), hero: IX }), [TL]);   // 1.0 s 南北转绿
  const sim = useMemo(() => simulate(lanes, { t0: TL.clockAt(0), t1: TL.clockAt(dur), density: 0.11, signals, seed: 5 }), [lanes, TL]);
  const clock = TL.clockAt(TL.stepT(t));                               // 世界用步进后的时钟
  const look: [number, number, number] = [IX.X + 3, 0, IX.Z + 3];
  const cam = oblique(look, 160 * lerp(1.06, 0.94, eio(seg(t, 0, dur))), 52, -34, 27);  // 相机用原始 t，平滑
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

一镜里切两个时间窗：按 `t < CUT` 分支，两支各用自己的 `makeTimeLapse` 和机位（见 `demo/D1`）；同一个 `<TiltShiftStage>` 和 `town` 不变。

## 舞台

### `<TiltShiftStage>`
| 参数 | 类型 | 说明 |
|---|---|---|
| `cam` | `CamSpec` | `{ pos: [x,y,z], look: [x,y,z], up?: [x,y,z], fov?: number }`，fov 是竖直视角（度） |
| `elev` | `number` | 太阳高度（度）。`sunElevAt(clock)` 跟着清晨时钟；-6 夜、-3.5 黎明、1 日出、12 上午、25+ 白天 |
| `sunAz` | `number?` | 太阳方位（度，0 北 90 东），默认 140。每镜单独设，让看得见的立面受光 |
| `band` | `Partial<Band> & { follow?: V3 }` | 清晰带：`y`（0 底～1 顶，默认 0.5）、`w` 半宽（0.055）、`amp` 带外最大虚化 px（30）、`mix` 屏幕带权重（0.55）、`tilt` 倾斜（0）、`pow`（1.2）。`follow` 给世界坐标时 `y` 自动跟随（限制在 0.25～0.75），对焦距离也取它 |
| `aper` | `number?` | 物理景深强度，默认 5000；特写 700～1500 |
| `focus` | `number?` | 对焦距离（米），默认相机到 look / follow |
| `maxCoc` | `number?` | 最大虚化半径 px @1080，默认 30；0 关掉移轴 |
| `fog` | `number?` | 雾密度，默认 0.00022（高机位自动减弱） |
| `shadowSpan` | `number?` | 阴影范围半径（米），默认相机高度 × 1.4（40～600） |
| `grade` | `Partial<Grade>?` | `sat`、`contrast`、`warm`、`vignette`、`expo`、`lift`、`bloom`、`fade`（0～1，整体压黑做淡入淡出） |
| `ssaa` / `taps` | `number?` | 超采样倍数（2）、虚化采样数（96） |
| `children` | 3D 元素 | 小城、车、人等。舞台里需要分段用 `<Sequence layout="none">` |

`useStage()`：在舞台里的组件读 `{ sky, night }`（夜间系数 0～1）。

## 机位（camera.ts）
- `oblique(look, dist, pitch = 50, az = 0, fov = 29): CamSpec`：斜俯。az 0 = 从南往北看，90 = 从东往西看。
- `topDown(look, h, yaw = 0, fov = 30)`：正上方，yaw = 画面上方朝向（0 北）。
- `blendCam(a, b, u)`：线性混合（u 自己加缓动）。
- `diveCam(a, b, u)`：对数高度俯冲，视线先到。`riseCam(a, h1, u)`：对数高度升起到 h1，画面上方转向北。
- `toCamera(spec, aspect)`、`screenY(camera, p)`：建 three 相机、求世界点在画面的竖直位置。

## 时间（timelapse.ts）
- `makeTimeLapse({ dur, clock0, rate }): { rate(t), stepT(t), clockAt(t) }`。`clock0` 是 06:00 起的秒数（`clockOf("07:12")`）。
- 倍率：`constRate(24)`、`rampRate(from, to, t0, t1)`、`keyRate([[t, r], …])`。`stepHz(r)`：≥6 → 8，≥2 → 12，否则 0。
- `fmtClock(clock): [时分, 秒]`。`sunElevAt(clock)`、`duskElevAt(18:00 后秒数)`。

## 小城（town-data.ts / Town.tsx）
- `buildTown(opts?: TownOpts): TownData`（放进 `useMemo`）。`TownOpts`：`seed`、`av`（南北大道 x 坐标，默认 [-270,-180,-90,0,90,180,270]）、`st`（东西街道 z，默认 [-180,…,180] 每 60 m）、`mainAv`/`mainSt`（主干道，默认 0：24 m / 20 m 宽、双黄线）、`special: [x, z, "park"|"plaza"|"parking"][]`（默认公园 (40,30)、广场 (-40,30)、停车场 (130,30)、公园 (-130,-90)）、`rail`（北侧铁路站台，默认 true）、`height`（楼高倍数）。
- `TownData`：`lots`（每栋楼 `{x0,x1,z0,z1,h}`，找招牌楼、找主体位置用）、`blocks`、`trees`、`crossings`、`rail`（`{z, z2, pz0, pz1, px0, px1}`：电车轨道 z、站台范围）、`avW(x)`/`stW(z)` 路宽、`ext` 城区范围、`zTop` 南北大道北端。城外一圈是农田。
- `<Town town signals? clock? />`：地面、建筑、标线、树、路灯（夜里有光池）、红绿灯（传 `signals` 和 `clock` 才亮对应颜色）。
- 路口斑马线在路口四边、离路口边 0.8～4 m；停止线 4.2～4.6 m。主大道 X=0 上路口南侧的斑马线 z = Z + stW/2 + 2.4。

## 交通（traffic.ts）
- `makeLanes(town): Lane[]`。`Signals = { C: 96, off, hero?: {X, Z} }`；`lightState(sg, X, Z, ns, clock)` → 0 绿 1 黄 2 红。
- `simulate(lanes, { t0, t1, density, signals, seed?, warm? = 400, dt? = 0.25, noLights? }): Sim`（`useMemo`）。`density` 是数字（每车道每秒新车，主干道 ×1.7）或 `(lane, clock) => number`。
- `sampleSim(sim, clock): CarSample[]`（`{car, lane, x, z, yaw, s, v}`）；`carS(sim, car, clock)`；`laneXZ`、`laneYaw`。

## 演员（Actors.tsx）
- `<Fleet cars={CarPut[]} />`。`CarPut = { x, z, yaw, col, type?: "car"|"taxi"|"bus"|"truck", y?, hero?, brake? }`，yaw 0 = 车头朝 +x，π/2 = 朝 -z（北行）。`carsFromSim(samples, near?: [x, z, 半径])`、`parkedCars(town)`。
- `<Trails ribbons={Ribbon[]} />`：`Ribbon = { pts: [x, z][]（旧→新）, kind: "head"|"tail", I, w?, y? }`。`simTrails(sim, clock, shutter 秒, I, w?, near?)`：每辆车一条前灯带一条尾灯带；I 用夜间系数 × 2.2 左右，白天不要。
- `<People people={Person[]} scale? />`：`Person = [x, z, 颜色, 身高倍数, 脚下高度]`。`sidewalkPeople(town, clock, [x, z, 半径], 密度?)`、`crowdPeople(town, X, Z, clock, C, base, 密度?)`（base = 该路口南北转绿的时钟 = `signals.off`，hero 路口）。站台上的人脚下高度 1.1。
- `<Train head z cars? = 4 dir? = 1 />`：电车（车厢 18 m + 0.6 m 间隙，`TRAIN.carL`），`head` 车头前端 x，`z = town.rail.z`。
- `<NeonSign lines={["第一行", "第二行"]} lit position rotY? h? colors? />`：屋顶霓虹招牌，`lit` 已亮的字数（可带小数），`position` 招牌底边中点（楼顶高度用 `lot.h + 0.7`），`rotY` 0 = 字面朝 +z，π/2 = 朝 +x。中文字也可以。
- `<Clouds camY opacity? drift? />`：升起时穿过的云层（420～940 m）。
- `<Duck x z y? yaw? adult? hop? hopH? walk? />`：近景演员示例（小鸭 / 母鸭），`hop` 0～1 一次跳跃进度，`walk` 步态相位（t × 16）。

## 2D 层（Hud.tsx，放在 `<TiltShiftStage>` 后面）
- `<TimeLapseClock clock rate opacity? lapseLabel? realLabel? />`：左上延时时钟。
- `<SignCaption text opacity? />` + `captionAt(captionsOf("NN"), t)`：路牌字幕，框常驻只换字。
- `<SignTag text from to y? />`：路牌标签（from/to 是本镜秒数）。
- `<EndSign title sub? from? />`：片尾路牌卡。
- `<SignPanel>`、`<TrafficLightIcon size? on? />`：自己拼路牌用。

## 常量（theme.ts）
`TS`（沥青、标线、路牌绿、琥珀、真实速度绿、主角红、字体）、`FACADE`、`TOWER`、`ROOF`、`TILE`、`AWNING`、`CARCOL`、`PEOPLE`。工具：`clamp`、`lerp`、`seg`、`ss`、`eio`、`eo`、`mulberry(种子)`、`hash`、`monotone([[t, v], …])`。
