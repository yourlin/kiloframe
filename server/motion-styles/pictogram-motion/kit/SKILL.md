# 象形运动图形组件库（pictogram-motion）接口

做片时在 `src/kit/pictogram-motion/`，镜头里 `import { … } from "../../kit/pictogram-motion"`。所有尺寸按 1080p 写、内部乘 `k = 短边/1080`，横屏竖屏都能用。所有动画只由 `useCurrentFrame()` 决定。

## 1. 一个镜头的标准写法

```tsx
import React from "react";
import { CardSeries, ItemCard, ChapterCard, Hud, PictoCaptions, PictoShot, PAL, TRANS_CYCLE } from "../../kit/pictogram-motion";

const Shot: React.FC = () => (
  <PictoShot bg={PAL.green.t[2]}>                         {/* 底色 + 字体 + 轻颗粒 */}
    <CardSeries                                            /* 卡片按拍接起来，切点自动转场 */
      bpm={150}
      shots={[
        { beats: 8, node: <ChapterCard hue={PAL.green} no="02" title="BALL GAMES" second="球类" /> },
        { beats: 4, trans: "cols", node: <ItemCard hue={PAL.green} layout="A" pose="kick" title="FOOTBALL" second="足球" meta="BALL GAMES   01 / 12" no="01" seed={7} /> },
        { beats: 4, trans: TRANS_CYCLE[1], node: <ItemCard hue={PAL.green} layout="C" pose="shoot" title="BASKETBALL" second="篮球" meta="BALL GAMES   02 / 12" no="02" seed={8} /> },
      ]}
      hud={(i) => <Hud fg={PAL.green.fg} tl={["SERIES NAME", "2027"]} tr={["CH.02  BALL GAMES"]} total={12} current={i} />}
    />
  </PictoShot>
);
export default Shot;
```

图层顺序固定：`PictoShot` → 卡片（`CardSeries` 或单张卡）→ `Hud` → `PictoCaptions`（最上层）。

## 2. 主题 `theme.ts`

| 名字 | 类型 | 说明 |
|---|---|---|
| `PAL` | `{red, purple, green, gold, ochre, ink: Hue}` | 默认一套（暖色节庆）。`Hue = {key, name, t: [5 个色阶，t[0] 最深→t[4] 最浅], fg, dim, deep, accent?}` |
| `CYCLE` | `Hue[]` | 多色章节和片头的轮换顺序：red, purple, green, gold, ochre |
| `PRESETS` | `{festival, coastal, kitchen: Hue[]}` | 另外两套示例（推断）；换题材时照着配 |
| `makeHue(key, name, base, dark?)` | `Hue` | 从一个基色生成五个色阶；`dark = true` 表示浅色系（字和人形用深色） |
| `CREAM` `#fbf6ec` / `INK` `#15111c` | string | 所有色系共用的一个米白、一个墨 |
| `mix(a, b, t)`, `rgba(hex, a)` | | 颜色工具 |
| `discColor(hue)` | string | 太阳盘颜色（深色系 t[1]、浅色系 t[4]、墨 t[3]） |
| `panelColor(hue)` | string | 实色面板 / 色带（深色系 t[0]、浅色系 t[4]） |
| `colorsFor(hue, bg?)` | `FigColors {fg, far, far2, acc, bg, line}` | 人形颜色：远侧往背景混 42%、第二人 60%、细线 55% |
| `useGrid()` | `{W, H, S, k, portrait}` | 方格网：`S = 短边/6`（1080p 是 180 px） |
| `FONT.family`, `META_STYLE` | | 字体（Noto Sans CJK SC）、元信息样式（500、等宽数字、全大写） |

## 3. 时间 `motion.ts`

- `useBeat(bpm = 150)` → `{f, fps, t 秒, u 拍, beat 每拍秒数, b(拍)→帧, s(秒)→帧}`。
- `E.{lin, io, o2, o3, i3, io3, oExp, iExp, ioExp, oBack, o5}` 缓动；`inv(a, b, x)` 归一化进度（夹 0..1），所有时间都用它；`clamp, lerp, mod, rng(seed)`。

