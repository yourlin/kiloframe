# 科技商务舞台 · Remotion 实现层

这是本画风在 Remotion（+ three.js）里的实现层，风格规则以 SKILL.md 为准。这里只讲：每镜怎么拼、哪条规则用哪个组件、import 路径、3D 预算、哪些不要用、示范镜头在哪。

## 0. 动手前

- 先读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
- 组件库源码在 `kit/`，做片时在 `src/kit/stage-3d/`。镜头里：`import { … } from "../../kit/stage-3d";`
- **组件清单、参数和标准写法在 `kit/SKILL.md`，写镜头前读完。**
- 示范镜头 `demo/D1~D3/index.tsx` 只用来学写法，不要照搬它们的公司、文案和镜头。D1 推轨 + 面板升起，D2 环绕 + 扇形面板 + Logo 墙，D3 横移 + 时间轴 + 大数字。
- 所有组件按 `useCurrentFrame()` 计算，可任意跳帧；时间参数是**秒**（镜头内 `T.t`），DOM 尺寸是**像素**（乘 `useStage().u`），3D 尺寸是**世界单位**。确定性随机用 `hash` / `rnd`，不要用 `Math.random`。
- 用户图片在 `public/images/`，Logo 墙 `tiles` 写 `"images/i01.png"` 这类路径（组件内部 `staticFile`）；生成图在 `public/gen/`，用 `ImagePlane` 贴进面板。本画风 `kit-public/` 为空。

## 1. 每镜怎么拼

图层顺序：`StageShot`（底色、字体、强调色）→ `Stage3D`（CSS 背景 + WebGL：灯、地面、道具）→ DOM 层（`PanelContent` / `Callout` / `BigNumber` …，用同一个 `cam` 投影）→ `StageCaptions`（永远最上层）。

```tsx
import React from "react";
import {
  StageShot, Stage3D, GlassPanel, Podium, Beam, Dust, PanelContent, Title, Kicker, StageCaptions,
  dollyCam, useShotTime, PanelSpec, back, seg, eo,
} from "../../kit/stage-3d";
import { captionsOf } from "../../slate/captions";

export default function Shot() {
  const T = useShotTime();                                   // T.t 秒、T.f 帧、T.fps
  const cam = dollyCam(T.f, {                               // 相机：每帧一个 CameraState
    fps: T.fps, seconds: 5.5,
    from: { position: [0, 4.6, 25], target: [0, 2.6, 0], fov: 34 },
    to: { position: [0, 3.1, 12.5], target: [0, 2.7, 0], fov: 34 },
  });
  const rise = back(seg(T.t, 0.5, 1.1));                    // 面板 0.5 秒起 0.6 秒升起落位
  const panel: PanelSpec = { position: [0, 2.3 + 0.6 * rise, 0], size: [7.2, 3.4] }; // 同一个 spec 给 3D 和 DOM
  const a = eo(seg(T.t, 0.45, 0.95));
  return (
    <StageShot accent="#FFB347">
      <Stage3D camera={cam}>
        <Podium position={[0, 0, 0]} size={[9, 0.35, 5.5]} />
        <GlassPanel {...panel} opacity={0.15 * a} edgeOpacity={0.85 * a} />
        <Beam position={[0, 12.5, -4]} height={13} bottom={4.2} intensity={0.7} />
        <Dust count={240} />
      </Stage3D>
      <PanelContent panel={panel} camera={cam} alpha={a} pad={96}>  {/* 盒子 1440×680，字号按盒子像素 */}
        <Kicker text="2026 · 年度客户大会" size={28} />
        <Title text="一句话标题" size={118} a={seg(T.t, 1.1, 1.7)} />
      </PanelContent>
      <StageCaptions captions={captionsOf("01")} />
    </StageShot>
  );
}
```

- `cam` 是普通对象，3D 画布（`Stage3D camera`）和 DOM 层（`PanelContent camera`、`Callout camera`、`useProject(cam)`）用同一个，两边投影完全一致。
- 面板的 `PanelSpec`（position / rotation / size）同时传给 `<GlassPanel>` 和 `<PanelContent panel>`；面板动（升起、扇形展开）时 DOM 内容自动跟着。
- DOM 层直接写在 `StageShot` 里、`Stage3D` 之后，不要放进 `Stage3D` 的 children（那是 WebGL）。
- 跨镜转场由平台插入（见「跨镜转场」）；镜头开头 0.4 秒不放关键文字。

