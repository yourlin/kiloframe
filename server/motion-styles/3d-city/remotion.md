# 3D 城市 · Remotion 实现层

这是本画风在 Remotion（+ three.js）里的实现层，风格规则以 SKILL.md 为准。这里只讲：每镜怎么拼、哪条规则用哪个组件、import 路径、性能预算、哪些不要用、示范镜头在哪。

## 0. 动手前

- 先读做片手册 `core-director/SKILL.md`（手册上一级目录）的**第 4 节**（画面写法）。
- 组件库源码在 `kit/`，做片时在 `src/kit/city-3d/`。镜头里：`import { … } from "../../kit/city-3d";`
- **组件清单、参数和标准写法在 `kit/SKILL.md`，写镜头前读完。**
- 示范镜头 `demo/D1~D3/index.tsx` 只用来学写法，不要照搬它们的街名、文案和镜头内容。D1 追车过弯 + 导航 HUD，D2 俯视环绕 + 发光路线揭示 + POI 卡片，D3 俯视定场（地标 + 景深）。
- 所有组件按 `useCurrentFrame()` 计算，可任意跳帧；时间参数是**秒**，3D 尺寸是**世界单位**（约等于米），DOM 尺寸是**像素**（乘 `useStage().u`）。确定性随机只用 `hash` / `rnd` / `mulberry32`，不要用 `Math.random`。
- `generateCity(opts)` 和 `buildRoute(nodes)` 是纯函数：放在镜头组件**外面**（模块顶层）调用一次，不要放进组件内部每次渲染重算。
- 这个画风不依赖生成图（没有 `gen.md`，`kit.json` 没有 `gen` 字段）——城市、路线、车、HUD、POI 卡片全部是代码生成或排版，不需要生图。

## 1. 每镜怎么拼

图层顺序：`CityStage`（CSS 夜空背景 + WebGL：灯、雾、城市/路线/车道具，最后一项放 `CityEffects`）→ DOM 层（`NavHud` 或 `PoiCards`，用同一个 `cam` 投影）→ `CityCaptions`（永远最上层）。

```tsx
import React from "react";
import {
  generateCity, buildRoute, chaseCam, CityStage, CityEffects, CityGround, CityBuildings, CityLamps,
  RouteRibbon, Vehicle, TailTrail, Traffic, Dust, NavHud, CityCaptions, useShotTime,
} from "../../kit/city-3d";
import { captionsOf } from "../../slate/captions";

const NODES: [number, number][] = [[-2, -5], [-2, -1], [1, -1], [1, 2]];
const CITY = generateCity({ routeNodes: NODES });
const ROUTE = buildRoute(NODES);

export default function Shot() {
  const T = useShotTime();
  const cam = chaseCam(T.f, { fps: T.fps, route: ROUTE, seconds: T.dur });
  return (
    <>
      <CityStage camera={cam} shadows={false}>
        <CityGround city={CITY} />
        <CityBuildings city={CITY} shadows={false} />
        <CityLamps city={CITY} />
        <Traffic city={CITY} />
        <RouteRibbon route={ROUTE} carU={cam.u} />
        <Vehicle state={{ position: cam.carPos, heading: cam.carHeading, curvature: cam.carCurvature, speedN: cam.speedN, distance: cam.carDistance }} />
        <TailTrail route={ROUTE} u={cam.u} />
        <Dust camera={cam} />
        <CityEffects />
      </CityStage>
      <NavHud nav={{ nextTurn: null, destStreet: "终点", thenDistance: 0, thenDir: "end", totalDistance: ROUTE.length, remaining: (1 - cam.u) * ROUTE.length, speedKmh: 40, arrived: cam.u >= 0.995 }} />
      <CityCaptions captions={captionsOf("01")} />
    </>
  );
}
```

- `cam`（`chaseCam` 或 `birdCam` 的返回值）是普通对象，3D 画布（`CityStage camera`）和 DOM 层（`PoiCards camera`、`useProject`）用同一个，两边投影完全一致。
- `chaseCam` 的返回值里 `carPos`/`carHeading`/`carCurvature`/`carDistance`/`speedN`/`u` 直接喂给 `Vehicle`/`RouteRibbon`/`TailTrail`/`NavHud`，不要自己重新算一套。
- DOM 层直接写在 `CityStage` 外面、同一层，不要放进 `CityStage` 的 children（那是 WebGL）。
- 跨镜转场由平台插入（见「跨镜转场」）；镜头开头 0.3～0.4 秒不放关键文字。

