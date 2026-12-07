---
name: remotion-city-3d
description: 「3D 城市」Remotion + three.js 组件库的组件清单和接口：城市生成（街区网格、建筑实例化、立面 shader）、路线（曲线、追车/俯视两套相机、发光路线）、车辆、背景车流与颗粒、舞台（灯光/环境/雾/后处理）、HUD（导航卡）、POI 卡片、字幕、转场。
---

# city-3d 组件库

做片时在 `src/kit/city-3d/`，镜头里 `import { … } from "../../kit/city-3d";`。全部按 `useCurrentFrame()` 计算，可任意跳帧，没有 `useFrame` 驱动动画（后处理合成器内部例外，见 `three/env.tsx` 的注释）。时间参数一律是**秒**；3D 尺寸是**世界单位**（约等于米：街区格距默认 60、道路半宽 10、车长约 4.7）；DOM 尺寸是**像素**（乘 `useStage().u`，短边 / 1080）。

## 0. 两套机位，先想清楚用哪个

- **追车（`chaseCam` + `Vehicle`）**：沿一条路线走一遍，表达"这条路怎么走""配送路径""从 A 到 B"。镜头贴着车后上方，车、HUD（下一个转弯/速度/到达时间）、路面光带都在画面里。
- **俯视（`birdCam` + `RouteTube` + `PoiCards`）**：看全局、点出几个站点。相机像无人机一样绕城市一点环绕，路线像被一笔画出来，经过的站点弹出卡片。
- 一镜只选一套；两套共用同一个 `generateCity` 的城市数据和同一条 `buildRoute` 的路线。

## 1. 镜头标准写法（追车）

```tsx
import React from "react";
import {
  generateCity, buildRoute, chaseCam, CityStage, CityEffects, CityGround, CityBuildings, CityLamps,
  RouteRibbon, Vehicle, TailTrail, Traffic, Dust, NavHud, CityCaptions, useShotTime,
} from "../../kit/city-3d";
import { captionsOf } from "../../slate/captions";

const ROUTE_NODES: [number, number][] = [[-2, -5], [-2, -1], [1, -1], [1, 2]]; // 街道坐标（格数）
const CITY = generateCity({ routeNodes: ROUTE_NODES });
const ROUTE = buildRoute(ROUTE_NODES);

export default function Shot() {
  const T = useShotTime();
  const cam = chaseCam(T.f, { fps: T.fps, route: ROUTE, seconds: T.dur, back: 11, height: 5.5, ahead: 20 });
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
        <Dust count={200} camera={cam} center={[cam.carPos[0], 8, cam.carPos[2]]} />
        <CityEffects bloom vignette grain={0.06} />
      </CityStage>
      <NavHud nav={{ nextTurn: { dir: "left", distance: 120, street: "Rue de Vaugirard" }, destStreet: "终点", thenDistance: 400, thenDir: "right", totalDistance: ROUTE.length, remaining: (1 - cam.u) * ROUTE.length, speedKmh: 40 + cam.speedN * 30, arrived: cam.u >= 0.995 }} />
      <CityCaptions captions={captionsOf("01")} />
    </>
  );
}
```

## 2. 镜头标准写法（俯视 + POI）

```tsx
import React from "react";
import { generateCity, buildRoute, birdCam, CityStage, CityEffects, CityGround, CityBuildings, CityLamps, RouteTube, PoiCards, CityCaptions, useShotTime } from "../../kit/city-3d";

const NODES: [number, number][] = [[-5, 3], [-5, -1], [0, -1], [0, -4]];
const CITY = generateCity({ routeNodes: NODES });
const ROUTE = buildRoute(NODES);
const KEYS = [
  { p: 0, az: -50, el: 24, dist: 420, target: [-160, 10, 48] as [number, number, number] },
  { p: 1, az: 30, el: 46, dist: 560, target: [0, 10, -80] as [number, number, number] },
];

export default function Shot() {
  const T = useShotTime();
  const cam = birdCam(T.f, { fps: T.fps, seconds: T.dur, keys: KEYS });
  const progress = T.p(0.6, T.dur - 1.2);
  return (
    <>
      <CityStage camera={cam} shadows>
        <CityGround city={CITY} />
        <CityBuildings city={CITY} />
        <CityLamps city={CITY} />
        <RouteTube route={ROUTE} progress={progress} />
        <CityEffects bloom dof focusDistance={cam.position[1] * 1.4} vignette />
      </CityStage>
      <PoiCards camera={cam} frame={T.f} fps={T.fps} anchors={[]} />
      <CityCaptions captions={[]} />
    </>
  );
}
```

