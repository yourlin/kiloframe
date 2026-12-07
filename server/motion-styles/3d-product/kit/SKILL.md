---
name: remotion-product-3d
description: 「3D 产品展示」Remotion 组件库的组件清单和接口：摄影棚外壳与 WebGL 舞台、相机函数与投影、参数化产品模型与锚点、分解、DOM 层标注 / 芯片 / 规格表 / 大数字 / 标题 / 光扫、字幕、转场。
---

# product-3d 组件库

做片时在 `src/kit/product-3d/`，镜头里 `import { … } from "../../kit/product-3d";`。全部按 `useCurrentFrame()` 计算，可任意跳帧；相机是帧的函数；DOM 时间参数是**秒**（`T.t`），DOM 尺寸是 1080p **像素**（组件内部乘 `u`）；3D 用世界单位（1 ≈ 10 cm，模型基座在 y=0）。

## 1. 镜头标准写法

```tsx
import React from "react";
import { ProductShot, ProductStage, Laptop, LAPTOP_ANCHORS, Callout, FeatureChips, ProductCaptions, cameraKeys, lookFrom, useShotTime, type Transform } from "../../kit/product-3d";
import { captionsOf } from "../../slate/captions";

const XF: Transform = { position: [0, 0, 0], rotation: [0, -0.42, 0] }; // 模型的摆放，模型和标注共用

export default function Shot() {
  const T = useShotTime();                                   // T.t 秒、T.f 帧、T.fps、T.dur、T.p(a, d, ease)
  const wide = lookFrom([0, 0.7, -0.3], 8.0, 26, 20, 30);    // 全景机位
  const near = lookFrom([0, 0.5, -0.2], 6.2, 32, 28, 28);    // 推近机位
  const cam = cameraKeys(T.f, [{ frame: 12, cam: wide }, { frame: 72, cam: near }]);
  return (
    <ProductShot variant="white" accent="#2F6BFF" camera={cam}>   {/* 棚 + 强调色 + 相机 */}
      <ProductStage shadows>                                        {/* WebGL：灯、环境、地面、接触阴影 */}
        <Laptop position={XF.position} rotation={XF.rotation} screen="images/app.png" />
      </ProductStage>
      <Callout anchor={LAPTOP_ANCHORS.trackpad} xf={XF} label="触感触控板" sub="压感分级" dx={-340} dy={150} from={2.3} />
      <FeatureChips items={["18 小时续航", "1.19 kg"]} x={140} y={880} from={4.0} />
      <ProductCaptions captions={captionsOf("01")} />                {/* 永远最上层 */}
    </ProductShot>
  );
}
```

图层顺序：`ProductShot` → `ProductStage`（里面只放模型和 `Turntable`）→ DOM 层（`Title` `Callout` `FeatureChips` `SpecTable` `BigNumber` `SweepBand`）→ `ProductCaptions`。

## 2. 主题和工具（theme.ts、motion.ts）

| 名字 | 说明 |
|---|---|
| `PAL.dark / PAL.white` | `bg0 bg1 bg2 floor text dim mute line panel shadow`；`usePal()` 取当前棚的 |
| `ACCENT` | 默认强调色 `#4F8CFF`；`useAccent()` 取当前的 |
| `LIGHT` | 灯色 `key fill rim`（舞台用，不改） |
| `FONT`、`TYPE` | 字体；字号阶梯 `title 72 sub 30 label 24 sublabel 18 chip 24 spec 26 big 220 unit 56 caption 40` |
| `useShot()` | `{variant, accent, camera}`：当前镜头上下文 |
| `useStage()` | `{W, H, u, portrait, cx, cy}`，u = 短边 / 1080 |
| `rgba(hex, a)`、`mix(h1, h2, t)` | 颜色工具 |
| `clamp lerp seg ss eo ei eio eio5` | 夹紧、插值、区间进度、平滑阶跃、三次缓出 / 缓入 / 缓入缓出、五次缓入缓出（相机） |
| `back(t, s=1.3)` | 落位缓动：快出、一点过冲、马上停稳（文字用） |
| `spring01(t, w, z)` | 阻尼弹簧 0→1 |
| `keys(t, [[秒, 值]…], ease)` | 多段关键帧 |
| `hash(x)`、`rnd(seed)` | 确定性随机 |
| `TIMING` | `min .25`（动作底线）`callout .4` `rise 1.2` `explode 1.4` `sweep .6` |
| `useShotTime()` | `{t, f, fps, dur, p(a, d, ease)}` |

