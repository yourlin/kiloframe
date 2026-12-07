---
name: remotion-iso-infographic
description: 「等距信息图」画风的 Remotion 组件库（remotion/src/kit/iso）。米色点阵地面上的漂浮沙盘，平涂三色调等距立体物，细墨线标注针、术语卡、Isotype 数量图标、路线图、剖切、字幕地图标签。按分镜拼镜头时先读这份文档。
version: 1.0.0
---

# 等距信息图 · Remotion 组件库

一块漂浮的等距沙盘：建筑和设备由**平涂三色块**构成（顶面亮、左面中、右面暗，立体物不描边），
**细墨线**只给信息图元素（标注针、引线、虚线路线、剖切线、跟踪圈），数量用**重复的小图标**摆出来，
外壳能**剖开**看内部。投影永远是真等距，镜头只平移和对数变焦，不旋转、不透视。

画面全部是 DOM + SVG（不用 WebGL / ThreeCanvas），可以多页并行渲染。画面只由 `useCurrentFrame()` 决定。

```ts
import { IsoFrame, IsoScene, Plinth, Block, IsoLabel, PAL, ROLE } from "../kit/iso";
```

---

## 1. 快速开始：一个镜头

```tsx
import React from "react";
import { Series, useVideoConfig } from "remotion";
import {
  IsoFrame, IsoScene, IsoCaptions, Bgm, Plinth, STRATA, Block, Cylinder, Pipe, Tree,
  IsoLabel, TermCard, PageHeader, PAL, ROLE, useCamera, captionsFromChars,
} from "../kit/iso";

const Station: React.FC = () => {
  const cam = useCamera([
    { t: 0, x: 0, y: 0, z: 0.5, k: 38 },
    { t: 5, x: 0, y: 0, z: 0.5, k: 42 },   // 5 秒缓推 10%
  ]);
  return (
    <IsoScene camera={cam} id="station">
      {/* —— 世界部件：自动深度排序 —— */}
      <Plinth x={-7} y={-5} w={14} d={10} strata={STRATA.tech} />
      <Block x={-2} y={-2} w={3} d={3} h={2.4} color={PAL.stone} detail="windows" enter={{ at: 0.3 }} />
      <Cylinder x={4} y={-1} r={1} h={2.6} color={PAL.stone} topColor={PAL.blue[0]} enter={{ at: 0.5, mode: "rise" }} />
      <Pipe path={[[4, 0, 0.4], [4, 1.5, 0.4], [1.02, 1.5, 0.4]]} grow={{ at: 0.9 }} flow={{ at: 1.5, color: ROLE.water }} />
      <Tree x={-6} y={3.8} />
      {/* —— 覆盖层：画在世界上面，pos 用世界坐标 —— */}
      <PageHeader no="02" total={8} title="水厂" />
      <IsoLabel pos={[4, -1, 2.6]} title="蓄水池" count={{ to: 3200 }} unit="吨" at={1.4} />
      <TermCard term="沉淀" plain="让泥沙自己沉到底" x={420} y={260} pointTo={{ pos: [-0.5, -0.5, 2.4] }} at={2.6} />
    </IsoScene>
  );
};

export const Film: React.FC = () => {
  const { fps } = useVideoConfig();
  return (
    <IsoFrame>                                   {/* 地面常驻、字体就绪后才渲染 */}
      <Series>
        <Series.Sequence durationInFrames={5 * fps}><Station /></Series.Sequence>
      </Series>
      <IsoCaptions captions={captionsFromChars(voiceWords, 0)} hold="end" />   {/* 整片一条字幕轨 */}
      <Bgm src="bgm-calm.mp3" voice={[[0.4, 4.6]]} />
    </IsoFrame>
  );
};
```

完整示范：`src/demo/Demo.tsx`、`src/demo/shots.tsx`（Main，3 镜 × 5 秒）；
示范没用到的部件：`src/demo/Gallery.tsx`（KitGallery）。

