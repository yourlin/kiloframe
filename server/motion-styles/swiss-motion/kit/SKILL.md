---
name: kit-swiss-motion
description: 瑞士动态排版组件库（Remotion）的组件清单和接口。做片时在 src/kit/swiss-motion/，统一 import … from "../../kit/swiss-motion"。
---

# 瑞士动态排版组件库（swiss-motion）

所有组件按 `useCurrentFrame()` 算画面（内部 `useT()` = 帧 / fps，**单位全是秒**，相对所在镜头或 `<Sequence>` 的开头），可以任意跳帧。时间参数大多是"**落位时刻**"：动作提前一个音符起步、正好在这个时刻落定。负数时刻 = 镜头开始时已经在位（比如 `start={-1}`）。

## 1. 一个镜头的标准写法

```tsx
import React from "react";
import { Artifact, Block, CaptionRow, cellRect, E16, ModuleGrid, ModuleSpec, Notes, Numeral, Paper,
  Statement, SwissCaptions, SwissShot, SW, useSwiss } from "../../kit/swiss-motion";
import { captionsOf } from "../../slate/captions";

const PW = 706, PH = 1008;                                         // 作品局部坐标（纸的宽高）
const M: ModuleSpec = { x0: 34.5, y0: 35, cw: 91, rh: 40, cols: 7, rows: 16 };

export default function Shot() {
  const g = useSwiss();                                            // 画面网格
  const A = g.pages.artifact;                                      // 右页（竖屏是下半页）
  const cam = { x: A.x + A.w / 2, y: A.y + A.h / 2, s: Math.min(A.w / PW, A.h / PH), r: 0 };
  return (
    <SwissShot>                                                    {/* 页面底色、字体、信号色 */}
      <CaptionRow items={["片名", "规则 01 / 03", "关键词"]} start={0.25} />
      <Numeral n="1" x={g.x(0)} base={g.portrait ? g.pages.program.y + g.pages.program.h : 1044 * g.u}
        height={g.portrait ? g.H * 0.2 : 700 * g.u} start={0.5} />
      <Statement lead="规则一" text="一天只占一栏" start={0.75} />
      <Notes lines={["栏 7 · 行 16", "模块 91 × 40"]} x={g.x(4)} y={962 * g.u} start={1.5} />
      <Artifact w={PW} h={PH} cam={cam}>
        <Paper w={PW} h={PH} at={0.25}>
          <ModuleGrid spec={M} start={0.5} colStep={E16} />
          <Block rect={cellRect(M, 2, 3, 4)} at={2.0} />
        </Paper>
      </Artifact>
      <SwissCaptions captions={captionsOf("01")} />                 {/* 永远最后、最上层 */}
    </SwissShot>
  );
}
```

图层顺序：画面层（`ColumnBands`、`Rule`、`Numeral`、`Statement`、`Notes`、`CaptionRow`）→ `Artifact`（里面：网格延伸 → `Paper` → 纸上的网格、块、例外、文字 → `Playhead`）→ 画面坐标里的直立标注（`toScreen`）→ `SwissCaptions`。

## 2. 主题和网格（theme.ts）

| 名字 | 说明 |
|---|---|
| `SW` | 颜色：`page #EAE9E5`、`paper #FFFFFF`、`ink #111111`、`signal #E30613`、`grid #CFCEC9`（页面上的网格、延伸线）、`gridBuild #C9C8C2`（搭建中的纸上网格）、`gridPaper #E2E1DC`（搭好后的纸上网格）、`second #CFCEC9`（次声部灰块）、`mute #77766F`（灰字）、`band #E2E1DC`（画面栏色带）、`wall #DFDED9`（作品墙板） |
| `SIGNALS` / `PALETTES` | 可换的信号色（red / orange / ultramarine / green）和整套页面/墨/信号色 |
| `FONT` / `TYPE` | 字体（Noto Sans CJK SC）；字号常量（相对 1080，乘 `u`）：title 120、statement 76、lead 30、note 19、label 26、caption 40 |
| `useSwiss(): SwissGrid` | `{W, H, u, portrait, cols, margin, gutter, colW, baseline, x(i), span(i, n), pages}`。横屏 12 栏、边距 5% 宽、栏距 24u；竖屏 6 栏、边距 72u。`u = min(W,H)/1080`。`pages.program` 程序页（横屏左页第 0–5 栏 / 竖屏上半页），`pages.artifact` 作品页（横屏第 7–11 栏、y 36u～1044u / 竖屏下半页） |
| `useTheme()` | 当前 `{page, ink, signal}`（`SwissShot` 设定） |