## 4. 图案 `Pattern.tsx`

| 组件 | 参数 | 说明 |
|---|---|---|
| `PatternField` | `hue, seed?, spread?: number, density?: number, rowOffset?: (j) => px, only?: number[], oy?: number` | 整屏方格图案；`rowOffset` 是第 j 行的水平错位（夹 ±1 格）。`spread` 对比度（卡片 0.42、章节卡 0.95），`density` 纹样格比例（0.42～0.55） |
| `BreathingPattern` | `hue, seed?, t: 秒, sp? = 26 px/s, amp? = 22 px, step?: (j) => px, spread?, density?` | "呼吸"的底图：奇行右漂、偶行左漂 + 每行固定正弦偏移 |
| `MultiPattern` | `hues: Hue[], seed?, rowOffset, spread? = 0.9` | 每行一个色系 |
| `beatStep(u, S, beats = [4,5,6,7])` | → `(j) => px` | 拍点跳格：每个拍点整行跳 1/4 格（奇偶反向，oExp 0.35 拍） |
| `motif(kind, x, y, s, [底, 主, 辅, 点缀], r, id)` | → SVG | 单个纹样格，kind 0–13（`MOTIF_KINDS = 14`） |

## 5. 人形 `figure.ts` / `Figure.tsx` / `poses.tsx` / `Stage.tsx`

- 骨架：单位 = 身高，原点 = 髋部，面向 +x。`Pose = {x, y, rot, torso, head, aL1, aL2, aR1, aR2, lL1, lL2, lR1, lR2}`（度）。四肢"向下 = 0°、向前 = 90°、过头 = 180°、向后为负"；手臂在躯干坐标系、腿在全身坐标系；`aR2`/`lR2` 是同一坐标系里的绝对角。R = 近侧（亮），L = 远侧（暗）。`rot: 90` = 横躺（头朝右）。
- `joints(pose)`、`lerpPose(a, b, t)`、`keyPose(keys: Key[], u, loop?)`（`Key = Pose & {b: 拍, e?: 缓动名}`）、`runCycle(相位, 力度, 前倾?)`、`walkCycle(相位)`、`arcPath(a, b, 弧高, t)`。
- `PoseDef = {pose?(u), keys?, loop?, back?(J, u, C), front?(J, u, C), second?(u), secondX?, secondFace?, fig?: {s, x, y}, iconU?, wide?}`；`back/front` 返回单位坐标里的 SVG。
- 道具 `P.{ball, disc, ring, bar, ground, speed, dashes}`（单位坐标，只有圆、环、胶囊线段、直线）。
- 动作库 `POSES`：`sprint jog walk hurdles kick shoot lift toss swim cheer carry pour stretch ride wave`。没有合适的就在镜头里写一个 `PoseDef` 直接传给 `pose`。
- `FigureUnits {def, u, C}`、`FigureShape {J, near, far}`：在自己的 `<svg><g transform="translate scale">` 里画。
- `SunDisc {x, y, r, color, lt, sweep? = 0.09}`：太阳盘 + 一道白光（0.05～1.1 s 扫过，o3）。
- `PictoStage {pose, u: 拍, C, x, y: 髋部 px, U: 身高 px, asm?: 0..1, mask?: {x0?, x1?, y1?, f?}}`：人形层（含道具环境）。`asm` 组装进度：被切成 54 px 横条、左右错开 90～250 px，滑回原位；`mask` 让人形层在文字区之前 f px 渐隐。

## 6. 文字 `Type.tsx`