## 2. 风格规则 → 组件

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 两套机位，一镜只选一套 | 追车：`chaseCam` + `Vehicle` + `RouteRibbon`/`TailTrail` + `NavHud`；俯视：`birdCam` + `RouteTube` + `PoiCards` |
| 路线永远是同一种青色发光 | `PAL.route`（`#35D6FF`），`RouteTube`/`RouteRibbon` 默认就是它，不要传别的 `color` |
| HUD / POI 强调色可换品牌色 | `useAccent()` / `ACCENTS`；`NavHud`、`PoiCards` 内部组件读它，传法见 `kit/theme.ts` 的 `AccentContext`（镶一层 `<AccentContext.Provider value={...}>` 包住 DOM 层即可，一般不需要） |
| 暖色城市光是背景氛围 | `CityLamps`、`CityBuildings` 的立面 shader 自动生成，镜头里不用手动摆灯 |
| 追车：软起步软收尾像真车 | `chaseCam` 内部用 `drivingProgress`，不用自己加缓动 |
| 追车：转弯侧倾 | `chaseCam` 返回的 `roll`/`carCurvature` 已经算好，`Vehicle` 和 `CityStage` 内部的 `CameraRig` 自动应用 |
| 俯视：缓慢环绕 + 站点 dolly | `birdCam({keys, dollies})`，`keys` 的 `p` 是这一镜 0~1 的进度（不是秒） |
| 路线揭示 | `RouteTube progress`（俯视）/ `carU`（追车的 `RouteRibbon`），配合旁白节奏手动算 `progress`，不是自动的 |
| 建筑压低让路 | `generateCity({routeNodes})` |
| 地标定场 | `generateCity` 默认带 6 座地标塔（`landmarks` 可自定义），`birdCam` 第一个 key 对准它 |
| HUD 三件套 | `NavHud`（内部 `NextTurnCard`/`SpeedBadge`/`EtaCard`），数据用 `NavInfo`（从 `route.turns` 和 `cam.u` 算） |
| POI 卡片群像 | `PoiCards`（`anchors` 的 `appearFrame` 自己算，比如路线 `progress` 走到某个 POI 的 `u` 对应的帧） |
| 背景车流 / 颗粒 | `Traffic`（不传 `vehicles` 自动生成）、`Dust`（追车镜传 `camera` 让颗粒朝向它） |
| 后处理 | `CityEffects`（放 `CityStage` children 最后一项），追车一般 `dof=false`、俯视定场可以 `dof=true` |
| 字幕 | `CityCaptions`（`captions tail maxChars`） |

## 3. 字幕

- 每镜都放 `<CityCaptions captions={captionsOf("镜号")} />`，放在最上层。
- 追车镜 HUD 占了左上/右上/左下，字幕在底部居中不冲突；俯视镜 POI 卡片可能贴近底部，字幕出现时注意卡片别压到字幕区（底部 ~160u 以内）。

## 性能预算

Lambda 上是 CPU 渲染（SwiftShader）。本机实测（1080p30，并发 4）：追车镜（建筑+地面关阴影、1 条路面光带、1 辆车、背景车流、Bloom+Vignette+SMAA）与俯视镜（建筑+地面开阴影、发光路线管+粒子、Bloom+DoF+Vignette+SMAA）的量级和「科技商务舞台」的 3D 镜头接近（约 0.3～0.6 s/帧，软件渲染）；Lambda 约再乘 2.5。

- 建筑/地面/路灯/背景车流全部是 `InstancedMesh`，不要逐个摆 `<mesh>`。
- 追车镜建议 `CityGround`/`CityBuildings` 的 `shadows={false}`（省约 30%），俯视定场镜可以开。
- `CityEffects` 的 `dof`/`bloom`/`vignette`/`grain`/`smaa` 按需关闭；成本不够时按顺序砍：`dof` → 建筑阴影 → `Dust` 数量 → `Traffic density`。
- **3D 镜头合计 ≤ 30 秒 / 片**。

## 4. 性能和坑