## 3. 时间（motion.ts）

| 名字 | 说明 |
|---|---|
| `E` | 全片唯一的缓动 cubic-bezier(.6,0,.25,1)（输入输出 0～1） |
| `MIN_MOVE` | 最短动作时长 0.25 秒（一个八分音符）：`snap`、`steps`、`Rule` 更短的时长都会拉到它，落位时刻不变、起步提前。30 fps 下再短就只有一两帧过渡，看着是蹦 |
| `BEAT` `E8` `E16` `BAR` / `tempo(bpm)` | 120 BPM：0.5 / 0.25 / 0.125 / 2 秒。换速度用 `tempo(bpm)` 拿一组新值 |
| `snap(t, t1, d = E8)` | 落位进度：`[t1−max(d, MIN_MOVE), t1]` 上 0→1，精确缓动 |
| `lin(t, a, b)` / `seg` | 线性进度（画线、播放线、例外） |
| `steps(t, a, b, n = 4)` | 分级上升：n 级台阶，每级一次精确缓动，级与级的缓动窗口互相重叠（每级至少 MIN_MOVE）——连续升起、每级减速一次，没有死帧 |
| `track(keys)` | 多段吸附轨道 `[[到达时刻, 值, 时长?], …]`，值可以是数或数组 |
| `rippleRank(points, cause)` / `rippleTime(t0, rank, per = 2, step = E16)` | 重排：按离起因的距离排名；两个一组、每组晚一个十六分音符的落位时刻 |
| `useT()` | 当前镜头时间（秒） |
| `clamp` `lerp` `cubicBezier` | 工具 |

## 4. 组件

