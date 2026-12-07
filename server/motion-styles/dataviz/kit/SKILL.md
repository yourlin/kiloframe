# 数据叙事组件库（dataviz）接口

做片时在 `src/kit/dataviz/`，镜头里 `import { … } from "../../kit/dataviz";`。全部是 SVG，画面只由 `useCurrentFrame()` 决定。
坐标：**世界单位 = 1080p、缩放 1 时的像素**；屏幕按 `k = min(宽, 高) / 1080` 自适应（1920×1080 和 1080×1920 的 k 都是 1）。

## 镜头标准写法

```tsx
const t = useCurrentFrame() / useVideoConfig().fps;
const v = useView();
const cam = camAt(t);                       // 自己写：mixCam / keyed / shake 组合
const pen = pencilAt(acts, t, (tt) => offstage(v, camAt(tt)));
return (
  <DatavizFrame cam={cam}
    overlay={<><FrozenLabels cam={cam} axisX={-40} ticks={…} /><Pencil tipWorld={pen.p} cam={cam} s={0.72 * Math.pow(cam.zoom, 0.6)} lift={pen.lift} /></>}
    caption={<DatavizCaptions captions={sentenceCaptions(captionsOf("01"))} kicker="1926–1958" />}>
    {/* 世界坐标：网格、轴、线、点、批注 */}
  </DatavizFrame>
);
```

## 设计常量（theme.ts）
| 名字 | 说明 |
|---|---|
| `P` | 颜色：`paper` `dotgrid` `ink` `inkSoft` `rule` `zero` `blue` `red` `graphite` `wood` `accent` … |
| `RAMP` / `SEQ_RAMP` | 发散色带（u = (v − center)/half，−1…1.4）/ 顺序色带（0…1） |
| `valueColor(v, {center, half, alpha})` | 数值 → 颜色（发散）。`center` = 参照期平均，`half` = 对称半跨度 |
| `seqColor(v, lo, hi, alpha?)` | 数值 → 颜色（顺序，没有自然中心的数据） |
| `rampRGB(u)`、`rgb(c, a)` | 底层取色 |
| `FONT` | `title` / `hand` / `mono`，都是思源黑体（数字配 tabular-nums） |
| `SIZE` | `dotR 6` `dotRing 1.5` `seriesLine 2.8` `axis 1.5` `grid 1` `zeroLine 1.3` `tick 17` `hand 30` `title 66` `subtitle 17` `dotStep 24` |

## 时间和缓动（math.ts）
`clamp` `lerp` `seg(t, a, b)`（0..1 进度）`ss`（smoothstep）`eio`（easeInOutCubic）`eo`（easeOutCubic）`ei`
`hash(n)` `vnoise(x)` `mulberry(seed)`：确定性随机。
`beatGrid(bpm) → { B, T(k), K(t) }`：节拍网格（秒 ↔ 拍）。
`ratchet(t, t0, t1, steps = 4, stepDur = 0.06) → 0..1`：棘轮式改刻度（台阶，每下 easeOut）。
`keyed(t, [[t, v], …], ease = eio)`：关键帧插值。`linear(d0, d1, r0, r1)`：线性比例尺。

## 镜头（camera.ts）
| 名字 | 说明 |
|---|---|
| `type Cam = { x, y, zoom, roll?, sx?, sy? }` | x/y = 画面中心对准的世界坐标；roll 弧度（负 = 左低右高）；sx/sy 抖动（像素 @1080p） |
| `useView() → { W, H, k, portrait }` | 画面尺寸 |
| `w2s(view, cam, x, y)` / `s2w(view, cam, X, Y)` / `viewRect(view, cam, pad)` | 世界 ↔ 屏幕 |
| `mixCam(a, b, f)` | 两个机位插值（缩放按对数） |
| `shake(t, amp, freq = 22, seed = 3) → {sx, sy}` | 抖动；`decayShake(t, t0, amp = 12, decay = 6)` 衰减幅度 |
| `deg(d)` | 度 → 弧度 |
| `ViewContext` | 可选：把镜头画进指定尺寸的窗口（画中画），一般不用 |

## 几何（geometry.ts）
`type Pt = [number, number]`；`resample(pts, step)`、`pointAt(pts, u)`、`quadPath(a, c, b, n)`、`leaderPath(a, b, bend = 0.22)`、
`ringPath(x, y, r, seed)`（不闭合的手绘圈）、`wavePath(x, y, s)`（三卷浪）、`heartPath(x, y, s)`（空心小心）、`bracketPath(x0, x1, y, h)`（下括号）、
`sparklePath(cx, cy, r)`（四角星）、`rectPath(x0, y0, x1, y1)`、`toD(pts, close?)`。

## 画框（Frame.tsx）
`<DatavizFrame cam dots={0.9} overlay caption>{世界坐标的 SVG}</DatavizFrame>`：奶油纸贴图（`staticFile("dataviz/paper.png")`）+ 24 单位点阵，都固定在世界里随镜头走。
`GRAIN`（= `"url(#dv-grain)"`）：石墨颗粒滤镜，自己画的手绘元素可以 `filter={GRAIN}`。

