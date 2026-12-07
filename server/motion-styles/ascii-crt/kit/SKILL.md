# ASCII / CRT 组件库接口（ascii-crt）

做片时在 `src/kit/ascii-crt/`，镜头里 `import { … } from "../../kit/ascii-crt"`。整个画面就是一块屏：**一镜一个 `<CrtScreen draw={…} />`**，所有文字、字符画、字幕都在 `draw` 回调里用 `Term` 画到网格上。不要在 CrtScreen 外面再叠 HTML 文字（不会有扫描线和辉光）。

## 屏幕

```ts
<CrtScreen
  draw={(term: Term, t: number, frame: number) => void}   // 每帧调用一次，term 已清成黑屏；t = 镜头内秒数
  phosphor?: "amber" | "green" | "white" | Phosphor          // 默认 "amber"（P3 琥珀）
  second?: RGB                                               // 第二色，默认 SECOND.ice（#B8E0FF）
  power?: number | ((t) => number)                           // 开机进度 0~1：点 → 横线 → 全屏
  off?: number | ((t) => number)                             // 关机进度 0~1：全屏 → 横线 → 点
  crt?: Partial<CrtParams> | ((t) => Partial<CrtParams>)     // 其余参数，见下
/>
```
- `powerOn(t, t0 = .35, dur = .7)`、`powerOff(t, t0, dur = .6)` 给出进度；开机前必须 `crt={(t) => ({ expo: powerExpo(t, t0) })}`，否则中心亮点会提前出现。
- `CrtParams`（默认值 `CRT_DEFAULT`）：`curv .045` 桶形、`zoom 1`（<1 时屏幕缩小，露出机身边框）、`scan .3` 扫描线、`glow .55` / `halo .22` 辉光、`beam .8` 横向电子束糊（px）、`noise .025`、`flick .012`、`corner .55` 暗角、`refl 1` 左上反光、`expo 1` 曝光、`secondSat 1` 第二色饱和度。一般都不用改。
- 颜色：`PHOSPHOR.amber / green / white`（`lo / mid / hi / glass`），`SECOND.ice / pink / gold`，`toRGB("#RRGGBB")`。

## 画笔 Term 和网格 View

`View = { ox, oy, cw }`：网格左上角（px）和格宽 cw，格高固定 2·cw。镜头推拉 = 换 cw（`lerpLog`）。

| 方法 | 说明 |
|---|---|
| `term.text(str, col, row, view, a = 1, chan = 0)` | 一行字，返回写完后的列号。中文、全角标点自动占 2 列（16×16 点阵） |
| `term.glyph(ch, x, y, cw, a, chan)` | 按像素位置贴一个字（粒子、自由排布时用） |
| `term.inverse(str, col, row, view, a, chan)` | 反白：实心块挖字（标签、警告） |
| `term.cursor(col, row, view, a, chan)` | 块状光标 |
| `term.blackRect(x, y, w, h)` | 涂黑一块（遮挡、清一行） |
| `term.W / term.H / term.g` | 画面宽高；底层 2D 画布（一般不用） |

- `a`：亮度，用三档属性 `ATTR.dim .42 / normal .7 / bold 1`；>1（最多 2）是过曝，用在落位闪光、强调。`chan`：0 = 磷光主色，1 = 第二色。
- `gridView(cols, W, H, margin = .0625, oy?)`：放下 cols 列的网格（横屏 80 列 → cw 21、ox 120、oy 65）。竖屏用 40 列。
- `centeredView(str, cw, W, y)`：一行字水平居中的网格。`term.centerCol(str, cols)`：居中的起始列。
- `colsOf(str)`：一行字占几列；`isWide(ch)`。

## 时间（motion.ts）

- `seg(t, a, b)`、`clamp`、`lerp`、`lerpLog(a, b, k)`（字号推拉一律用它）、`EASE.inOut`（推拉）/ `EASE.smooth` / `EASE.out`、`hsh(a, b)` 带种子哈希。
- `decay(t, tOff, tau = .12)` 余辉；`flash(t, [t1, t2…], dur = .3)` 光标在这些时刻各眨一下；`blink(t, t0 = 0, period = .5)` 常亮闪烁。
- `typedN(t, t0, dt, n)` 匀速打字的字数；`TYPE = { boot: .012, command: .038, title: .15, line: .12 }`（秒/字）。
- `humanTimes(str, t0, base = .13, seed)` 人手打字的逐字时刻表；`timesTyped(t, times)` 得字数。
- `roller(t, t0, t1, a, b)` 先快后慢的整数计数器；`bar(p, n = 20)` 文本进度条 `[#####.....]`。

