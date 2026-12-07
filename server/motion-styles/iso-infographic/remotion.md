# film-iso-infographic · Remotion 实现

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 组件库位置

- `slate-remotion init` 会把组件库复制到工程的 `src/kit/iso/`，字体放进 `public/fonts/`。
- **组件库文档**：`input/styles/film-iso-infographic/kit/SKILL.md`，工程里也有一份 `remotion/src/kit/iso/SKILL.md`。写镜头前读完。
- **示范镜头**：`input/styles/film-iso-infographic/demo/`，包括 `shots.tsx`、`Demo.tsx`（Main，3 镜 × 5 秒）、`Gallery.tsx`（KitGallery，示范没用到的部件）。照它们的写法拼镜头。
- **渲染约束**：画面全部是 DOM + SVG，不用 WebGL / ThreeCanvas，可多页并行渲染。画面只由 `useCurrentFrame()` 决定。

## 文件结构

| 文件 | 内容 |
|---|---|
| `theme.ts` | `W H U`、`SAFE` `CAPTION_TOP` `CONTENT`、`PAL` `ROLE`、`tri()`、`CN` `NUM`、`TYPE` |
| `motion.ts` | `BEAT TIMING EASE`、`prog env part reveal`、`EnterSpec ExitSpec`、`countUp fmtNum`、`camAt useCamera zoomCam`、`scatter` |
| `engine.tsx` | `IsoEngine`（投影、三色调着色、拓扑深度排序、SVG 输出），一般不直接用 |
| `scene.tsx` | `IsoScene`、`useIso`、`defineIsoPart`、`renderWorld` |
| `world.tsx` | `Plinth Plate Block Steps Cylinder Cone Sphere Prism Shape Pipe IsoArrow LayerStack Cutaway Route Tree Person Group IsoText Draw` |
| `overlay.tsx` | `IsoLabel Leader TermCard StatNumber IsotypeRow ProgressBar RoadMap TrackRing Inset CutLine Hatch PageHeader ShotTitle LegendCard HaloText` |
| `icons.tsx` | `cube chip person server doc coin drop bolt sun` |
| `stage.tsx` | `IsoFrame IsoGround SafeGuides FadeCream` |
| `chapter.tsx` | `ChapterCard` |
| `captions.tsx` | `IsoCaptions`、`captionsFromChars` `captionsFromLines` `buildCaptionPages` |
| `transitions.tsx` | `creamFade() isoPush() isoTiming() TRANSITION_FRAMES PRESENTATIONS`（平台跨镜转场表） |
| `audio.tsx` | `Bgm`、`Voiceover`（在 Slate 里不用） |

## 风格规则 → 组件对应

### 地面与底座

- 米色点阵地面（`#F2E6D0`）：`IsoFrame` / `IsoGround`。地面常驻，字体就绪后才渲染。
- 漂浮底座与地层：`Plinth`，`strata={STRATA.tech}` 等。

### 平涂三色调立体物

- 部件：`Block` `Cylinder` `Cone` `Sphere` `Prism` `Shape` `Steps` `Plate`。
- 颜色参数接受三色调数组（`PAL.red`）或单个基色字符串（自动 `tri()`：顶面提亮 20%，暗面压 22%）。

### 细节与强调

- 窗格、机柜细节：`detail="windows"`、`detail="rack"`。
- 指示灯闪烁：`blink`。
- 保持重点状态：`keep`。

### 颜色

- 调色板：`PAL`。
- 角色映射：`ROLE`（`subject` 红、`water` 蓝、`nature` 绿、`earth` 土……）。

### 管道、路线与结构

- 管道生长与流动：`Pipe`，`grow={{at}}`、`flow={{at, color: ROLE.water}}`。自动切成 ≤ 1.4 单位的段，避免深度穿插。
- 剖切：`Cutaway` + `CutLine` + `Hatch`。
- 层叠：`LayerStack`。
- 路线：`Route` / `RoadMap` / `IsoArrow`。

### 信息层（细墨线）

- 标注针：`IsoLabel`（`pos` `title` `count={{to}}` `unit` `at` `dir` `up`）。
- 引线：`Leader`。
- 术语卡：`TermCard`（`term` `plain` `x` `y` `pointTo={{pos}}` `at`）。白话超 15 字会在控制台警告。
- 跟踪圈：`TrackRing`。
- 局部放大框：`Inset`。
- 发光文字：`HaloText`。

### 数字栏

- 部件：`StatNumber`、`IsotypeRow`（图标来自 `icons.tsx`）、`ProgressBar`、`LegendCard`。
- 计数上涨：`countUp` / `fmtNum`。

### 页眉、标题与地面文字

- 页眉：`PageHeader no total title`。
- 镜头标题：`ShotTitle`。
- 章节标题卡：`ChapterCard`。
- 地面文字：`IsoText`。

### 点缀

`Tree`、`Person`、`Group`。

### 入场

- `enter={{ at, mode: "rise" }}`（秒）。
- 节奏常量：`BEAT` `TIMING` `EASE`。

### 相机