## 3. 舞台（three/stage.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `ProductShot` | `variant?="dark"\|"white"` `accent?` `camera` `glow?=0.5` `children` | 镜头外壳：CSS 渐变棚、字体、上下文。`camera` 每帧由镜头算出；`glow` 是深色棚产品背后的强调色柔光强度 |
| `ProductStage` | `shadows?=false` `backdrop?`（深色默认关、白棚默认开）`floorColor?` `contact?=true` `contactScale?=5` `contactOpacity?` `camera? variant? accent?`（覆盖上下文）`children` | WebGL 画布：dpr 1、无抗锯齿、ACES；相机 = 上下文；三点光 + 环境光 + RoomEnvironment 反射；深色棚一块暗地面光池、白棚弧形无缝背景；接触阴影每帧重算。里面只放模型 |
| `ContactShadow` | `size far opacity blur color resolution position` | 接触阴影（舞台已带，一般不用自己放） |

## 4. 相机（three/camera.ts）

`CameraState = { position: [x,y,z], target: [x,y,z], fov }`。

| 名字 | 说明 |
|---|---|
| `lookFrom(target, dist, azDeg, elDeg, fov=30)` | 从目标点出发的机位：方位角 0 = 正前方 +z，正数往右绕；仰角 |
| `HERO` | 英雄角度：看 `[0, .75, 0]`，距离 6.2、方位 32°、仰角 16°、fov 30 |
| `TOP` | 俯拍平铺：仰角 86°、距离 6.5 |
| `DETAIL(anchor, dist=2.2, az=25, el=10, fov=28)` | 推近到一个锚点（世界坐标，锚点用 `worldOf(local, xf)` 转） |
| `orbitCam(frame, {fps, deg0, degPerSec=3.5, elevDeg=16, dist=6.2, target, fov})` | 慢速环绕（一镜 15～30°） |
| `cameraKeys(frame, [{frame, cam}…], ease=eio5)` | 相机关键帧（帧 → 机位），段间缓动；推近、升降都用它 |
| `project3D(point, cam, W, H, xf?)` | 模型局部点 → 屏幕像素 `{x, y, visible, depth}`（纯数学，`Callout` 内部用） |
| `worldOf(point, xf)` | 局部点 → 世界点 |
| `Transform` | `{position?, rotation?, scale?}`，和 `<group>` 的一样；模型和标注共用一份 |

## 5. 模型（three/models.tsx）

共同参数 `ModelProps`：`color?` `finish?="matte"|"metal"|"glass"` `explode?=0`（0～1）`screen?`（public/ 路径，带屏设备）`label?`（public/ 路径，盒 / 瓶 / 卡）`edges?`（描细亮边）+ group 的 `position rotation scale`。每个模型 ≤ 10 个网格，基座 y=0，正面朝 +z。锚点表是局部坐标，给 `Callout anchor`。

| 模型 | 尺寸（宽 × 高 × 深） | 锚点 | 分解（轴，零件系数 k） | 说明 |
|---|---|---|---|---|
| `Phone` | 0.72 × 1.5 × 0.08 | `PHONE_ANCHORS`: `screen top bottom side camera back button port` | z：屏幕 +1、摄像模组 −0.8 | 默认石墨金属，后置双摄 |
| `Tablet` | 1.6 × 2.2 × 0.06 | `TABLET_ANCHORS`（同 Device） | z：屏幕 +1 | |
| `Device` | `w h d` 可调（默认 1 × 1 × 0.1），`bezel radius camera` | `DEVICE_ANCHORS(w, h, d)` | z：屏幕 +1 | 通用带屏圆角设备 |
| `Laptop` | 2.4 × 1.6 底座，`open?=1`（1 = 开 105°） | `LAPTOP_ANCHORS`: `screen trackpad keyboard hinge port lid` | y：键盘面 +0.6、屏幕盖 +1.4 | 默认铝 |
| `Watch` | 0.8 × 0.95 表壳 | `WATCH_ANCHORS`: `screen crown band sensor` | z：屏幕 +1；表带 y ±0.5 | 表冠在右 |
| `Box` | `w h d`（默认 1.2³） | `BOX_ANCHORS`: `lid front side corner label` | y：盒盖 +1.2 | `label` 贴正面，否则一道强调色带 |
| `Bottle` | 高 1.9，半径 0.31 | `BOTTLE_ANCHORS`: `cap neck label base shoulder` | y：瓶盖 +1 | 默认玻璃；`label` 贴标签带 |
| `Card` | 1.7 × 1.07 × 0.03 | `CARD_ANCHORS`: `chip number logo stripe edge` | z：芯片 +1、色带 +0.6 | 站在长边上 |
| `Server` | 4.4 × 0.45 × 2.6 | `SERVER_ANCHORS`: `led bay handle rear top` | z：前面板 +0.8、硬盘位 +1.3～2.05 | 4 个硬盘位 + 强调色状态灯 |
| `Chip` | 1.2 × 1.2 基板 | `CHIP_ANCHORS`: `die lid pins substrate mark` | y：裸片 +0.6、金属盖 +1.3 | 48 根引脚是 1 个 InstancedMesh |
| `Turntable` | `deg tiltDeg? position?` + children | 整组绕 y 转（度）、俯仰（度） |
| `exploded(anchor, explode, axis, k)` | | | | 分解后的锚点：轴 0 x / 1 y / 2 z，k 取上表 |
| `ANCHORS` | | 所有锚点表 `ANCHORS.phone.camera` | | |
| `useBodyMaterial(color, finish)` | | | | 三种 finish 的标准材质（自定义网格时用） |