- `CityStage` 的 children 是 WebGL 树：只放组件库的道具；不要放 `<div>`、不要放 `<Sequence>`（要放必须 `layout="none"`）。
- `Vehicle` 的轮子转角用 `state.distance`（`chaseCam` 的 `carDistance`，frame 的纯函数），不要自己用 `useRef`/`useFrame` 累加——累加值依赖"上一次渲染的历史"，Remotion 任意跳帧渲染或倒放预览时会和正常顺序渲染的结果不一样，这是这个画风最容易踩的确定性坑。
- 后处理合成器（`CityEffects` 内部）必须在 `useMemo` 里同步 `new EffectComposer(...)`、`useFrame(priority 1)` 里 `composer.render(delta)`，再在 `useEffect` 里 `advance(performance.now())` 补一帧；不要换成 `@react-three/postprocessing` 的 `<EffectComposer>` JSX 包装——它在 `useEffect + setState` 里才真正创建合成器，这一轮 `advance()` 早跑完了，首帧会什么都不画（截图在合成器出现之前就拍了）。
- `ShaderMaterial`/`onBeforeCompile` 的 uniform 必须用 `new THREE.ShaderMaterial(...)` 或 `material.onBeforeCompile` 里 `shader.uniforms.xxx = uniforms.xxx` 建一次、按帧改 `.value`；不要在 JSX 里写 `uniforms={{...}}`——每次渲染都会创建新对象，three.js 靠引用判断要不要重新绑定，引用变了 GPU 侧追不上。
- GLSL 字符串里 `#include <xxx_fragment>` 必须自己独占一行（不能和别的代码拼接在同一行），GLSL 预处理器按行识别。
- 组件文件名不要在 macOS（HFS+/APFS 默认大小写不敏感）上和别的小写 util 文件撞名，否则其中一个会在某些工具链下被覆盖——这个坑在原型开发阶段真实踩到过。
- 所有贴图（如果自己扩展道具要加贴图）走 `staticFile`，不要外链图片。
- 不要在镜头里 `new THREE.Vector3()`、不要 `useState` 驱动动画、不要 `useFrame` 驱动车辆/相机（只有 `CityEffects` 内部的合成器渲染用 `useFrame`，那是基础设施不是动画）。

## 跨镜转场

- 镜头之间的转场由平台插入：Root 的 `TransitionSeries` 按分镜 `storyboard.scenes[].transition`（不写则用 `kit.json` 的 `transitions.default` = `cyanSweep`）从 kit 的 `PRESENTATIONS` 取演示组件，长度 `TRANSITION_FRAMES`（18 帧 = 0.6 秒）。可选：`cyanSweep`（青色亮带扫过）、`nightDip`（灭到夜空底色再升起）。没有叠化和黑帧。
- 转场期间上一镜**停在最后一帧**、下一镜从第 0 帧开始播：镜头组件**不要**自己在结尾淡出、在开头淡入；最后一帧要是完整画面。
- 另有平台通用转场 `fade`、`dipWhite`、`dipBlack`、`slide`、`slideUp`、`wipe`、`zoomIn`（formats.md），画风自带的优先。
- `CityCaptions` 在最后一句 `to` 之后 ≤ 0.7 秒自己消失。
- `BACKDROP = PAL.bg`（`"#070a14"`）是整片垫底色。

## 5. 不要用

- 不要在 `CityStage` 里裸写 `<mesh>` / `<meshStandardMaterial>` / 灯；要新道具先在组件库里用 `roundedPlane`/`buildRouteRibbonGeometry`/`cameraQuaternion` 一类底层工具包一个。
- 不要用 drei 的 `Text`、`Html`、`Environment preset`、`Stage`、`Float`、`Sparkles`、`Stars`、`Cloud`、`MeshTransmissionMaterial`、`MeshReflectorMaterial`。
- 不要 `useFrame` 驱动动画、`clock`、`Math.random()`、`Date.now()`、CSS 动画 / transition。
- 不要在镜头代码里自己写 `TransitionSeries`、自己做淡入淡出或插黑帧。
- 不要外链图片和网络字体。
- 不要在同一镜里混用 `chaseCam` 和 `birdCam`。

## 6. 竖屏【推】

- DOM 尺寸全部乘 `u`（竖屏 u = 宽 / 1080）；`CityCaptions` 竖屏自动离底 220u、最宽 90% W。
- `chaseCam`/`birdCam` 的世界单位参数（`back`/`height`/`ahead`/`dist`/`el`）是按横屏推断的，竖屏建议把 `fov` 调大、`back`/`height` 缩小一些让车/城市能进画面，组件库没有自动适配。
- `NavHud` 三张卡横屏左右分布，竖屏建议改成纵向堆叠（自己在 DOM 层重新摆位置，组件参数不变）。