- `useCamera([{t,x,y,z,k}, …])`：inOut 缓动 + 对数变焦。
- 全景 k 30–45，站点 k 45–80，特写 k ≥ 100。
- `anchor` 默认 `[960, 485]`。放数字栏时改为 `anchor={[640, 520]}`。
- 推近快捷函数：`zoomCam`。

### 安全区

- `SAFE`、`CONTENT`、`CAPTION_TOP = 910`。
- 调试用 `<IsoFrame guides>`，交付前关掉。

### 跨镜转场

- 镜头之间的转场由平台插入：Root 的 `TransitionSeries` 按分镜 `storyboard.scenes[].transition`（不写则用 kit.json `transitions.default` = `creamFade`）从 `PRESENTATIONS` 取演示组件，长度 `TRANSITION_FRAMES`（18 帧）。可选：`creamFade`（换舞台）、`isoPush`（推进）、`isoPull`（拉远）。
- 转场期间上一镜**停在最后一帧**、下一镜从第 0 帧开始播，所以镜头组件**不要**自己在结尾淡出、在开头淡入；最后一帧就是定格画面，要是完整构图。下一镜开头约 0.4 秒会被转场部分遮住，这段里不放关键文字。
- 另有平台通用转场 `fade`、`dipWhite`、`dipBlack`、`slide`、`slideUp`、`wipe`、`zoomIn`（formats.md），画风自带的优先，制作模式要求闪白、推入这类节奏时再用。
- 镜内（同一镜里换章节）仍可用 `ChapterCard`、`FadeCream`；`creamFade()` / `isoPush()` / `isoTiming()` 只给平台 Root 用，镜头代码里不要自己写 `TransitionSeries`。

## IsoScene 子元素两类规则（最重要）

1. **世界部件**（`Plinth`、`Block`… 及 `defineIsoPart` 组合件）
   - 被读取参数、深度排序后画成一层 SVG。
   - 不能用 hooks，不能放在 `IsoScene` 外，否则直接报错。
2. **其它 React 元素**（`IsoLabel`、`TermCard` 或自定义组件）
   - 按顺序画在世界上面。
   - 用 `pos={[x,y,z]}` 指世界点（内部 `useIso()` 投影）。
   - 放在 `IsoScene` 外时用 `screen={[px,py]}`。

组合件写法如下，渲染函数是纯函数，时间从 `ctx.t` 读：

```tsx
const Rack = defineIsoPart<{ x: number; y: number; hot?: boolean; at: number }>("Rack", ({ x, y, hot, at }, ctx) => (
  <Block x={x} y={y} w={1} d={1.1} h={2.1} color={hot ? ROLE.subject : PAL.graphite} detail="rack" blink enter={{ at, mode: "rise" }} keep={hot} />
));
```

**深度排序注意**：包围盒互相穿插时会出错。让它们不相交，或拆成小段。

## 在 Slate 里怎么拼每一镜（与组件库文档不同处以这里为准）

- **每镜一个组件**：写在 `remotion/src/scenes/NN/index.tsx`，`export default`。不写 `Film`、`Series` 整片结构，整片由生成的 `src/Root.tsx` 按分镜串起来。
- **每镜自己包外框、放字幕**：

```tsx
import React from "react";
import { IsoFrame, IsoScene, IsoCaptions, Plinth, Block, IsoLabel, PAL, useCamera, captionsFromChars } from "../../kit/iso";
import { wordsOf } from "../../slate/captions";

export default function Scene() {
  const cam = useCamera([{ t: 0, x: 0, y: 0, z: 0.5, k: 38 }, { t: 5, x: 0, y: 0, z: 0.5, k: 42 }]);
  return (
    <IsoFrame>
      <IsoScene camera={cam} id="s01">
        <Plinth x={-7} y={-5} w={14} d={10} />
        <Block x={-2} y={-2} w={3} d={3} h={2.4} color={PAL.stone} enter={{ at: 0.3 }} />
      </IsoScene>
      <IsoLabel pos={[0, 0, 2.4]} title="水厂" at={1.2} />
      <IsoCaptions captions={captionsFromChars(wordsOf("01"), 0)} />
    </IsoFrame>
  );
}
```

- **字幕组件**
  - 写法：`<IsoCaptions captions={captionsFromChars(wordsOf("NN"), 0)} />`。
  - `wordsOf("NN")` 给出这一镜配音的逐字时间，相对镜头开头。
  - 字幕框在最后一句结束后 0.7 秒内自己消失（镜头末帧会在跨镜转场里被定住，框不能留在上面）；不要传 `hold="end"`。
- **不要用的组件**：声音组件 `Bgm`、`Voiceover` / `Voice` 等（组件库文档第 8.6 节）。配音和背景音乐由 `slate-compose` 合成。
- **章节标题卡与转场**：`ChapterCard`（文档第 8.4 节）在镜头内部用；跨镜转场由平台按分镜 `transition` 插入（见「跨镜转场」），镜头组件不自己做结尾淡出 / 开头淡入，镜头开头保留地面。
- **用户图片**：`<Img src={staticFile("images/i01.png")} />`，放在覆盖层里，配合 `IsoLabel`、`Leader` 或 `Inset` 标注。