图层顺序都一样：`CityStage`（3D：地面/建筑/路灯/路线/车/车流/颗粒/后处理）→ DOM 层（`NavHud` 或 `PoiCards`，用同一个 `cam` 投影）→ `CityCaptions`（永远最上层）。

## 3. 主题和工具（theme.ts、motion.ts）

| 名字 | 说明 |
|---|---|
| `PAL` | `bg #070a14` `bgLift #0b1430` `ground #04060b` `road #030408` `sidewalk #12141c` `facade`（8 色立面色板数组）`windowWarm #FFC98A` `windowCool #8FD0FF` `beacon #FF4A3C` `route #35D6FF`（签名色，不换）`text` `dim` `mute` `line` `glass` `glassBorder` `ink` |
| `ACCENTS` | HUD / POI 高亮可换色：`cyan`（默认，同路线色）`amber` `coral` `lime` |
| `useAccent()` / `AccentContext` | 当前 HUD 强调色（`NavHud`、`PoiCards` 内部用；镜头一般不用传） |
| `FONT.ui` | Noto Sans CJK SC |
| `TYPE` | 字号阶梯（× u）：`kicker 22` `title 88` `h2 52` `body 32` `label 24` `value 64` `caption 40` `big 220` |
| `useStage()` | `{W, H, u, portrait, cx, cy}` |
| `rgba(hex,a)` `mix(h1,h2,t)` | 颜色工具 |
| `clamp lerp seg ss eo ei eio eo5 back` | 夹紧、插值、区间进度、缓动族（`back` 是卡片落位用的快出带过冲） |
| `rnd(seed)` `hash(x)` `mulberry32(seed)` `range(rng,a,b)` `pick(rng,arr)` | 确定性随机；`mulberry32` 用于模块顶层一次性生城市，`rnd`/`hash` 用于渲染期间 |
| `TIMING` `beat(n)` | 节拍参考（100 BPM） |
| `useShotTime()` | `{t, f, fps, dur, p(a,d,ease)}` |

## 4. 路线（three/route.ts、three/routeFx.tsx）

| 名字 | 说明 |
|---|---|
| `buildRoute(nodesGrid, {pitch?, laneOffset?})` → `RouteSpec{curve,length,turns}` | 由网格节点 `[i,j][]`（街道坐标）生成平滑曲线；`turns` 是每个转弯的距离 / 方向 / 坐标，喂 `NavHud` |
| `routeStateAt(route,u)` → `{pos,tangent,right,heading,curvature}` | 曲线上 u∈[0,1] 处的几何状态 |
| `routePointAt(route,u,out?)` → `Vector3` | 曲线上的点（给 POI 锚点、`Callout` 一类自定义标注用） |
| `drivingProgress(x,easeIn?,easeOut?)` | 0~1 时间 → 带软起步/软收尾的路程进度（像真车），`chaseCam` 内部用 |
| `drivingSpeedN(x,...)` | 同一组参数的归一化速度 0~1 |
| `buildRouteRibbonGeometry(route,width,y,segments?)` | 沿路线的带状几何（`RouteRibbon`、`TailTrail` 内部用，自定义路面特效时也能直接用） |
| `RouteTube` | `route` `progress`(0~1) `radius?=0.5` `glowRadius?=1.8` `color?=PAL.route` `particles?=160` | 俯视用：核心发光管 + 外发光 + 地面光带 + 沿线流动粒子 + 画笔头，按 `progress` 截断揭示 |
| `RouteRibbon` | `route` `carU` `width?=5` | 追车用：贴地车道光带，车经过的地方亮、车后面渐渐暗，带流动箭头纹样 |

## 5. 相机（three/camera.ts）

`CameraState = {position:[x,y,z], target:[x,y,z], fov, roll?}`。同一个对象给 `CityStage camera` 和 DOM 层的投影函数。