## 2. 风格规则 → 组件

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 唯一暖色强调 | `<StageShot accent>`，取 `ACCENTS.amber / coral / lime / cyan` 或品牌色；组件里 `useAccent()`；`Stage3D` 的暖色逆光自动用它 |
| 色板 / 字号阶梯 | `PAL`（`bg floor lift key cool glass edge tile podium text dim mute line ink`）、`TYPE`、`labelStyle(px, 600, 0.22)`；`rgba` / `mix` 工具 |
| 近黑舞台 + 冷光 + 雾 + 地面反射 | `Stage3D`（`reflection` `fog` `shadows` `floor` `envIntensity`），灯和环境贴图内置 |
| 节拍与时长 | `TIMING`（`beat .5` `bar 2` `s8 .25` `rise .6` `beamUp 1.2` `count 1.6` `dolly 4`）、`beat(n)`、`onBeat(t)`、`useShotTime()` |
| 缓动 | 落位 `back(t, 1.2)`；相机 `eo5`；点亮 `ss`；其余 `eo` `ei` `eio`；区间 `seg`、关键帧 `keys` |
| 推轨 / 升降 / 环绕 / 横移 | `dollyCam` / `craneCam` / `orbitCam` / `cameraKeys`（都返回 `CameraState {position, target, fov}`） |
| 3D 锚点 → 屏幕 | `project3D(p, cam, W, H)`、`useProject(cam)`、`projectPanel`、`panelPoint(spec, u, v)` |
| 玻璃面板 | `GlassPanel`（`position rotation size radius tint opacity edge edgeOpacity rim`）+ `PanelContent`（`ppu pad mode shade alpha`） |
| 面板里的图 | `ImagePlane`（放在 `GlassPanel` 的 children 里，局部坐标，`position-z` 0.02） |
| Logo 墙 | `LogoWall`（`cols rows tile gap tiles reveal`），`tiles` 是图片路径或 `{color}` 占位 |
| 光束 / 尘埃 | `Beam`（`position height top bottom color intensity lean`）≤ 3；`Dust`（`count center box size speed`）1 个 |
| 讲台 / 立柱 | `Podium`（= `Plinth`）、`Pillar`；position 是底面中心 |
| 时间轴 | `Timeline3D`（`position count gap progress`）+ `timelineNodes(spec)` 取节点坐标给 `Callout` |
| 标题 / 小标签 | `Title`（`text kicker size a align x y`）、`Kicker` |
| 数据卡 / 案例卡 | `DataCard`（`label value unit delta a boxed`）、`CaseCard`（`name logo line metric metricLabel a`）放进 `PanelContent` |
| 大数字 | `BigNumber`（`value from t start dur unit label size x y`）放 DOM 层 |
| 标注 | `Callout`（`anchor camera text sub dx dy a`） |
| 字幕 | `StageCaptions`（`captions tail maxChars`） |
| 贴图 | `useImageTexture(src)`（组件内部用；自己扩展道具时也用它，不要直接 `TextureLoader`） |

## 3. 字幕

- 每镜都放 `<StageCaptions captions={captionsOf("镜号")} />`，放在 `StageShot` 的最后（最上层）。示范镜头也放了。
- 字幕出现时面板内容别压到底部 160u 以内；大数字那一屏可以不放。

## 3D 预算

每镜（Lambda 上 CPU 渲染，SwiftShader）。本机实测（1080p30，并发 4，90 帧含约 10 秒启动）：示范 D2（3 块面板 + Logo 墙 + 讲台 + 1 束光 + 200 尘埃 + 反射 + 阴影）约 0.46 s/帧，其中空舞台（只有地面、灯、CSS 背景和截图）约 0.13 s/帧、DOM 层几乎不花钱、反射 + 阴影约占 3D 内容成本的一半以上；Lambda 约再乘 2.5。

- 网格 ≤ 10 + 1 个 InstancedMesh（尘埃）。`LogoWall` 算 1 个（格子 ≤ 12），`Timeline3D` 算 1 个（节点 ≤ 7），`Podium` / `Pillar` 各 1，`GlassPanel` 各 1（含亮边）。开地面反射时道具都画两遍，已经算在预算里。
- 灯固定 3 盏（组件库定，镜头里不加灯）。阴影一盏 1024（`Stage3D shadows={false}` 可省约 30%）。
- 透明重叠 ≤ 3 层：玻璃面板互相不要前后重叠太多；光束 ≤ 3 束且不要三束都盖住面板。
- 贴图 ≤ 4 张（Logo 墙的图算；≤ 2048）。
- `Dust count` ≤ 400（默认 240）；光束底宽 ≤ 5。
- 成本不够时按顺序砍：`shadows={false}`（无实物接地的镜头几乎看不出）→ `reflection={false}`（省约 0.1 s/帧）→ 尘埃数量 → 光束底宽 / 数量。两个都关约 0.3 s/帧。
- **3D 镜头合计 ≤ 30 秒 / 片**；非 3D 的过场（纯 DOM 大数字、字卡）用 `StageShot` 不放 `Stage3D` 即可，渲染快 3 倍。