---

## 2. 文件结构

| 文件 | 内容 |
|---|---|
| `theme.ts` | 画幅 `W H U`、安全区 `SAFE` `CAPTION_TOP` `CONTENT`、调色板 `PAL` `ROLE`、`tri()`、字体 `CN` `NUM`、字号 `TYPE` |
| `motion.ts` | 节奏 `BEAT TIMING EASE`、`prog env part reveal`、入场/退场/强调 `EnterSpec ExitSpec`、数字 `countUp fmtNum`、相机 `camAt useCamera zoomCam`、`scatter` |
| `engine.tsx` | 等距引擎 `IsoEngine`（投影、三色调着色、拓扑深度排序、SVG 输出），一般不直接用 |
| `scene.tsx` | `IsoScene`、`useIso`、`defineIsoPart`（组合件）、`renderWorld` |
| `world.tsx` | 世界部件：`Plinth Plate Block Steps Cylinder Cone Sphere Prism Shape Pipe IsoArrow LayerStack Cutaway Route Tree Person Group IsoText Draw` |
| `overlay.tsx` | 覆盖层：`IsoLabel Leader TermCard StatNumber IsotypeRow ProgressBar RoadMap TrackRing Inset CutLine Hatch PageHeader ShotTitle LegendCard HaloText` |
| `icons.tsx` | Isotype 图标：`cube chip person server doc coin drop bolt sun` |
| `stage.tsx` | `IsoFrame IsoGround SafeGuides FadeCream` |
| `chapter.tsx` | `ChapterCard` 章节标题卡 |
| `captions.tsx` | `IsoCaptions`、`captionsFromChars` `captionsFromLines` `buildCaptionPages` |
| `transitions.tsx` | `creamFade() isoPush() isoTiming() TRANSITION_FRAMES PRESENTATIONS`（平台跨镜转场表） |
| `audio.tsx` | `Bgm`（淡入淡出 + 配音下压）、`Voiceover` |

---

## 3. 坐标、相机与两类子元素

**世界坐标**：x 向屏幕右下，y 向屏幕左下，z 向上；单位任意（一般 1 单位 ≈ 1 米或一格）。
投影：`sx = (x − y)·cos30°·k`，`sy = ((x + y)/2 − z)·k`。离观众越近 `x + y + z` 越大。
观众能看到的是**顶面、+y 面（左前）、+x 面（右前）**。

**相机** `camera={{ x, y, z, k }}`：`(x, y, z)` 是对准画面锚点的世界点，`k` = 每单位多少像素。
- 全景沙盘 k ≈ 30–45；一个站点 k ≈ 45–80；特写 k ≥ 100。
- `anchor` 默认 `[960, 485]`（字幕区以上的中心）；画面右侧要放数字栏时把锚点左移，如 `anchor={[640, 520]}`。
- 运动用 `useCamera([{t, x, y, z, k}, …])`（秒）：相邻关键帧 inOut 缓动 + 对数变焦，推近时焦点不甩。
  一镜里至少有一点缓推（5 秒推 5–10%），画面不死。**不要**旋转、倾斜、做透视。

**`<IsoScene>` 的子元素分两类，这是最重要的规则：**
1. **世界部件**（`Plinth`、`Block`、`Cylinder`……和 `defineIsoPart` 定义的组合件）：被读取参数、排队、深度排序后画成一层 SVG。
   它们不是普通组件——**不能用 hooks**，也**不能放在 IsoScene 外**（会直接报错提示）。
2. **其它任何 React 元素**（`IsoLabel`、`TermCard`……或你自己的组件）：按顺序画在世界上面，
   可以用 `pos={[x, y, z]}` 指世界点（内部用 `useIso()` 投影）。覆盖层部件放在 IsoScene 外时用 `screen={[px, py]}`。

**组合件**（一台机器、一栋楼、一辆车）用 `defineIsoPart`，渲染函数是纯函数，时间从 `ctx.t` 读：

