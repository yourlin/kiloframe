# 3D 产品展示 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。这里只讲：用组件库里的哪个组件实现哪条规则、每镜怎么拼、import 路径、哪些不要用、示范镜头在哪。

## 0. 动手前

- 先读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法），特别是 4.3 里"3D 只在 3D 画风里用"那条。
- 组件库源码在 `kit/`，做片时在 `src/kit/product-3d/`。镜头里：`import { … } from "../../kit/product-3d";`
- **组件清单、参数和标准写法在 `kit/SKILL.md`，写镜头前读完。**
- 示范镜头 `demo/D1~D3/index.tsx` 只用来学写法，不要照搬它们的产品、文案和镜头：D1 英雄镜（升起 + 环绕 + 光扫 + 标题），D2 细节镜（白棚、推近、两个标注、芯片），D3 分解镜（沿 z 分解、标注跟零件、合回）。
- 所有组件按 `useCurrentFrame()` 计算，可任意跳帧；相机是帧的函数；时间参数是**秒**（镜头内 `T.t`），DOM 尺寸是**像素**，一律乘 `useStage().u`。确定性随机用 `hash` / `rnd`，不要用 `Math.random`。
- 本画风没有图片素材，`kit-public/` 为空。用户的截图 / Logo 放 `public/`，用相对路径传给 `screen` / `label`（如 `"images/app.png"`）。

## 1. 每镜怎么拼

图层顺序：`ProductShot`（CSS 棚 + 上下文）→ `ProductStage`（WebGL：相机、灯、环境、地面、接触阴影）里放模型 → DOM 层（`Title` `Callout` `FeatureChips` `SpecTable` `BigNumber` `SweepBand`）→ `ProductCaptions`（永远最上层）。

```tsx
import React from "react";
import { ProductShot, ProductStage, Phone, PHONE_ANCHORS, Turntable, Callout, Title, ProductCaptions, orbitCam, useShotTime, seg, eo, lerp } from "../../kit/product-3d";
import { captionsOf } from "../../slate/captions";

export default function Shot() {
  const T = useShotTime();
  const cam = orbitCam(T.f, { fps: T.fps, deg0: 18, degPerSec: 3.5, elevDeg: 14, dist: 6, target: [-0.85, 0.75, 0] });
  const rise = eo(seg(T.t, 0.15, 1.35));
  return (
    <ProductShot variant="dark" accent="#4F8CFF" camera={cam}>
      <ProductStage>
        <Turntable deg={lerp(-38, -16, rise)} position={[0, lerp(-1.3, 0, rise), 0]}>
          <Phone screen="images/app.png" />
        </Turntable>
      </ProductStage>
      <Title kicker="全新一代" text="产品名" x={140} y={380} from={1.6} size={96} />
      <Callout anchor={PHONE_ANCHORS.camera} xf={{ position: [0, 0, 0], rotation: [0, -16 * Math.PI / 180, 0] }} label="三摄模组" from={3} />
      <ProductCaptions captions={captionsOf("01")} />
    </ProductShot>
  );
}
```

- 相机写在镜头里，交给 `<ProductShot camera>`；3D 层和 DOM 层都从它取，标注永远对得上锚点。
- 标注的 `xf` 要和模型的 `position / rotation / scale` 一致（模型在 `Turntable` 里时，`rotation` 填转台的角度）。
- 跨镜转场由平台插入（见"跨镜转场"）；上一镜结尾的机位和下一镜开头的机位接近时，分镜 `transition` 写 `"cut"`。

## 2. 风格规则 → 组件

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 两种棚、唯一强调色 | `<ProductShot variant="dark" \| "white" accent glow>`；组件里用 `useShot()` / `usePal()` / `useAccent()` 取 |
| 色板 | `PAL.dark / PAL.white`（`bg0 bg1 bg2 floor text dim mute line panel shadow`）、`ACCENT`、`LIGHT`；`rgba` / `mix` 工具 |
| 棚：灯、环境反射、地面、接触阴影 | `<ProductStage shadows backdrop floorColor contact contactScale contactOpacity>`；深色棚默认地面光池 + 接触阴影，白棚默认弧形无缝背景；`shadows` 开主光阴影贴图 |
| 产品 | `Phone` `Tablet` `Laptop` `Watch` `Box` `Bottle` `Card` `Server` `Chip` `Device`，参数 `color finish explode screen label edges` + group 的 `position rotation scale` |
| 转台 | `<Turntable deg tiltDeg position>` |
| 相机词汇 | `HERO` `TOP` `DETAIL(anchor)` 预设；`lookFrom(target, dist, az, el, fov)`；环绕 `orbitCam(frame, {...})`；推近 / 升降 `cameraKeys(frame, [{frame, cam}…], ease)` |
| 爆炸分解 | 模型 `explode={keys(T.t, [[0.6, 0], [2, 1], [4.2, 1], [5.6, 0]])}`；标注锚点用 `exploded(anchor, explode, axis, k)` 跟着走 |
| 标注 | `<Callout anchor xf label sub dx dy from to>`（内部 `project3D`） |
| 功能芯片 / 规格表 / 大数字 / 标题 | `FeatureChips` `SpecTable` `BigNumber` `Title`（都是 DOM，位置是 1080p 像素） |
| 光扫揭幕 | `<SweepBand from dur deg peak>` |
| 缓动 | 相机 `eio5`；产品 `eo` / `eio`；文字落位 `back`；区间 `seg`、多段 `keys`；`TIMING` 里有底线和推荐时长 |
| 贴图 | 模型 `screen` / `label` 传 `public/` 路径（内部 `useImageTexture`）；自己做纹理用 `useGradientTexture` |
| 字幕 | `<ProductCaptions captions={captionsOf("NN")} />` |

