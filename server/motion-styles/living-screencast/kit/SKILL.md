# living-screencast 组件库（活体实机录屏）

做片时在 `src/kit/living-screencast/`，镜头里 `import { … } from "../../kit/living-screencast"`。示范镜头：`input/styles/film-living-screencast/demo/D1～D3/index.tsx`（写新镜头前先看一遍，三支加起来覆盖了全部组件）。

## 坐标和单位

- **世界坐标**：1 单位 = 1080p 下 1 像素。横屏世界是 1920×1080，竖屏是 1080×1920（`useShot()` 返回 `W`、`H`、`u`、`portrait`）。所有部件、角色、光标都用世界坐标；`ScreencastStage` 负责乘以 `u` 和镜头变换。
- `Box = {x, y, w, h}`，`Pt = {x, y}`。`topOf(box, fx, dy)` 是元素上沿上的点（角色只站在这里），`pointIn(box, fx, fy)` 是元素里的点（光标点哪里）。
- **元素位置靠算，不手写**：每个部件都有配套的位置函数（`appLayout`、`promptParts`、`menuItemBox`、`fileRowBox`、`planParts`、`diffLineBox`、`sessionBox`、`timerToggleBox`、`titleBox`、`wordBoxes`），先用常量定好窗口和面板的盒子，再从盒子推出每个元素的位置，部件和角色共用同一个盒子。

## 一镜的骨架

```tsx
import { ScreencastStage, Desktop, AppWindow, appLayout, Panel, PromptBox, Actor, Seg, Cursor, CursorTrack,
  ChapterPill, ScreencastCaptions, camTrack, useShot, topOf, Box } from "../../kit/living-screencast";
import { captionsOf } from "../../slate/captions";

const WIN: Box = { x: 110, y: 74, w: 1700, h: 950 };          // 横屏的标准窗口
const L = appLayout(WIN, { sidebar: 262, pane: 520 });
const PB: Box = { x: L.main.x + 40, y: WIN.y + WIN.h - 26 - 118, w: L.main.w - 80, h: 118 };
const TRACK: Seg[] = [{ k: "stand", t0: 0, t1: 99, at: topOf(PB, 0.3) }];
const CAM = camTrack([960, 540, 1.0], [{ t0: 0.5, d: 1.6, to: [800, 820, 1.6] }]);
const CUR: CursorTrack = { show: [[1, 3]], moves: [{ t0: 0, t1: 0, to: { x: 1200, y: 1000 } }, { t0: 1, t1: 1.4, to: { x: 700, y: 940 } }], clicks: [1.45] };

export default function Shot() {
  const { t } = useShot();
  return (
    <ScreencastStage
      cam={CAM}
      world={() => (<><Desktop app="产品名" /><AppWindow box={WIN} tabs={["对话", "代码"]} active={1}>
        <Panel box={L.main}><PromptBox box={PB} text="……" caret focus /></Panel></AppWindow></>)}
      sprites={<><Actor track={TRACK} t={t} /><Cursor track={CUR} t={t} /></>}
      hud={<><ChapterPill no="01" name="章节名" /><ScreencastCaptions captions={captionsOf("01")} /></>}
    />
  );
}
```

图层固定三层：`world`（桌面、窗口、界面；**写成函数**，主题揭开时会用两套配色各画一遍，部件内部用 `usePalette()` 取色）→ `sprites`（角色、光标、像素道具，跟镜头走）→ `hud`（字幕、章节胶囊、按键、快进标签、聚光、转场，不跟镜头，屏幕坐标也是世界单位）。

## 清单

### 舞台、镜头、时间
| 名字 | 类型 / 参数 | 说明 |
|---|---|---|
| `ScreencastStage` | `{cam: (t)=>Cam; world: ()=>ReactNode; sprites?; hud?; theme?: ThemeState; motionBlur?: number}` | 舞台。`motionBlur` 默认 1，按镜头速度自动给方向模糊（只有甩镜才会出现），0 关闭 |
| `camTrack(start, moves, drift?)` | `start: [x,y,z]`；`moves: {t0, d, to:[x,y,z], ease?: EaseName}[]` | 镜头轨道。缩放在对数空间插值；自带 ±1.2 / ±0.9 的慢漂；`z` 小于 1 会被夹到 1 |
| `toScreen(p, cam, W, H)` / `useScreenPoint(p)` | | 世界点 → 屏幕点（HUD 对位） |
| `themeReveal(t, {t0, dur?, from, to, at, rMax?, ease?})` | 返回 `ThemeState` | 圆形主题揭开：默认 1.5 秒、`rMax` 3200、半径 ∝ k^2.4（先慢后快）；`ease: "out"` 是收尾"亮色回来"用的（1.0 秒、`rMax` 2600） |
| `useStage()` | `{cam, W, H, pal, dark}` | 舞台里的组件取镜头和 HUD 主题 |
| `usePalette()` / `LIGHT` / `DARK` / `PIX` / `WIPE` / `FONT` | | 配色和字体 |
| `useShot()` | `{t, f, fps, u, W, H, portrait, dur}` | 镜头内时间（秒）和世界尺寸 |
| `seg(t,a,b)` `envelope(t,t0,t1,fin?,fout?)` `EASE.*` `hash(n)` `lerp` `clamp` | | 时间工具；`EASE`: `linear out in inOut smooth back whip spring` |
| `typingTimes(t0, text, cps?, seed?)` / `typedAt(times, text, t)` | | 人手节奏的打字（每字 1/cps×(0.55～1.45)，空格 +0.03，标点后 +0.12） |