```tsx
const Rack = defineIsoPart<{ x: number; y: number; hot?: boolean; at: number }>("Rack", ({ x, y, hot, at }, ctx) => (
  <Block x={x} y={y} w={1} d={1.1} h={2.1} color={hot ? ROLE.subject : PAL.graphite} detail="rack" blink enter={{ at, mode: "rise" }} keep={hot} />
));
// 在 IsoScene 里：<Rack x={0} y={0} at={1.2} hot />
```

**深度排序**：带包围盒的图元用分离轴拓扑排序（高物在矮物后面、物体放在底座上都不会穿帮）。
仍可能出错的情况：两个包围盒**互相穿插**（例如一根管子穿过一个罐子）——让它们不相交，或把穿插的东西拆成小段（`Pipe` 已自动切成 ≤1.4 单位的段）。

---

## 4. 构图与安全区

| 常量 | 值（1080p） | 用途 |
|---|---|---|
| `SAFE` | x 96–1824，y 54–1026 | 四周 5% 安全区，所有文字和主体都在里面 |
| `CAPTION_TOP` | 910 | 字幕区上沿：**底部 170px 只给字幕**，主体、标注、数字都不要进去 |
| `CONTENT` | x 96–1824，y 54–910 | 内容可用区 |

调试时 `<IsoFrame guides>` 显示安全区（红虚线）和字幕区（蓝底），交付前关掉。

- **每个镜头一块底座**（`Plinth`），沙盘占画面宽度 50–70%，底座投影完整可见。第一帧就要有地面和底座（不要从空白开始；底座可以用 `rise` 从下方升起，但第一帧已可见）。
- 关键时刻主体 ≥ 画面高度 1/3；标注不能盖住主体：标注针按主体位置选 `dir`（左/右）和 `up`（正 = 向上、负 = 向下）。
- 页眉 `PageHeader` 固定在左上安全区；数字栏（`StatNumber`、`IsotypeRow`、`ProgressBar`）放在右侧 x ≈ 1150–1800、y ≈ 150–800 的一栏，左对齐，上下间距 ≥ 60px。
- 一屏最多：1 个页眉 + 3 个标注针 + 1 张术语卡 + 1 组数字，多了就分到下一镜。
- 屏上只放**关键词和数字**，不抄整句旁白。标注标题 2–6 字，术语卡白话 ≤ 15 字（超了会在控制台警告）。

---

## 5. 颜色

- 地面 `GROUND #F2E6D0`（带极淡等距点阵），纸色 `PAPER #FBF4E6`，墨色 `INK #2E2522`。
- 所有颜色参数都接受**三色调数组**（`PAL.red`）或**一个基色字符串**（自动 `tri()` 生成：顶面向暖白提亮 20%，暗面向冷暗色压 22%）。
- `PAL`：`red green blue cream soil stone mustard slate slateDark teal violet copper coral graphite off`。
- **颜色即含义**：开拍前给每种角色定一个色，全片不换，一个色相只代表一种东西。`ROLE` 是建议映射：
  `subject`（红）只给“这一个”被追踪的主体 / 当前重点；`water` 蓝、`nature` 绿、`earth` 土、`energy` 芥黄、`machine` 钢灰、`base` 米、`data` 石板蓝灰、`chem` 青绿、`light` 紫、`metal` 铜。
- **Focus + context**（“就是这一个”）：`<IsoScene desat={prog(t, 3, 0.6)}>`，其余部件褪成暖灰，给主体加 `keep`；
  `Steps`/`LayerStack` 用 `keepIndex` 只保留一级 / 一层。覆盖层不受 desat 影响。

---

## 6. 字体与字号