## 墨和铅笔线（Ink.tsx）
| 组件 / 函数 | 参数 |
|---|---|
| `<PencilStroke pts color width=2 progress seed wobble=0.6 passes=2 alpha=0.92 grain=0.5 taper />` | 任意折线画成铅笔线：抖动、收细、断续、颗粒、写出 |
| `strokeTip(pts, progress, opts) → Pt`、`strokeGeom(pts, opts)` | 铅笔线写到某处的笔尖（给 Pencil 跟随） |
| `<InkLine pts color width=2.8 alpha dash />` | 干净的墨线（序列线） |
| `<HandText text x y size=30 color=P.blue weight=500 align progress alpha seed />` | 手写批注字，(x, y) 是基线，逐字歪斜 + 颗粒 + 左→右写出 |
| `handLayout(text, x, y, opts) → { chars, tw, left, tipAt(progress) }`、`measureHand(text, size)` | 手写字排版和笔尖 |
| `<SetType text x y size=17 weight color align progress rise track font alpha />` | 印刷字：progress < 1 逐字排出（每字淡入落定）；数字等宽 |
| `<InkShape path fill / value stroke hatch=0.5 progress seed width />` | 任意闭合形状画成色块：平涂 + 淡斜线 + 手绘轮廓（柱、面积、地图块） |
| `<DashedCell x0 y0 x1 y1 progress color=P.red width dash=9 gap=7 />` | 空着的下一格，沿周长画出 |

## 数据标记（Marks.tsx）
| 组件 | 参数 |
|---|---|
| `<DataDot x y r=6 fill fresh ring ringW alpha ripple accent />` | `fresh` = 落下后的秒数（负 = 未落）；0.25 s 弹出 ×1.55，0.6 s 涟漪；`ripple={0}` 关涟漪 |
| `<MorphMark u dot={{x,y,r}} box={{x0,x1,y0,y1}} fill />` | 点 → 条，u 0..1 |
| `<Stripe x0 x1 y0 y1 fill alpha />` | 一条条纹 |
| `<StripesFill path values center half accent accentIndex outline progress />` | 用条纹填满任意形状 |
| `<PlotShape path n r values accent progress line t dt />`、`plotPoints(path, n)` | 任意路径采样成点线序列 |
| `<DotTrail pts color r0 r1 ring />` | 渐细的点尾巴 |

## 图表骨架（Chart.tsx）
| 组件 | 参数 |
|---|---|
| `<GridLines values y={(v)=>…} x0 x1 progress zero=0 top bottom alpha />` | 网格线从左往右长出；`zero` 那条用零线 |
| `<AxisLine from to progress width color dashed alpha />` | 轴从 from 长到 to；`dashed` = 灰色落线 / 空列 |
| `<XTick x y label progress strong alpha size />` | x 轴刻度 + 数字（y 是轴的位置） |
| `<Ceiling x0 x1 y progress gaps={[x…]} alpha />` | 顶线，`gaps` 处留撕口（冲破画框的伤疤） |
| `<FrozenLabels cam axisX ticks={[{y, label, strong}]} note alpha top />` | **屏幕层**：y 刻度跟着轴走；轴滚出左边后钉到左侧纸条上 |

## 批注（Annotation.tsx）
`type AnnotationSpec = { dot, text, at, align?, color?, t0, t1, size?, r?, doodle?: "wave" | "heart", doodleT?, seed? }`
- `at` 是文字基线锚点（左对齐 = 左端，右对齐 = 右端），用"数据点 + 偏移"算，改刻度时跟着走；
- `[t0, t1]` 内：圈 18% → 引线 12% → 字 70%；右对齐时笔先跳到第一个字（16%）；
- `<Annotation {...spec} t={t} alpha />`；`annotationTip(spec, t) → { p, lift } | null`（给铅笔编排）；`annotationGeom(spec)`。

## 铅笔（Pencil.tsx）
`<Pencil tip | tipWorld+cam s lift flip blur focus ang alpha />`（放在 overlay）：`s` 常用 `0.72 × zoom^0.6`；`lift` 0..1.2；`flip` 0 蓝头 → 1 红头；`blur` 前景散焦像素；`focus` 笔尖对焦 0..1；`ang` 笔身方向（0.62 右下，数据密时 ~1.0）。
`type PencilAct = { t0, t1, tip(t) → Pt, lift(t) → number }`
`pencilAt(acts, t, off, dur?) → { p, lift }`：活动之间自动过渡（≤ 1.6 s 抬笔弧形跳过去，更长出画再回来）。
`offstage(view, cam) → Pt`：画面外右下。`tapAct(a(t), b(t), tLand, travel, jitter?)`：沿线段画到下一个点并点下。

## 字幕（Captions.tsx）
`<DatavizCaptions captions={Caption[]} kicker? />`（放在 `caption`）：图注样式，底带、细线、kicker 常驻，换句只换字，字按时间戳 0.125 s 出现；最多两行，两行时自动等长，放不下缩字号（≥ 34）。
`sentenceCaptions([{ text, from, to }])`（秒）→ Caption[]；`captionPages(captions)`；`captionBox(W, H)` → 字幕区位置（横屏基线 91% 高、左 9.4%；竖屏基线 86%、左 7%）。