| 名字 | 说明 |
|---|---|
| `chaseCam(frame, {fps, route, seconds, startU?=0, endU?=1, start?=0, back?=11, height?=5.5, ahead?=20, fov?=50, lean?=1})` → `{position,target,fov,roll,u,carPos,carHeading,carCurvature,carDistance,speedN}` | 追车：car 沿路线 startU→endU 走，camera 贴后上方；起步/收尾用 `drivingProgress` 软起软停。返回值直接喂 `Vehicle`/`RouteRibbon`/`NavHud` |
| `birdCam(frame, {fps, seconds, start?=0, keys, dollies?})` | 俯视：`keys: {p(0~1), az, el, dist, target, fov?}[]` 用 Hermite 样条插值出平滑环绕；`dollies: {frame,point,strength?}[]` 让目标点在给定帧附近短促拉向一个点（POI 卡片弹出时用），其余时间自动淡出 |
| `cameraKeys(frame, fps, [[秒,CameraState]…], ease?)` | 固定机位之间切换式运镜（不常用，俯视优先用 `birdCam`） |
| `project3D(point, cam, W, H)` → `{x,y,depth,visible}` | 世界点 → 屏幕像素 |
| `useProject(cam,W,H)` | → `(p) => {x,y,visible}` |
| `cameraQuaternion(cam, outQuat)` | 相机朝向四元数（billboard 面片用；`Dust` 内部已经用了） |
| `lerpCam` `lerpV3` `applyCamera` | 底层工具 |

## 6. 城市（three/city.tsx）

| 名字 | 说明 |
|---|---|
| `generateCity({seed?, grid?=6, pitch?=60, roadHalfWidth?=10, sidewalk?=3, density?=1, parkChance?=0.09, routeNodes?, landmarks?})` → `CityData` | 纯函数生成一座确定性夜城：`buildings`（含 6 座默认地标塔）、`lamps`、`parks`、`pitch` 等。传 `routeNodes`（和 `buildRoute` 同一批）：路线经过的街区建筑会压低，保证视觉通透 |
| `CityGround` | `city` `size?` | 地面：procedural shader 画出道路、人行道、路口标线、斑马线，零贴图 |
| `CityBuildings` | `city` `shadows?=true` | 建筑实例化 + 立面 shader：按实例属性决定窗格明暗、冷暖色温、玻璃塔、三色 LED 边、屋顶描边 |
| `CityLamps` | `city` | 路灯：杆 + 暖色灯泡 + 地面光晕（"warm city lights" 的主要来源） |
| `makeFacadeMaterial()` / `makeGroundMaterial(city)` | 自己扩展道具时复用同一套 shader 的底层工具 |

网格预算（每镜）：建筑一个 `InstancedMesh`（成本只看可见区域，默认 grid=6 产生约 400～700 个实例，软件渲染下仍是一个 draw call）、地面一个、路灯三个实例组；追车镜一般关 `CityBuildings`/`CityGround` 的阴影（`shadows={false}`），俯视定场镜可以开。

## 7. 车辆、车流、颗粒（three/vehicle.tsx、three/traffic.tsx）

| 名字 | 说明 |
|---|---|
| `Vehicle` | `state:{position,heading,curvature,speedN,distance}` `color?="#1247a0"` `scale?=1` | 程序化跑车：车身姿态由 `state` 整体驱动，`distance`（累计弧长）决定轮子转角——必须用 `chaseCam` 返回的 `carDistance`，不要自己用 ref 累加（破坏确定性） |
| `TailTrail` | `route` `u` `width?=2.2` `color?` | 车后的地面光迹，`u` 传 `chaseCam` 的 `u` |
| `generateTraffic(city, {seed?, density?})` → `TrafficVehicle[]` | 按城市道路网格生成确定性背景车流 |
| `Traffic` | `city` `vehicles?` `seed?` `density?` | 背景车流：灯光色块（不是建模车），不传 `vehicles` 就按 `seed`/`density` 自己生成 |
| `Dust` | `count?=220`(≤400) `center?` `box?` `size?=0.12` `color?` `opacity?=0.5` `speed?=0.18` `seed?` `camera?` | 漂浮颗粒；传 `camera` 让面片朝向它（追车镜建议传） |

## 8. 舞台（three/env.tsx）

