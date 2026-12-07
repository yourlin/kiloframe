---
name: remotion-stage-3d
description: 「科技商务舞台」Remotion + three.js 组件库的组件清单和接口：舞台（灯、环境、反射地面）、相机预设与投影、玻璃面板、Logo 墙、光束、尘埃、讲台、时间轴、DOM 层的面板内容 / 数据卡 / 大数字 / 标注、字幕、转场。
---

# stage-3d 组件库

做片时在 `src/kit/stage-3d/`，镜头里 `import { … } from "../../kit/stage-3d";`。全部按 `useCurrentFrame()` 计算，可任意跳帧，没有 `useFrame`。时间参数一律是**秒**（镜头内 `T.t`）；DOM 尺寸是**像素**（乘 `useStage().u`，短边 / 1080）；3D 尺寸是**世界单位**（标准面板 4 × 2.4，相机离面板 10～14）。

## 1. 镜头标准写法

```tsx
import React from "react";
import {
  StageShot, Stage3D, GlassPanel, Podium, Beam, Dust, PanelContent, Title, Kicker, StageCaptions,
  dollyCam, useShotTime, PanelSpec, back, seg, eo,
} from "../../kit/stage-3d";
import { captionsOf } from "../../slate/captions";

export default function Shot() {
  const T = useShotTime();                 // T.t 秒、T.f 帧、T.fps、T.dur、T.p(a, d, ease)、T.beat(n)
  const cam = dollyCam(T.f, { fps: T.fps, seconds: 5.5,
    from: { position: [0, 4.6, 25], target: [0, 2.6, 0], fov: 34 },
    to: { position: [0, 3.1, 12.5], target: [0, 2.7, 0], fov: 34 } });
  const rise = back(seg(T.t, 0.5, 1.1));
  const panel: PanelSpec = { position: [0, 2.3 + 0.6 * rise, 0], size: [7.2, 3.4] };   // 3D 面板和 DOM 内容共用
  const a = eo(seg(T.t, 0.45, 0.95));
  return (
    <StageShot accent="#FFB347">                       {/* 底色、字体、唯一强调色 */}
      <Stage3D camera={cam}>                           {/* WebGL：灯、雾、地面反射内置；children 只放道具 */}
        <Podium position={[0, 0, 0]} size={[9, 0.35, 5.5]} />
        <GlassPanel {...panel} opacity={0.15 * a} edgeOpacity={0.85 * a} />
        <Beam position={[0, 12.5, -4]} height={13} bottom={4.2} intensity={0.7} />
        <Dust count={240} />
      </Stage3D>
      <PanelContent panel={panel} camera={cam} alpha={a} pad={96}>   {/* DOM：盒子 1440×680 贴到面板四角 */}
        <Kicker text="2026 · 年度客户大会" size={28} />
        <Title text="一句话标题" size={118} a={seg(T.t, 1.1, 1.7)} />
      </PanelContent>
      <StageCaptions captions={captionsOf("01")} />   {/* 永远最上层 */}
    </StageShot>
  );
}
```

图层顺序：`StageShot` → `Stage3D`（3D）→ DOM 层（`PanelContent` / `Callout` / `BigNumber` / `DataCard`…）→ `StageCaptions`。

## 2. 主题和工具（theme.ts、motion.ts）

| 名字 | 说明 |
|---|---|
| `PAL` | `bg #06070b` `floor #0b0d14` `lift #0e1322` `key #8FB4FF` `cool #3B4CCA` `glass #9FB8FF` `edge #D6E4FF` `tile #121620` `podium #0d1017` `text #E8EAF0` `dim #8A90A0` `mute #5C6272` `line` 9% 白 `ink` |
| `ACCENTS` | `amber #FFB347`（默认）、`coral #FF7A59`、`lime #B7F34A`、`cyan #5FD4FF` |
| `FONT.ui` | Noto Sans CJK SC |
| `TYPE` | `kicker 22` `title 96` `h2 60` `body 34` `label 24` `value 72` `caption 40` `big 280`（× u） |
| `labelStyle(px, weight=600, tracking=0.22)` | 小标签 CSS：大写、宽字距、等宽数字 |
| `useAccent()` | 当前强调色 |
| `useStage()` | `{W, H, u, portrait, cx, cy}` |
| `rgba(hex, a)`、`mix(h1, h2, t)` | 颜色工具 |
| `clamp lerp seg ss eo ei eio eo5` | 夹紧、插值、区间进度、平滑阶跃、三次缓出 / 缓入 / 缓入缓出、五次缓出（相机） |
| `back(t, s=1.2)` | **标准落位缓动**：快出、小过冲、马上停稳 |
| `hash(x)`、`rnd(seed)` | 确定性随机（不要用 Math.random） |
| `TIMING` | `bpm 120` `beat 0.5` `bar 2` `s8 0.25`（最短动作）`rise 0.6` `beamUp 1.2` `count 1.6` `dolly 4` |
| `beat(n)`、`onBeat(t)` | 第 n 拍的秒数；把秒吸附到拍 |
| `keys(t, [[秒, 值]…], ease=eio)` | 多段关键帧 |
| `useShotTime()` | `{t, f, fps, dur, p(a, d, ease), beat(n)}` |