## 4. 性能和坑

- `Stage3D` 的 children 是 WebGL 树：只放组件库的道具；不要放 `<div>`、不要放 `<Sequence>`（要放必须 `layout="none"`）。
- 面板内容盒 = 面板世界尺寸 × `ppu`（默认 200）；标题一行 ≤ 10 字 @150 盒像素，超了就缩字号或换 `size` 更大的面板。`PanelContent` 默认 `overflow: hidden`。
- 文字读不清：`PanelContent shade`（默认 0.35）加深；或把 Logo 墙的 `reveal` 推迟到文字落位之后。
- `Callout` 的锚点在相机后面或画外时自动不画；标签交替 `dy` 正负避免重叠。
- 相机别离面板太近（< 8）——面板透视变形大、字贴合后看着歪。
- 地面反射只对道具有效（光束、尘埃无倒影）；想要更强反射把 `Stage3D reflection={0.6}`。
- 所有贴图路径都走 `staticFile`（组件内部）；路径写 `"images/i01.png"`，不要带 `public/`。
- 不要在镜头里 `new THREE.Vector3()`、不要 `useState` 驱动动画、不要 `useFrame`。

## 跨镜转场

- 镜头之间的转场由平台插入：Root 的 `TransitionSeries` 按分镜 `storyboard.scenes[].transition`（不写则用 kit.json `transitions.default` = `beamWipe`）从 kit 的 `PRESENTATIONS` 取演示组件，长度 `TRANSITION_FRAMES`（18 帧 = 0.6 秒）。可选：`beamWipe`（一道竖的亮光带从左扫到右，带过的地方露出下一镜，上一镜原地不动直到被盖住）、`dimCut`（上一镜灭到舞台底色，下一镜从下方升起带一瞬顶光）。没有叠化和黑帧。
- 转场期间上一镜**停在最后一帧**、下一镜从第 0 帧开始播：镜头组件**不要**自己在结尾淡出、在开头淡入；最后一帧要是完整画面。下一镜开头约 0.4 秒会被转场部分遮住，这段里不放关键文字。
- 另有平台通用转场 `fade`、`dipWhite`、`dipBlack`、`slide`、`slideUp`、`wipe`、`zoomIn`（formats.md），画风自带的优先，制作模式要求闪白、推入这类节奏时再用。
- `StageCaptions` 在最后一句 `to` 之后 ≤ 0.7 秒自己消失。
- `BACKDROP = "#06070b"` 是整片垫底色。

## 5. 不要用

- 不要在 `Stage3D` 里裸写 `<mesh>` / `<meshStandardMaterial>` / 灯；要新道具先在 `src/shared/` 里用组件库的 `roundedPlane`、`useImageTexture`、`useMirror` 包一个。
- 不要用 drei 的 `Text`、`Html`、`Environment`、`Stage`、`Float`、`Sparkles`、`Stars`、`Cloud`、`MeshTransmissionMaterial`、`MeshReflectorMaterial`、`SpotLight`、`AccumulativeShadows`、`SoftShadows`，不要 `@react-three/postprocessing`。
- 不要 `useFrame`、`clock`、`Math.random`、`Date.now()`、CSS 动画 / transition。
- 不要在镜头里自己写 `TransitionSeries`，也不要在镜头代码里自己做淡入淡出或插黑帧；跨镜转场只写在分镜 `transition` 里（画风自带的优先，制作模式要求节奏时可用平台通用转场）。
- 不要用图表组件；数据只用 `DataCard` / `BigNumber` / `Timeline3D`。
- 不要外链图片和网络字体；生成图只走 `ImagePlane` / `LogoWall`（见 kit.json `gen.treatment`）。

## 6. 竖屏【推】

- DOM 尺寸全部乘 `u`（竖屏 u = 宽 / 1080），位置用 `W`、`H` 比例写；`useStage().portrait` 判断。
- 相机 `fov` 开到 44～48，面板宽 ≤ 3.2、改成上下两块叠放；Logo 墙改 2 × 3。
- `StageCaptions` 竖屏自动离底 220u、最宽 90% W。