| 名字 | 说明 |
|---|---|
| `CityStage` | `camera` `fogNear?=140` `fogFar?=900` `shadows?=true` `envIntensity?=0.5` `warmIntensity?=0.3` `children` | CSS 夜空背景 + `ThreeCanvas`（dpr 1、无抗锯齿、alpha）+ `RoomEnvironment` 程序环境贴图 + 两盏方向光 + 雾；`children` 放城市/路线/车/车流/颗粒和最后一项 `CityEffects` |
| `CityEffects` | `bloom?=true` `dof?=false` `focusDistance?=40` `focusRange?=24` `bokehScale?=2.4` `vignette?=true` `grain?=0.08` `smaa?=true` | 后处理链，放 `CityStage` 的 children 最后一项；合成器用 `useMemo` 同步建好 + mount 后手动 `advance()` 一次（见文件内注释：不要换成 `@react-three/postprocessing` 的 `<EffectComposer>` JSX，那个在 `useEffect+setState` 里建合成器，首帧会来不及） |
| `BACKDROP` | `PAL.bg`，整片转场底色，Root 用 |

## 9. DOM 层：导航 HUD（Hud.tsx）—— 追车镜用

| 名字 | 说明 |
|---|---|
| `NavHud` | `nav:NavInfo` `a?=1` | 一次性放下一转弯卡 + 速度徽章 + 到达时间卡，内部已经错开淡入 |
| `NavInfo` | `{nextTurn: {dir,distance,street}\|null, destStreet, thenDistance, thenDir, totalDistance, remaining, speedKmh, arrived}` | 喂给 `NavHud` 的数据；`nextTurn`/`thenDistance` 一般从 `route.turns` 和 `cam.u` 算 |
| `NextTurnCard` / `SpeedBadge` / `EtaCard` | 各自单独的 props（见文件），需要自定义布局时单独用 |

## 10. DOM 层：POI 卡片（PoiCards.tsx）—— 俯视镜用

| 名字 | 说明 |
|---|---|
| `PoiCards` | `anchors:PoiAnchor[]` `camera` `cameraAt?` `frame` `fps` | 按世界坐标锚点投影，自动挑一个不挡住别的锚点、不和其他卡重叠的屏幕偏移；`cameraAt(frame)` 相机在动时传，用于选位时重新投影 |
| `PoiAnchor` | `{poi:Poi, point:[x,y,z], appearFrame}` | `appearFrame` 由调用者决定（比如 `RouteTube` 的进度走到这个 POI 的 u 时） |
| `Poi` | `{id,name,tag?,distance?,rating?,desc?,offset?}` | `offset` 不传就自动避让 |
| `PoiCard` | 单张卡的底层组件，自定义布局时单独用 |

## 11. 字幕（Captions.tsx）

- `<CityCaptions captions={captionsOf("NN")} tail?=0.4 maxChars?=22 size?>`：底部居中的深色玻璃胶囊，左边一道路线青短杠；分页、出入场规则和「科技商务舞台」的字幕完全一致。
- `buildCaptionPages(lines, maxChars)` 自己分页时用。

## 12. 转场（transitions.tsx）

- `PRESENTATIONS`：`cyanSweep`（默认，青色亮带从左到右揭开下一镜）、`nightDip`（上一镜灭到夜空底色、下一镜从下方升起带一瞬暖光）；`TRANSITION_FRAMES = 18`；`BACKDROP = PAL.bg`。平台在 Root 里用，镜头里不用。

## 13. 性能和坑

- `CityStage` 的 children 是 WebGL 树：只放组件库的道具；不要放 `<div>`。
- `EffectPass` 的 SMAA 放最后一道（已经封装在 `CityEffects` 里），不要自己再叠一层抗锯齿。
- `Vehicle` 的轮子转角用 `state.distance`（`chaseCam` 的 `carDistance`），不要自己用 `useRef` 累加速度——累加值依赖"上一次渲染结果"，跳帧渲染、倒放预览时会和正常顺序渲染不一致，这是这个画风最容易踩的确定性坑。
- 立面 shader、地面 shader 里 `#include <xxx_fragment>` 必须单独一行（不能和其它代码拼在同一行），GLSL 预处理器按行识别 `#include`。
- GLSL 字符串、组件文件名不要在 macOS 上和别的模块同名小写撞车（比如別把组件文件取名和某个小写 util 文件一样，HFS+ 默认大小写不敏感，会互相覆盖）。
- `generateCity` / `buildRoute` 放在组件外层（模块顶层）调用一次，不要放进镜头组件内部每次渲染都重算；它们是纯函数，结果可以模块级缓存。
- 追车镜 `CityGround`/`CityBuildings` 建议 `shadows={false}`（省约 30%，贴地看不出少了阴影）；俯视定场镜建议开阴影（看得出建筑投影，立体感更强）。