## 3. 相机（three/camera.ts）

`CameraState = { position: [x,y,z], target: [x,y,z], fov }`。同一个对象给 `Stage3D camera` 和 DOM 层的投影函数。

| 名字 | 说明 |
|---|---|
| `dollyCam(frame, {fps, from, to, start?=0, seconds?=4, ease?=eo5})` | 推轨：from → to 整体插值 |
| `craneCam(frame, {fps, from, rise, tilt?, start?, seconds?, ease?})` | 升降：相机升 rise、目标点下压 tilt（默认 0.4 rise） |
| `orbitCam(frame, {fps, center, radius, height, startDeg?=0, degPerSec?=3, fov?=35, lookHeight?})` | 绕 center 缓慢环绕 |
| `cameraKeys(frame, fps, [[秒, CameraState]…], ease?=eio)` | 多段相机关键帧（横移跟随用它） |
| `lerpCam(a, b, t)`、`lerpV3(a, b, t)` | 插值 |
| `project3D(point, cam, W, H)` → `{x, y, depth, visible}` | 世界点 → 屏幕像素（纯数学，和画布完全一致） |
| `PanelSpec = {position, rotation?, size}` | 一块面板的摆放；`panelCorners(spec)` 四角、`panelPoint(spec, u, v, lift?)` 面板局部点（u, v 0~1 左上原点） |
| `projectPanel(spec, cam, W, H)` → `{corners, cx, cy, w, h, visible}` | 面板投影 |
| `quadMatrix3d(corners)` | 单位正方形 → 屏幕四边形的 CSS matrix3d（PanelContent 内部用） |

相机经验值：高度 3～4.5，目标点 y 1.6～2.7，fov 34～36；离面板 ≥ 8。

## 4. 舞台（three/stage.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `StageShot` | `accent?` `children` | 镜头外壳（DOM 根）：底色、字体、强调色上下文 |
| `Stage3D` | `camera` `accent?` `reflection?=true(0.45)` `fog?=true` `shadows?=true` `floor?=true` `envIntensity?=0.8` `children` | CSS 背景 + ThreeCanvas（dpr 1、无抗锯齿、ACES）+ RoomEnvironment + 三盏灯 + 地面；`children` 是 3D 道具。开反射时 children 自动画两遍（镜像副本） |
| `Floor` | `size?=160` `color?` `reflection?` | 地面（Stage3D 内置，一般不用单独放） |
| `Mirror` | `floorY?=0` `opacity?=0.35` `children` | 假反射容器（Stage3D 内置） |
| `useStageCtx()` / `useMirror()` | | 自己扩展道具时用：`{cam, accent}`；`{mirrored, k, shadows}`（副本里关阴影、乘不透明度） |
| `BACKDROP` | `"#06070b"` | 整片垫底色（Root 用） |

## 5. 道具（three/props.tsx）—— 全部放在 `Stage3D` 里