## 6. 贴图（three/texture.ts）

| 名字 | 说明 |
|---|---|
| `useImageTexture(src)` | public/ 下的图 → sRGB 贴图，加载期间 delayRender，失败中止渲染。只能在画布里调用；模型的 `screen` / `label` 已经内部调了 |
| `useGradientTexture(colors, angle=90, blocks=0, w, h)` | 程序渐变贴图（CanvasTexture），`blocks` 画几块界面占位 |

## 7. DOM 层（Overlay.tsx）——所有文字都在这里

| 组件 | 参数 | 说明 |
|---|---|---|
| `Callout` | `anchor xf? label sub? dx?=200 dy?=-120 from?=0 to? size?=24` | 投影标注：锚点圆环 → 折线引线 → 标签。按 `ProductShot.camera` 每帧重投影，锚点在背面 / 出画时隐藏；`dx` 负数标签放左边、右对齐。进场 0.4 秒 back，离场 0.3 秒 |
| `FeatureChips` | `items x y from? stagger?=0.12 align?="left" dir?="row" size?=24` | 功能芯片，逐颗弹出 |
| `SpecTable` | `rows: [键, 值][] x y w?=520 from? stagger?=0.1 size?=26 title?` | 规格表，逐行出现 |
| `BigNumber` | `value unit? label? x y from? align? size?=220` | 大数字 + 单位 + 小标签 |
| `Title` | `text sub? x y from? align? size?=72 kicker?` | 标题（kicker 小标签 + 标题 + 副标题），0.5 秒上升淡入 |
| `SweepBand` | `from dur?=1.3 deg?=35 peak?=0.5` | 光扫揭幕：柔亮斜光带 screen 混合扫过整幅 |

## 8. 字幕（Captions.tsx）

| 名字 | 说明 |
|---|---|
| `ProductCaptions` | `captions: {text, from, to}[]`（`captionsOf("NN")`）`maxChars?=22` `size?=40`。框常驻只换字，长句在逗号处分页；最后一句说完 0.4 秒后 0.3 秒退场 |
| `buildPages(lines, maxChars)` | 分页逻辑（自己排字幕时用） |

## 9. 转场（transitions.tsx）

`PRESENTATIONS = { lightSweep, shutter }`，`TRANSITION_FRAMES = 18`，`BACKDROP = "#07080c"`。平台在 Root 里按分镜 `transition` 插入，镜头里不用管；详见 remotion.md「跨镜转场」。

## 10. 常见写法

- **升起落稳**：`const rise = eo(seg(T.t, 0.15, 1.35)); <Turntable deg={lerp(-38, -16, rise)} tiltDeg={-lerp(14, 0, rise)} position={[0, lerp(-1.3, 0, rise), 0]}>`
- **推近到锚点**：`const near = DETAIL(worldOf(PHONE_ANCHORS.camera, XF), 2.4, 30, 12); cameraKeys(T.f, [{frame: 12, cam: HERO}, {frame: 72, cam: near}])`
- **分解 + 跟随标注**：`const ex = keys(T.t, [[0.6, 0], [2, 1], [4.2, 1], [5.6, 0]]); <Phone explode={ex} …/>; <Callout anchor={exploded(PHONE_ANCHORS.screen, ex, 2, 1)} xf={XF} …/>`
- **两件产品**：`<Phone position={[-0.9, 0, 0]} rotation={[0, 0.3, 0]} />` `<Watch position={[0.9, 0, 0.3]} />`，相机 `target` 取两者中间。
- **白棚**：`<ProductShot variant="white"><ProductStage shadows>`。