- 中文 `CN`（Noto Sans CJK SC）：标题 700，标签 700，说明 500。数字、章号、英文缩写 `NUM`（Jost，`IsoFrame` 自动加载）。
- `TYPE`：字幕 42、标签 36、正文 39、标注数字 54、屏幕标题 70、大数字 120、小字 30（不要再小）。
- 所有屏幕文字自带米色光晕（`HaloText`），压在任何色块上都清楚。单位用数字的一半大小。

---

## 7. 动效节奏

统一的帧驱动工具，时间参数一律是**镜头内的秒**（Sequence 开头 = 0）：

| 工具 | 说明 |
|---|---|
| `BEAT 0.6` `EIGHTH 0.3` `SIXTEENTH 0.15` | 原画风 100 BPM 网格，事件尽量落在拍子上 |
| `TIMING` | 标准时长：pin 0.7（圆点、引线、文字四段重叠，每段 ≥ 0.25 秒）、drop 0.45、settle 0.35、rise 0.5、pop 0.35、cut 0.3、peel 0.35、inset 0.8、card 0.7、iconStep 0.15、count 1.2、out 0.45、fadeCream 0.6 |
| `EASE` | `out` 入场、`in` 退场、`inOut` 镜头、`back` 弹出（过冲 2.2）、`soft` 文字擦出、`gravity` 下落 |
| `prog(t, at, dur, ease)` | 0→1（夹紧），一切动画的基础；内部是 `interpolate` |
| `env(t, at, until)` | 0→1→0 包络 |
| `useSceneTime()` | `{ frame, fps, t, dur }` |

**立体物入场 / 退场 / 强调**（所有立体部件都有）：
- `enter={{ at, mode }}`：`drop`（默认，从 6 单位高处加速落下 + 落地压扁 18% 回弹）、`rise`（从底面长高，柱子 / 机柜）、`pop`（带过冲弹出，小物件）、`slide`（从 `from` 偏移滑入）。`at` 之前不画。
- `exit={{ at, mode }}`：`sink` 缩回、`lift` 飞走、`pop` 缩小、`slide`（沿 `to` 滑走）。
- `emph={[2.4, 3.6]}`：这些时间点小跳一下（落地带压扁）。`StatNumber` 也有 `emph`（数字轻弹）。

**覆盖层**统一用 `at`（出现）和 `out`（开始退场，0.45 秒淡出），不给 `out` 就一直在。

**节奏规则（原画风）：**
1. **线先走**：路线比运动物体早一步画出（`Route draw` 先于物体），引线先于放大窗，剖切虚线先于外壳滑走（`Cutaway` 已内置顺序：虚线 0.3 s → 外壳沿法线滑走 0.35 s → 断面斜线）。
2. **立体物靠位移出场，不靠透明度**（半透明立体物像幽灵）。唯一例外是剖切外壳滑走时淡出（`Cutaway` 内置）。
3. **Isotype 一个图标一个十六分音符**（`IsotypeRow step` 默认 0.15），数字滚动和图标在同一段时间里跑完（`StatNumber countDur` ≈ `count × step`）。
4. **累积 = 加速**：同类物体依次落下时，间隔从一拍 → 八分 → 十六分。
5. 每 2–4 秒一个新事件，跟着旁白关键词出现；**至少一个揭示放在镜头后半段**。
6. 镜头最后 0.5 秒不要再出新东西（留给转场）。

---

## 8. 组件参考

### 8.1 舞台

**`<IsoFrame guides? ground?>`** 整片根容器：地面常驻最底层、字体就绪才渲染子元素。每个 Composition 最外层放一个，镜头本身背景透明。
**`<IsoGround spacing? offset? color?>`** 单独的地面（`IsoFrame` 已自带）。
**`<FadeCream at? dur?>`** 整帧淡到米色（默认镜头最后 0.6 秒），章末最后一镜用，放在镜头内容最上层。

### 8.2 世界部件（只能在 `<IsoScene>` 里）

所有立体部件都支持 `enter` `exit` `emph` `keep`（见 §7）。颜色参数 `color: Tri | string`。