## 文本道具（fx.ts）

- `leader(label, value, w = 40)` → `"POWER ........ SOLAR 11%"`；`panel(title, rows, w = 21)` → 字符线框面板的行数组；`drawPanel(term, lines, col, row, view, amp)`（框线 .5、内容 .85）。
- `garbage(term, t, t0, view, rows = 20, cols = 78, amp)`：握手乱码，从 t0 起每 .035 s 多一行，每秒换 24 次；收尾 `amp = decay(t, tEnd)`。

## 字符画（picture.ts）

- `cellsFromFn(cols, rows, cw, (x, y) => [磷光, 第二色, 暗面标记], n = 2)`：按公式算一张字符画（x、y 是网格像素）。
- `new Negative(cols, rows, cw, sx = 3, sy = 6)`：离屏底片，`neg.g` 是普通 2D 画笔（坐标 = 网格像素），颜色用 `neg(v, e, flag)`；`neg.cells(contrast)` 按格取平均（contrast ≈ .9 加局部对比，轮廓更清楚）。
- `memoCells(key, () => cells)`：静止的字符画只算一次（参数变了换 key）。**每帧重算全屏字符画会很慢。**
- `makeRamp(chars, attrs?)`：按实测墨量 × 三档亮度建密度表；`RAMPS.std " .:-=+*#%@"`、`RAMPS.digits`、`RAMPS.blocks`（含 ░▒▓█）。
- `drawCells(term, cells, view, ramp, amp = 1, { threshold .05, gamma 1.05, dither .7, dotShadow true, filter })`：贴到网格上；`cellGlyph(...)` 查单格。暗面标记的格子只放稀疏的 `.`（亮度 .32）。
- `sphereShade(nx, ny, light?)`：球体明暗（背光面返回 -1，交给暗面标记）。

## 招牌手法

- **字母落成图**：`const F = buildFall(sentence, srcView, cells, view, ramp, t0, { H, spread = 1.35, keep })`（**ramp 用 `makeRamp(句子去空格)`**，画里就只有这句话的字母），每帧 `drawFall(term, F, t, amp, forceChan?)`。时间线：t0 起句子抖动并拖一份向下的残影 .45 s；每个目标格从句子里同一个字母的笔画随机点飞出（18 px@1080 → 格宽，.2 s 淡入，x 平滑、y = u·(.6 + .4u)），从下往上落位，约 t0 + .6 … t0 + 2.2；落位闪 1.9× 在 .12 s 内回落；句子里的字母被用掉时变暗。F 在模块里缓存一次（按画面尺寸做 key），不要每帧 build。
- **推进到一个字里**：`glyphOfText(term, ch, x, y, cw, (row) => 子网格第 row 行文字, { K = 40, inside = 1.15, outside = .06, chan, amp, rowBase })`。外层先 `lerpLog` 把目标字推到整个字看得清（约 300 px@1080 格宽）停 1 s，再推到子字可读（格宽约 450 px，子字约 28 px），字形 → 子网格在格宽 70～190 px 之间交叉淡化；邻居字用 `inside ≈ .2` 压暗。

## 字幕（captions.ts）

- `logLine(cues, t, words?)`：cues = `captionsOf("NN")`（`{text, from, to}` 秒），words = `wordsOf("NN")`（`{t, v}`）；返回 `{text, chars}` 或 null。有逐字时间就按念到的字打出，否则在句长 80% 内匀速打完；一句至少 1.8 s，念完再停 .6 s。
- `logStrip(term, { t, line, idle?, tag = "LOG" })`：**在 draw 的最后调用**。底部涂黑 → 虚线分隔（.28）→ 反白 ` LOG ` → `> ` + 大写的一句，正在打时末尾有光标；没人说话时显示 `idle`（如 `"TRANSMIT " + bar(p) + " 40%"`）或只有 `>` 加闪烁光标。字幕条全片常驻。
- `logStripLayout(W, H)`：字幕条的位置（`top` 以下不要放画面文字）。横屏 `top ≈ 0.83 H`；竖屏两行。