## 3. 字幕

- 每镜都放 `<ProductCaptions captions={captionsOf("镜号")} />`，放在最上层。
- 字幕区（底部 15%）不放其他文字；芯片放到离底 ≥ 180u。
- 字幕框自己在最后一句说完 0.7 秒内消失。

## 4. 3D 预算

渲染是 CPU 软件 GL（Lambda 无 GPU），成本按像素和网格算：

- **每镜 ≤ 10 个网格**（芯片的引脚是 1 个 InstancedMesh，算 1 个）；**灯 ≤ 3 盏 + 环境光**（舞台已经放满，镜头里不要再加灯）；贴图 ≤ 4 张、每张 ≤ 2048。
- **3D 镜头合计 ≤ 30 秒 / 片**；不是产品本体的镜头（纯文字、大数字）用 2D 写法，不进 `ProductStage`。
- 接触阴影每帧重算（物体动它就跟），默认开；主光阴影贴图 `shadows` 只在白棚或开了 `backdrop` 时开（+30%）。
- `ProductStage` 固定 `dpr 1`、关抗锯齿；不要改 `gl` 参数。
- 同屏 ≤ 2 件产品；俯拍平铺用 `Device` / `Card` 这类网格少的模型。
- 透明材质（`finish="glass"`）同屏 ≤ 1 件。

## 5. 性能和坑

- 标注锚点转到产品背面或出画时 `Callout` 自动隐藏；不要为一个看不见的锚点写标注。
- 相机 `fov` 别超过 32；`target` 要在产品上（锚点或中心），否则环绕时产品会在画面里漂。
- `explode` 只沿一条轴；分解时标注用 `exploded()` 算锚点，不要手写偏移。
- 贴图路径用相对 `public/` 的路径（`"gen/screen.png"`），不要 `staticFile()` 再传一遍；加载失败会中止渲染，先确认文件在。
- 深色棚下接触阴影本来就淡，想更明显就把 `contactOpacity` 提到 0.9 或开 `shadows` + `backdrop`。
- 模型基座在 y=0；要让产品"悬浮"就给 `position=[x, 0.3, z]`，接触阴影会变淡变大，是对的。

## 跨镜转场

- 镜头之间的转场由平台插入：Root 的 `TransitionSeries` 按分镜 `storyboard.scenes[].transition`（不写则用 kit.json `transitions.default` = `lightSweep`）从 kit 的 `PRESENTATIONS` 取演示组件，长度 `TRANSITION_FRAMES`（18 帧 = 0.6 秒）。可选：`lightSweep`（一道柔光带扫过，带后面上一镜压暗、带前面露出下一镜）、`shutter`（横向百叶窗逐条展开露出下一镜）。没有普通叠化和黑帧。
- 转场期间上一镜**停在最后一帧**、下一镜从第 0 帧开始播：镜头组件**不要**自己在结尾淡出、在开头淡入；最后一帧要是完整画面。下一镜开头约 0.4 秒会被转场部分遮住，这段里不放关键文字。
- 另有平台通用转场 `fade`、`dipWhite`、`dipBlack`、`slide`、`slideUp`、`wipe`、`zoomIn`（formats.md），画风自带的优先，制作模式要求闪白、推入这类节奏时再用。
- `ProductCaptions` 在最后一句说完 0.7 秒内自己消失。

## 6. 不要用

- 不要在镜头里自己写 `<ThreeCanvas>`、灯、`PerspectiveCamera`、环境贴图；一律 `ProductShot` + `ProductStage`。
- 不要 `useFrame`、不要 `useState` 驱动动画、不要 `Math.random`、不要 drei 的 `Environment` `Stage` `Float` `Text` `Html` `Stars` `Sparkles` `Cloud` `MeshTransmissionMaterial` `AccumulativeShadows` `SoftShadows` `SpotLight` `useGLTF`。
- 不要 `MeshPhysicalMaterial`（透射、清漆太贵）；机身材质用模型的 `finish`。
- 不要在镜头里自己写 `TransitionSeries`，也不要用淡入淡出或黑帧；跨镜转场只由平台按分镜 `transition` 插入。
- 不要外部图片和字体；`kit-public/` 为空，用户图只走 `public/`。
- 文字不进 WebGL。

## 7. 竖屏【推】

- 相机 `dist` 乘 1.35（或 `fov` 不变、`target.y` 抬到产品中部），产品仍占画高 35%～50%。
- 标题放产品上方（`y` 用 `H` 比例写），标注只放左右两侧，`dx` 取 ±200。
- `ProductCaptions` 竖屏自动离底 220u、最宽 90% W。