| 部件 | 主要参数 | 用途 |
|---|---|---|
| `Plinth` | `x y w d`（左后角 + 尺寸）、`z`（顶面高，默认 0）、`strata`（从上到下 `{h, color}[]`，预设 `STRATA.cream/grass/tech/paper`）、`shadow`、`rise={{at, dur, from}}` | 漂浮底座：顶面 + 侧面剖面分层 + 柔和投影。**每镜一块** |
| `Plate` | `x y w d z? h? color? outline? at?` | 站台：浅米色薄板 + 墨线虚线框（全景里找得到的站点） |
| `Block` | `x y z? w d h color`、`detail: "windows"\|"rack"\|"vents"\|"stripe"`、`detailColor`、`blink` | 方块：建筑、机柜、货箱、柱状数据 |
| `Steps` | `x y z? n run width rise\|heights[] axis dir spacing color colors[] enter stagger keepIndex` | 台阶 / 柱状图台阶。**做递增柱状图用 `axis="y" dir={-1}`**（从左下往右上升高，后面的更高，不会被前面挡住） |
| `Cylinder` | `x y z? r h color axis: "z"\|"x"\|"y" topColor n` | 储罐、冷却塔、硬币堆；横躺时 `x y z` 是起始端截面圆心 |
| `Cone` | `x y z? r h color n` | 圆锥 / 棱锥（n=4 金字塔） |
| `Sphere` | `x y z r color` | 球：数据包、果实、被追踪的小东西 |
| `Prism` | `points: [x,y][] z? h color topColor` | 任意脚印竖直挤出（L 形楼、六边形塔） |
| `Shape` | `points plane: "xy"\|"xz"\|"yz" origin depth color` | 任意 2D 轮廓 → 三色调立体（符号、图标形状） |
| `Pipe` | `path: [x,y,z][]`（每段只沿一个轴）`r color grow={{at,dur}} flow={{at, speed, count, color, r, until}}` | 管道 + 接头 + 管内流动小球（水、电、数据） |
| `IsoArrow` | `from to: [x,y]`、`z width headWidth headLength thickness color grow`、`upright={{plane: "xz"\|"yz", at}}` | 贴地粗箭头（流向）或竖直箭头（增长）；竖直时 from/to 是该竖直面里的 (水平坐标, 高度) |
| `LayerStack` | `x y z? w d layers: {h, color, label?}[] gap explode enter stagger labelsAt labelDir keepIndex` | 堆叠层（软件栈、地层、膜层），`label` + `labelsAt` 自动加侧面标签；`explode={{at, amount}}` 拉开 |
| `Cutaway` | `x y z? w d h color open: ("top"\|"x"\|"y")[] at wall sceneId children` | 剖切：虚线 → 外壳滑走 → 断面斜线，`children` 是内部部件。`sceneId` 必须等于所在 IsoScene 的 `id` |
| `Route` | `points: [x,y,z][] draw={{at,dur}} flowing color width head` | 墨色虚线路线，沿途画出，可流动 |
| `Tree` | `x y z? kind: "round"\|"pine" size color` | 点缀、比例尺 |
| `Person` | `x y z? h color skin hat: "cap"\|"hair"\|"helmet" hatColor wave` | 极简小人（无五官，12 fps 步进） |
| `Group` | `x y z rot scale children` + 入场 | 一组部件统一平移 / 绕 z 旋转 / 缩放（车辆沿路线走时 `rot` = 切线角） |
| `IsoText` | `text x y z? plane size extrude color weight latin anchor` | 等距立体字（章号、地名），躺在地上或立在底座上 |
| `Draw` | `fn: (iso, ctx) => void` | 自由绘制：直接调用 `iso.box/cyl/cylH/cone/sphere/prism/extrude/flat/line3/at/text3`，同样参与排序 |

**示例：剖开机房看内部**