| 组件 | 参数 | 说明 |
|---|---|---|
| `GlassPanel` | `position` `rotation?` `size` `radius?=0.14` `tint?` `opacity?=0.14` `edge?` `edgeOpacity?=0.85` `rim?=0.6` `children?` | 悬浮玻璃面板：圆角平面、半透明、菲涅尔边、细亮边；不投影。文字在 DOM 层 `PanelContent` |
| `ImagePlane` | `src` `size` `position?` `rotation?` `opacity?` `radius?` | 一张 public/ 图片贴成圆角平面（contain、保色）；放进 `GlassPanel` 的 children，`position={[x, y, 0.02]}` |
| `LogoWall` | `position` `rotation?` `cols?=4` `rows?=2` `tile?=[1.6,1]` `gap?=0.18` `tiles` `reveal?=1` `tileColor?` `radius?` | Logo 墙；`tiles` 每格 `"images/i01.png"` 或 `{color}` 占位；`reveal` 0→1 逐格亮。格子 ≤ 12 |
| `Beam` | `position`（光源点）`height?=10` `top?=0.35` `bottom?=3.2` `color?` `intensity?=0.7` `lean?` | 体积光束（加法混合渐变面片，自动朝向相机）；≤ 3 束 |
| `Dust` | `count?=240`（≤400）`center?` `box?` `size?=0.06` `color?` `opacity?` `speed?=0.12` `seed?` | 尘埃：一个 InstancedMesh，匀速上升、朝向相机 |
| `Podium` / `Plinth` | `position`（底面中心）`size?=[6,0.5,4]` `radius?` `color?` `edge?` `rotation?` | 讲台 / 基座：圆角盒子，投影、接收阴影；`edge` 画一圈亮边 |
| `Pillar` | `position` `size?=[0.35,7,0.35]` `color?` `radius?` | 立柱 |
| `Timeline3D` | `position` `count` `gap?=2.4` `progress` `radius?=0.16` `color?` `accent?` | 时间轴：横杆 + 节点，`progress` 0→1 从左到右点亮 |
| `timelineNodes({position, count, gap})` | → `V3[]` | 节点世界坐标（给 `Callout anchor`） |
| `roundedPlane(w, h, r)` | → 几何（共享缓存） | 扩展道具时用 |
| `useImageTexture(src)` | → `Texture \| null` | public/ 图片 → sRGB 贴图，带 delayRender（three/texture.ts） |

网格预算：每镜 ≤ 10 个道具 + 1 个 `Dust`（`LogoWall`、`Timeline3D` 各算 1 个），光束 ≤ 3。

## 6. DOM 层（Overlay.tsx）—— 放在 `Stage3D` 之后、`StageShot` 里

| 组件 | 参数 | 说明 |
|---|---|---|
| `useProject(cam)` | → `(p) => {x, y, visible}` | 投影函数 |
| `PanelContent` | `panel` `camera` `ppu?=200` `pad?=48` `mode?="fit"\|"flat"` `shade?=0.35` `radius?=28` `alpha?` `style?` `children` | 面板内容盒：`panel.size × ppu` 像素的盒子，`fit` 用 matrix3d 精确贴到面板四角（默认），`flat` 只放中心不透视；`shade` 烟色遮罩让字可读。**盒里的字号按盒子像素给** |
| `Title` | `text` `kicker?` `x? y?` `size?` `weight?=600` `color?` `align?` `a?` | 标题（传 x/y 绝对定位，否则流式块）；`a` 0→1 淡入上升 |
| `Kicker` | `text` `size?` `color?` `dot?=true` | 小标签：大写宽字距，左边强调色小点 |
| `BigNumber` | `value` `from?=0` `t` `start?` `dur?=1.6` `decimals?` `prefix?` `unit?` `label?` `size?` `color?` `x? y?` `align?` | 大数字按帧计数（三次缓出），单位基线对齐，说明行在 60% 处落下 |
| `DataCard` | `label` `value` `unit?` `delta?` `a?` `width?` `size?` `boxed?` | 数据卡：标签 + 数值 + 变化量（强调色） |
| `CaseCard` | `name` `logo?`（颜色或图片路径）`line` `metric?` `metricLabel?` `a?` `size?` | 客户案例卡：Logo 章 + 名字 + 一句话 + 指标；放进 `PanelContent` |
| `Callout` | `anchor` `camera` `text` `sub?` `dx?=90` `dy?=-110` `a?` `size?` | 3D 锚点 → 折线引线 → 标签；锚点不可见时不画 |
| `fmt(n, decimals)` | | 千分位格式化 |

## 7. 字幕（Captions.tsx）

- `<StageCaptions captions={captionsOf("NN")} tail?=0.4 maxChars?=22 size?>`：底部居中的深色玻璃胶囊，左边一道强调色短杠；用 `@remotion/captions` 分页（句末必断，逗号处放不下才断）；框常驻只换字（新句左擦出 0.3 秒、旧句 0.2 秒淡走）；最后一句 `to` + 0.4 秒开始退、0.3 秒退完。
- `buildCaptionPages(lines, maxChars)` 自己分页时用。
- 竖屏时离底 220u、最宽 90% W；横屏离底 72u、最宽 80% W。

## 8. 转场（transitions.tsx）

- `PRESENTATIONS`：`beamWipe`（默认，亮光带从左到右揭开下一镜）、`dimCut`（上一镜灭到底色、下一镜升起带一瞬顶光）；`TRANSITION_FRAMES = 18`；`BACKDROP = "#06070b"`。平台在 Root 里用，镜头里不用。