- `MaskText {text, x, y: 基线 px, px, weight? = 900, color, p: 0..1, align?, ls?: px, dir?, ease? = oExp, stroke?, opacity?}`：遮罩上滑一行。900 字重自动加粗描边（`heavy`）。
- `TypeOn {text, x, y, px, color, p, align?, ls?}`：元信息打字（无光标）。
- `TextBlock {title, second?, third?, meta?, tag?, tagBg?, tagColor?, x, y, lt: 秒, fg, dim?, align?, maxW? (1080p px), titlePx? = 170, secondPx? = 92, fast?}`：卡片文字块。时间：元信息 0.02～0.3 s，标题 0～0.5 s，第二行 0.08～0.55 s，小字 0.16～0.6 s，角标 0.2～0.5 s；`fast` 全部 ×0.7。
- `OutlineNumber {text, x, y, px, color, lt, align?, alpha? = 0.2}`：空心大编号。`Chip`：等宽角标块。`Hairline`：细线擦出。`fitPx(text, px, maxW, weight?, ls?)`：字号自适应。

## 7. 卡片和场面

| 组件 | 参数 | 时长 |
|---|---|---|
| `ItemCard` | `hue, layout?: "A"\|"M"\|"B"\|"C", pose, title, second?, third?, meta?, no?, tag?, seed?, fast?, bpm?` | 4 拍（快切 2 拍，`fast`） |
| `ChapterCard` | `hue, no, title, second?, third?, label?, seed?, multi?: Hue[], bpm?` | 8 拍 |
| `CountCard` | `hue, n, label, second?, third?, seed?, roll? = 0.5 s` | 4 拍 |
| `CueCard` | `lines: {b: 拍, text, second?, px?}[], hues` | 每条 2 拍 |
| `PulseOpen` | `top?, bottom?, hues?, dot?, len? = 16 拍` | 心跳开场（`len` 可压缩到 8 拍） |
| `TitleSlam` | `title, second?, kicker?, small?, hues?, seed?` | 8～16 拍 |
| `IconWall` | `items: {pose, hue, label?}[], cols? = 9, rows? = 5, one?: Hue, centerText?, len? = 20 拍` | 图标墙片尾 |
| `ArcMark` | `x, y, r0, gap, w, dot, dotColor, hues, prog(i), rot?` | 色弧标志 |
| `TrackTake` | `stations: {title, second?, third?, meta?, pose, spec?, run?}[], beatsEach? = 4, hue? = PAL.red, drift? = 42 px/s` | 长镜头，站数 × beatsEach 拍 |

版式（横屏，1080p 坐标）：A 字左（x 130、标题基线 610）、人右（盘心 x 1290，横躺动作 1370，盘半径 380）、右下空心编号；M 是 A 的镜像；B 标题 330 px 铺满（"幽灵"色 t[1]/t[4]）、盘和人压在字上（盘心 y 470、半径 250）、底部信息条（第二行 80 px + 主标题 44 px + 右侧元信息）；C 左侧 820 px 实色面板（90 px 细线网格），文字 150 px，盘和人在右（x 1370）。竖屏：A/M/C 统一成"舞台在上 34%、文字块在下 72%"，B 标题居中。

## 8. 转场和串联 `Transitions.tsx`

- `CardSeries {shots: {beats, node, trans?, iris?, ring?}[], bpm?, hud?: (i) => ReactNode}`：卡片按拍接起来；`trans` 是进这一张的转场，窗口切点前 0.12 s → 后 0.26 s。
- `GridTransition {type, p, a, b, iris?, ring?}`：单独用的转场合成。
- `TransType = "rows" | "cols" | "slide" | "quarter" | "iris" | "flip" | "cut"`；`TRANS_CYCLE = [quarter, rows, iris, flip, cols]`（普通卡按序轮换）。

## 9. HUD、字幕、外框

- `Hud {fg, tl?: [行1, 行2?], tr?, total?, current?, opacity? = 0.8}`：角落 17 px 等宽字 + 底部 N 个刻度。
- `PictoCaptions {lines: {text, from, to}[], band, color}`：底部章节色实色带 + 一行等宽感的字；常驻、只换字；最后一句停 ≥ max(1.8 s, 说话 + 0.6 s)。
- `PictoShot {bg?, grain? = true}`、`Grain {amount?}`。