```tsx
<Cutaway x={-4} y={-4.5} w={8} d={6.5} h={3} color={tri("#DCD3C3")} open={["top", "y"]} at={1.1} sceneId="station">
  {[0, 1, 2, 3].map((i) => <Rack key={i} x={-3 + i * 1.75} y={-3.6} at={1.5 + i * 0.08} />)}
</Cutaway>
```

**示例：被追踪的主体沿路线走 + 跟踪圈**

```tsx
const ROUTE: V3[] = [[-7, 4.6, 0.05], [-1, 4.6, 0.05], [-1, 2.3, 0.05]];
const pk = along(ROUTE, prog(t, 0.7, 1.7, EASE.inOut));   // 路线 0.3 s 开始画，物体 0.7 s 才出发
<Route points={ROUTE} draw={{ at: 0.3, dur: 1.4 }} />
<Sphere x={pk[0]} y={pk[1]} z={0.45} r={0.32} color={ROLE.subject} keep />
<TrackRing pos={[pk[0], pk[1], 0.45]} r={44} tag="你的搜索" at={0.7} />
```

### 8.3 覆盖层（屏幕空间）

位置参数：`pos={[x,y,z]}`（世界坐标，需在 IsoScene 里）或 `screen={[px,py]}`；时间参数：`at`、`out`。

| 部件 | 主要参数 | 用途 |
|---|---|---|
| `IsoLabel` | `pos/screen title num \| count={{to, decimals, dur, from}} unit dir up len dot titleSize numSize icons at out` | 标注针：圆点 → 竖引线 → 横线 → 标题 / 数字+单位（0.5 s 依次画出）。`up` 负数 = 文字在下方；`icons` 在文字下再放一排 Isotype |
| `Leader` | `from: Place to: [px,py] dot at out` | 单独的引线 |
| `TermCard` | `term plain x y anchor chip pointTo size at out` | 术语卡：术语第一次出现时用。边框先画，文字从左往右擦出；`pointTo` 先画引线指向画面里的东西；`chip` = 这个术语的颜色角色 |
| `StatNumber` | `value from decimals static prefix unit label note x y size align color countDur emph bar at out` | 大数字：数字滚动、落定轻弹；`label` 是上方关键词 |
| `IsotypeRow` | `x y count lit step cols gap icon color colorOf dir legend at out` | 重复图标表示数量，按 `step` 依次弹出；`icon` 取 `ICONS` 名或自定义组件；`legend` 如「1 个 = 1,000 台」 |
| `ProgressBar` | `x y w h segments: {value, color, label}[] \| value color cells dur label valueText unitLegend legend at out` | 进度条 / Isotype 格子条（`cells` = 格数），按比例分色从左往右填 |
| `RoadMap` | `stations current x y w panel doneColor hereColor advanceAt labelSize at out` | 路线图：已完成（石板色）/ 当前（红 + 转动虚线圈）/ 未到（浅色）。章节进度、流程总览 |
| `TrackRing` | `pos/screen r tag angle color at out` | “你在这里”跟踪圈 |
| `Inset` | `from center r camera desat children caption bg at out` | 圆形放大窗：先长引线再开窗。给 `camera` 时 children 是**世界部件**（窗里另一个等距世界） |
| `CutLine` / `Hatch` | `points: [px,py][]` | 屏幕空间剖切虚线 / 斜线剖面 |
| `PageHeader` | `no total title` | 左上角页眉「03 / 14 — 章名」，标题卡以外每镜都放 |
| `ShotTitle` | `title sub kicker x y size` | 屏幕标题（擦出 + 短墨线 + 副标题） |
| `LegendCard` | `title subtitle total={{label, value, unit}} bar={{segments, cells, unitLegend}} items note right bottom width` | 图例卡 = 片尾总结（标题、总数 + Isotype 条、颜色图例、「示意 · 未按比例」） |
| `HaloText` / `LegendCube` / `OverlaySvg` | | 自己拼覆盖层时的基础件（文字光晕、小方块图例、全画幅 SVG） |