| 组件 | 参数（像素、秒） | 作用 |
|---|---|---|
| `SwissShot` | `signal? page? ink?` | 镜头外壳：页面底色、字体、本镜信号色 |
| `RevealText` | `text x y(基线) size weight? color? start stagger?=E8 times? end? leading?=1 tracking? whole?` | 裁切式文字：每个词（中文每个字）从基线下方升起（各 1/8，按 `stagger` 错开、互相重叠），`end` 时向上离开（1/8）。"\n" 换行；`whole` 整行一次出现。字号 ≥ 90u 自动 −2.2% 字距 |
| `tokenize(line)` / `tokenCount(text)` | | 出现单位（算时长） |
| `Statement` | `lead? text x?=第0栏 y?=168u start end? soft? size?=76u stagger?` | 版面式字幕：灰色导语 30u（中等字重）+ 下方 84u 的大陈述句 76u（粗体；`soft` 常规字重，非规则句用）。陈述句宜一行 |
| `Rule` | `x y len thick?=1 color? start dur?=E8 dir?(h/v/h-rev/v-rev) out? outDur?=E8×2` | 一条线线性长出，`out` 时从起点一端收走 |
| `ColumnBands` | `y start end? color? count?` | 画面栏色带：从 y 处向上下长出，每栏晚 1/16；`end` 时从右往左收起 |
| `ModuleGrid` | `spec start rowStart? colStep?=E8 rowStep?=E16 end? color? extend?(0~1) extLen?=2600 paper? extColor?` | 作品网格：竖线依次、横线依次线性长出；`end` 后 0.5 秒收起；`extend` 把每条线延伸出纸边（放在 `Paper` 外面、它的前面画，见 D2） |
| `ModuleSpec` / `modX` / `modY` / `cellRect(m, c, r, len, inset=4, vinset=3)` | | 模块网格定义和块矩形（块宽 = 列宽 − 8） |
| `Paper` | `w h at dur?=BEAT color? clip?=true children` | 一张纸，竖向擦出（默认一拍）；里面的内容被纸边裁掉——出血靠它 |
| `Block` | `rect at to? moveAt? moveDur?=E8 color? grow?(down/right)` | 平涂块：从上往下长出（1/8），`moveAt` 时精确缓动落到 `to` |
| `KnifeCut` | `at midY x0 x1 color? children` | 刀切：2px 线在 `at` 前 1/16 里线性划过，元素随后 1/8 压扁到 `midY` 消失 |
| `Numeral` | `n x base height start dur?=BEAT×1.5 end? levels?=4 color? weight?=700` | 巨型数字：底边贴 `base`，`dur` 内分 4 级升起（默认一拍半；一拍以内每级不到 4 帧会蹦），`end` 时两个八分音符沉下；自动光学齐左 |
| `CaptionRow` | `items[3] start end? y?=36u col?=0` | 注释行：顶部 1px 线（跨 6 栏）+ 第 0/2/4 栏 19u 小字 |
| `Notes` | `lines x y w? start end?` | 技术注释：1px 线 + 19u 小字，行距 26u，逐行晚 1/16 |
| `BarCounter` | `x y bpm?=120 from? label?` | 小节计数"♩ = 120 / bar 02.3"（底边在 y） |
| `Exception` | `path enter? hesitate? trailUntil? shape?(circle/square) pulse? color?` | 例外（信号色）：`path = {from, to, depart, pause?, pauseAt?=0.4, land}`（`{cx, cy, d}`），线性走、中途停 1/8、边走边变大；`enter` 一拍落进；`hesitate` 抽动一下；`trailUntil` 前在原位留 1.5px 空环和轨迹线；`pulse` 0→1 扩散一圈 |
| `exceptionState(t, path)` | | 例外这一帧的 `{cx, cy, d, a}`（给读数用） |
| `CoordReadout` | `x y col row on start end? labels?` | 坐标读数 col / row / on grid → 信号色 off grid |
| `Artifact` | `w h cam children` | 跟机位动的一层（作品局部坐标，(0,0) 是纸的左上角，可以画到纸外） |
| `camTrack(keys)` / `Cam` / `toScreen(cam, w, h, px, py)` | `keys: [[到达时刻, {x, y, s, r(度)}, 时长?=BEAT], …]` | 机位轨道（精确缓动）；局部坐标 → 画面坐标（旋转后的直立标注用） |
| `Playhead` / `playRow(t, start, end, rows)` | `x w y0 y1 start end thick?=4` | 播放线：半拍画出，线性扫过，1/8 收走；`playRow` 给当前扫到的行（小数，范围外 null） |
| `Wall` | `w h side gap?=80 render(k) visible[a,b] board?=110 cut? cam W` | 作品墙：主作品两边各 `side` 件（放在 `Artifact` 里、`Paper` 之前）；`cut` 时 0.5 秒里按屏幕从左到右压扁消失 |
| `ModelPlate`（单独 import `../../kit/swiss-motion/Model`） | `model x? y? w h look?=line yaw?=-35 pitch?=24 zoom?=0.92 explode?=0 fit?=model fill? line? lineWidth?=1.5 highlight? pose? background?` | 3D 素材放在纸上：正交相机、线稿加平涂（或 toon / clay）；`yaw/pitch` 按拍算，`explode` 是拆解步数进度（`fit="exploded"` 按全拆开取景），`highlight` 的零件平涂成信号色（给 `{id, mix}` 让颜色 0.25 秒渐变），`pose` 每帧设零件姿态 |
| `SwissCaptions` | `captions[{text, from, to}] col?=0 cols? size?=40u` | 字幕：左下展签式，1px 细线常驻，换句只换字（逐字升起，旧句向上离开） |

## 5. 常见坑

- 块的 `rect` 是作品局部坐标；放在 `Paper` 里的东西会被纸边裁掉（想出血就让它超出纸边）。
- 相邻格合并成一条长条时，接缝处上下各多画 1px（D2 的 `slots`），不然旋转后会露细缝。
- 网格延伸线要放在 `Paper` 外面、前面（先画），纸会盖住纸内那一段。
- 旋转时不要同时出标注：旋转落位、停住，再 `RevealText`（位置用 `toScreen`）。
- `Wall` 的 `visible` 只覆盖拉远那一段：墙和主作品共用机位，别的时刻会漏进画面。
- 字号都要乘 `g.u`；作品局部坐标里的字号不用乘（`Artifact` 的缩放会处理）。
- 自己用 `useT()` 写动画时也守 `MIN_MOVE`：一个动作不短于 0.25 秒，节拍靠起止时刻表达；需要连续数值变化（读数、进度）就线性走，不要每帧跳。