### 界面部件（world 里用，全部按 box 定位）
| 名字 | 主要参数 | 配套位置函数 |
|---|---|---|
| `Desktop` | `{W?, H?, app?, menu?, clock?}` 壁纸 + 30 高菜单栏 | |
| `AppWindow` | `{box, tabs?, active?, opacity?, scale?, titleH?}`，children 用世界坐标、被窗口裁切 | `appLayout(win, {sidebar?, pane?, titleH?})` → `title / body / sidebar / main / pane`；竖屏用 `appLayoutV(win, {paneH?})`（主区在上、面板在下） |
| `Panel` | `{box, tone?: "side"/"ivory"/"panel", borderLeft?, borderRight?, blur?}` 面板底色；`blur` 做对焦转移 | |
| `Sidebar` | `{box, items: {name, on?, run?, p?}[], newLabel?, kb?, newHot?, section?, footer?}` | `sessionBox(sidebar, i)` |
| `TabStrip` | `{box, tabs, active, title?}` 46 高标签条 | |
| `PromptBox` | `{box, text?, placeholder?, caret?, focus?, mode?, modeTone?, model?, sendDim?}`（推荐高 118） | `promptParts(box)` → `send / mode / text` |
| `Popover` | `{box, items: {label, sub?, kb?, icon?}[], hl?, check?, p?, origin?, accent?}`，每项 52 高 | `menuItemBox(box, i)`、`menuHeight(n)` |
| `Bubble` / `Mention` / `ReplyText` | 用户气泡（`dy` 做"飞上去"）/ @ 文件标签 / 逐词出现的回复 | |
| `ToolRow` | `{x, y, icon?, verb, arg, state?: "idle"/"spin"/"done", t?}` 26 高 | |
| `StatChip` | `{x, y, files, add, del, label?, hot?}` | |
| `FileTree` | `{box, rows: {name, depth?, folder?, lit?, read?}[]}` 行高 34 | `fileRowBox(box, i, row?)` |
| `PlanCard` | `{box, title, badge?, note?, items, progress?}` | `planParts(box)` → `note`、`item(i, w)` |
| `DiffView` / `CommentBox` / `CodeText` | 行高 27；`lines: {sg?, text, no?, sel?, hov?, caret?}[]`；`after: {index, node}` 在某行后插评论框 | `diffLineBox(box, i, {files?, textW?})` |
| `ListRows` | `{box, items: {cells, lit?, dim?, op?, badge?}[], cols?, rowH?, gap?, fontSize?}` 通用列表（账单、任务、结果），行高 52、间距 10 | `listRowBox(box, i)`、`listStandPoint(box, i, fx?)`（fx 默认 0.42，要落在上一行的空白处） |
| `UrlBar` / `Skeleton` / `TimerApp` | 预览：地址栏 + 加载条、骨架屏、被测小应用（大衬线数字） | `timerToggleBox(box)` |
| `Terminal` / `TERM` | 深色终端小窗 | |
| `ChecksBar` / `Toggle` / `Toast` / `Pill` / `Spinner` / `Tick` / `Lights` | 状态栏、开关、提示条、胶囊、转圈、绿勾、三个窗口按钮 | |

### 像素角色和道具（sprites 里用）
| 名字 | 参数 | 说明 |
|---|---|---|
| `Actor` | `{track: Seg[], t, px?, beat?, seed?, color?, shade?}` | 按分段表演画角色，跳跃落地自动出尘土 |
| `Seg` | `{k: "stand"/"walk"/"jump"/"hide", t0, t1, at?, from?, to?, h?, px?, eyes?, arms?, legs?, flip?, still?, flipRot?, big?, sq?}` | `eyes`/`arms` 可以是 `(t)=>…`；`px` 每段可以不同 |
| `actorPose(track, t, opts)` / `headOf(track, t, opts)` | | 当前姿态 / 头顶点（放道具） |
| `Mascot` | `MascotPose` | 直接画一个姿态（转场里的小跑者用它） |
| `PixelProp` | `{kind: "bang"/"question"/"pencil"/"spark"/"heart"/"check"/"sweat"/"dots", x, y, px?, op?, n?, color?}` | 中心定位 |
| `Dust` / `SpeedLines` / `PixelBurst` / `SparkRing` | `k` 0→1 | 尘土 0.4 秒、速度线、像素爆散（分身/合体）、一圈火花（重拍） |
| `Cursor` | `{track: CursorTrack, t}`；`CursorTrack = {show: [t0,t1][], moves: {t0, t1, to, arc?}[], clicks?}` | 光标（屏幕上恒定大小） |

### 信息层（hud 里用）
| 名字 | 参数 | 说明 |
|---|---|---|
| `ScreencastCaptions` | `{captions: {text, from, to}[], bottom?}` | 字幕胶囊，常驻只换字，`{词}` 陶土色强调 |
| `ChapterPill` | `{no, name, op?}` | 左上章节胶囊 |
| `KeyCast` | `{t, t0, keys, label, press?, hold?}` | 左下按键 HUD |
| `TimelapseTag` | `{t, rate?, op?}` | 右上 ▶▶ 4× |
| `Spotlight` | `{box, op, strength?}` | 聚光暗角（世界盒子，自动换算到屏幕） |
| `PixelWipe` | `{p, no, name, t}` | 章节像素擦除转场 0.85 秒 |
| `Flash` / `Fade` | | 截图闪白、开场淡开 |
| `EmptyTitle` / `titleBox` | `{text, sub?, p, subOp?, cx, y, size?}` | 叙事内标题（放在 world 里） |
| `KaraokeWords` / `wordBoxes` | `{words, times, t, cx, y, size?, gap?, italicLast?}` | 卡拉 OK 跳字（放在 world 里） |