```tsx
<IsoLabel pos={[6, -3.4, 3.2]} title="冷却塔" count={{ to: 32 }} unit="°C" at={1.6} dir={1} up={150} />
<StatNumber x={1180} y={300} value={200} unit="毫秒" label="一次搜索耗时" at={0.8} countDur={1.6} color={PAL.red[2]} />
<IsotypeRow x={1180} y={380} count={20} cols={10} gap={46} icon="server" color={ROLE.data} at={0.8} step={0.08} legend="1 个 = 1,000 台服务器" />
<ProgressBar x={1180} y={640} w={560} cells={10} label="两百毫秒花在哪" at={2.4} legend
  segments={[{ value: 60, color: ROLE.data, label: "网络 60" }, { value: 110, color: ROLE.subject, label: "计算 110" }, { value: 30, color: ROLE.energy, label: "返回 30" }]} />
```

**数字要对得上**：分段之和 = 总数，Isotype 个数 × 单位 = 标注的数，路线各段距离之和 = 总距离。

### 8.4 章节标题卡

```tsx
<ChapterCard no="03" title="拉单晶" question="一堆碎冰，怎么变成一整块完美的冰？" stations={STATIONS} />
```
参数（zod：`chapterCardSchema`）：`no`（两位数字符串）、`title`（≤ 8 字）、`question`（字符串或两行数组）、`stations?`（全片站名，画底部路线图并点亮到第 `no` 站）、`questionAt?`（默认 1.6 s）、`accent?` `strata?` `kicker?`。
每章第一镜用，4–6 秒；整帧组件，直接放在 Sequence 里。

### 8.5 转场（可选）

画风规则：同一舞台优先**相机连续**（上一镜结尾构图 = 下一镜开头构图）；换舞台用：
- `creamFade()`：上一镜淡到地面色，下一镜从下方升起（地面不动、不叠化）。
- `isoPush("in" | "out")`：推进 / 拉远（等同对数变焦）。

```tsx
<TransitionSeries>
  <TransitionSeries.Sequence durationInFrames={5 * fps + TRANSITION_FRAMES / 2}><ShotA /></TransitionSeries.Sequence>
  <TransitionSeries.Transition presentation={creamFade()} timing={isoTiming()} />
  <TransitionSeries.Sequence durationInFrames={5 * fps + TRANSITION_FRAMES / 2}><ShotB /></TransitionSeries.Sequence>
</TransitionSeries>
```
转场会让两镜重叠 `TRANSITION_FRAMES`（18 帧）：要让切点落在分镜时间上，中间镜头加一个转场长度、首尾镜头各加半个（见 `Demo.tsx`）。
**不用**闪白、旋转、模糊、滑动、`fade()` 叠化。

### 8.6 声音

```tsx
<Voiceover src="voice/03.mp3" />                        {/* 放在对应镜头的 Sequence 里 */}
<Bgm src="bgm-calm.mp3" volume={0.22} voice={[[0.4, 4.6], [5.2, 9.9]]} />   {/* 整片层；配音区间下压约 8 dB */}
```
都基于 `@remotion/media` 的 `<Audio>`。`public/bgm-catalog.json` 列了可选背景音乐。

---

## 9. 字幕规则

字幕 = 地图标签：米色圆角卡 + 2px 墨线边 + 红色小等距方块图例，Noto Sans CJK 500 / 42px，底部居中，离底边 64px。

```tsx
// 配音对齐得到逐字时间 [{t: 秒, v: "字"}]，每镜的 offset = 该镜在整片里的开始秒数
const captions = [...captionsFromChars(voice01.words, 0), ...captionsFromChars(voice02.words, 9.0)];
<IsoCaptions captions={captions} hold="end" />
```

- **整片只放一条字幕轨**，放在 `<IsoFrame>` 里、所有镜头之上——不要放进会转场淡出的镜头里，否则字幕框会跟着消失。
- 字幕框从第一句开始**常驻**（第一次出现时先画边框），**宽度固定**为最长一句，之后**只换字**，每句文字从左到右擦出。
- 分句由 `@remotion/captions` 的 `createTikTokStyleCaptions` 完成：句末（。？！）一定断；逗号处只在一页放不下（`maxChars` 默认 22 字）时断；≤ 2 字的短句并到下一句。显示时去掉逗号句号（逗号变空格），保留问号叹号。
- 每句一直显示到下一句开始，句与句不重叠；最后一句之后留 `tail`（默认 0.6 s）再滑下淡出，`hold="end"` 留到结尾。
- 只有整句时间时用 `captionsFromLines([{text, start, end}])`。数字写法跟画面一致（「两百毫秒」旁白、画面「200 毫秒」都可以，但同一镜内统一）。
- 每句至少显示 max(1.8 s, 读完 + 0.6 s)；字幕区（y ≥ 910）里不放任何别的东西。

---

## 10. 常见错误和禁忌

| 错误 | 后果 | 正确做法 |
|---|---|---|
| 世界部件放在 `IsoScene` 外，或在组合件里用 hooks | 报错 / 时间不对 | 世界部件只放 `IsoScene` 里；组合件用 `defineIsoPart`，时间读 `ctx.t` |
| 普通函数组件包了几个 `Block` 当组合件 | 报错（被当成覆盖层渲染） | 用 `defineIsoPart` |
| 用 CSS `transition` / `animation`、`Math.random()`、`Date.now()` | 渲染闪烁、每次不一样 | 一切由帧决定：`prog/useCurrentFrame`；随机用 `scatter(seed…)` 或 remotion `random(seed)` |
| 立体物用 `opacity` 淡入 | 像幽灵 | `enter` 用 drop / rise / pop / slide |
| 两个立体物包围盒互相穿插（管子穿罐子、车压进楼） | 深度排序穿帮 | 留出间隙；长物件拆段 |
| 柱状图台阶沿 +x 或 +y 越来越高 | 前面高的挡住后面 | `Steps axis="y" dir={-1}` |
| `Cutaway` 不写 `sceneId` 或和 IsoScene `id` 不一致 | 断面斜线不显示 | `sceneId` = `IsoScene id` |
| 同一帧两个 `IsoScene` 用同一个 `id` | SVG id 冲突 | 每个 IsoScene 一个唯一 `id` |
| 字幕放在每个镜头里 | 转场时字幕框消失再出现 | 整片一条 `IsoCaptions` |
| 文字、标注进入底部 170px | 被字幕挡 | 以 `CAPTION_TOP` 为下界 |
| 一个颜色代表两种东西 / 红色给了配角 | 观众看不懂 | 按 `ROLE` 定色，红色只给主体 |
| 立体物描边、渐变、真实阴影、透视 | 不是这个画风 | 只有三色调平涂；墨线只给信息图元素 |
| 镜头旋转、倾斜、闪白、模糊转场、`fade()` 叠化 | 破坏投影 / 画风 | 平移 + 对数变焦；`creamFade` / `isoPush` |
| 第一帧只有空米色 | 像黑场 | 第一帧就有底座（`Plinth` 不加 enter，或用 `rise`） |
| 屏上抄整句旁白 | 信息过载 | 只放关键词和数字 |
| 画真实品牌 Logo | 版权 | 只写公司名文字 |
| 用 WebGL / `ThreeCanvas` | 不能多页并行渲染 | 只用 DOM / SVG / Canvas 2D |

---

## 11. 交付前检查

1. `npx tsc --noEmit` 通过。
2. 抽帧：每镜的第 0 帧、事件中点、最后一帧，一次给多个帧号；用 Read 看图，对照画风（三色调、墨线、光晕、留白、字幕区干净）。
3. 渲染：`slate-remotion-render out/<名字>.mp4`（参数已配好，不要改），确认输出里 `"flashes": 0`。
