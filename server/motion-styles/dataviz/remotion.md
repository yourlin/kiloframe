这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

# 数据叙事：Remotion 实现

动手前先读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**。

## 位置

| 内容 | 位置 |
|---|---|
| 组件库 | 模板里在 `kit/`；做片时在 `src/kit/dataviz/` |
| 组件清单和接口 | `kit/SKILL.md`，**写镜头前读完** |
| 素材 | 模板里在 `kit-public/dataviz/`；做片时在 `public/dataviz/` |
| 示范镜头 | `demo/D1~D3/index.tsx` |

- 镜头里这样引入组件：`import { … } from "../../kit/dataviz";`
- 示范镜头只用来学写法：镜头编排、铅笔活动表、批注钉法、变形。不要照搬它的故事和文案。
- 共用的数据、几何和机位表放进 `src/shared/`。分镜分开渲染时，下一镜开头接上一镜结尾的 cam 和图表状态。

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

- 坐标约定：世界单位 = 1080p、缩放 1 时的像素。屏幕按 `k = min(宽, 高) / 1080` 自适应，横竖屏 k 都是 1。
- 画面只由 `useCurrentFrame()` 决定。随机数用 `hash` / `vnoise` / `mulberry`，保证结果确定。

## 风格规则 → 组件

| 风格规则 | 实现 |
|---|---|
| 奶油纸 + 24 单位点阵，随镜头走 | `<DatavizFrame cam dots={0.9}>`，自动铺 `staticFile("dataviz/paper.png")`（512×512 可平铺），不用手动引用 |
| 颜色常量 | `theme.ts` 的 `P`：`paper` `dotgrid` `ink` `inkSoft` `rule` `zero` `blue` `red` `graphite` `wood` `accent` |
| 尺寸常量 | `SIZE`：`dotR 6` `dotRing 1.5` `seriesLine 2.8` `axis 1.5` `grid 1` `zeroLine 1.3` `tick 17` `hand 30` `title 66` `subtitle 17` `dotStep 24` |
| 颜色只表示数值（发散） | `valueColor(v, {center, half, alpha})`：`center` = 参照期平均，`half` = 对称半跨度；色带在 `RAMP` |
| 颜色只表示数值（顺序） | `seqColor(v, lo, hi, alpha?)`；色带在 `SEQ_RAMP` |
| 底层取色 | `rampRGB(u)`、`rgb(c, a)` |
| 字体 | `FONT.title`（标题、字幕）、`FONT.hand`（批注）、`FONT.mono`（刻度、数值，tabular-nums）；全部是思源黑体 |
| 标题逐字排出、rise 10；说明行 17 | `<SetType text x y size weight progress rise={10} />`；点旁小数值用 `SetType` size 15 |
| 序列线（干净墨线） | `<InkLine pts width={2.8} />` |
| 铅笔线（批注、圈、引线、涂鸦） | `<PencilStroke pts color width progress wobble={0.6} passes={2} taper />`；笔尖位置用 `strokeTip` |
| 手写批注 | `<HandText>`，或整套 `<Annotation {...spec} t={t} />`，内含圈 18% → 引线 12% → 字 70%，右对齐时先跳到首字 |
| 批注给铅笔编排 | `annotationTip(spec, t)`、`annotationGeom(spec)` |
| 批注按数据坐标钉 | `AnnotationSpec.at` = 数据点 + 偏移；点、线、批注、铅笔都从同一个 `dot(year, t)` 算 |
| 色块（平涂 + 斜线 + 手绘轮廓） | `<InkShape path fill/value hatch progress />` |
| 自绘手绘元素加颗粒 | `filter={GRAIN}` |
| 落点弹出、涟漪 | `<DataDot x y r fresh ring ringW ripple />`；`ripple={0}` 关涟漪 |
| 长轴（灰虚线落线 → x 轴 → 网格） | `<AxisLine dashed />` → `<AxisLine />` → `<GridLines progress zero />` → `<FrozenLabels>` 淡入 |
| x 轴刻度 | `<XTick x y label progress strong />` |
| 冻结窗格 y 刻度 | `<FrozenLabels cam axisX ticks note />`，放在屏幕层 overlay |
| 冲破画框、留伤疤 | `<Ceiling x0 x1 y progress gaps={[…]} />` + `decayShake(t, t0, 12, 6)` |
| 棘轮改刻度 | `ratchet(t, t0, t1, 4, stepDur)`，平滑时用 `keyed` / `eio` |
| 节拍网格 | `beatGrid(bpm) → { B, T(k), K(t) }` |
| 编码变形 | `<MorphMark u dot box fill />`、`<StripesFill path values center half progress />`、`<Stripe />` |
| 任意路径点线序列 | `<PlotShape>`、`plotPoints(path, n)` |
| 彗星尾巴 | `<DotTrail />` |
| 空着的下一格 | `<DashedCell x0 y0 x1 y1 progress color={P.red} />` |
| 涂鸦和括号几何 | `wavePath` / `heartPath` / `bracketPath` / `ringPath` / `leaderPath` / `sparklePath`（geometry.ts） |
| 镜头 | `Cam = {x, y, zoom, roll, sx, sy}`；`mixCam`（缩放按对数）、`keyed`、`eio`、`ss`、`shake`、`decayShake`、`deg` |
| 画中画（格子展开成片尾） | `ViewContext`，一般不用 |
| 铅笔表演 | 在 overlay 放 `<Pencil tipWorld cam s lift flip blur focus ang />` |
| 铅笔参数 | `s ≈ 0.72 × zoom^0.6`；`flip` 0 → 1 翻到红头；`ang` 默认 0.62，数据密时 ~1.0 |
| 铅笔活动表 | `pencilAt(acts, t, off)`、`tapAct`（画到 70% 抬一下再点下）、`offstage(view, cam)` |
| 前景散焦一次 | `blur` 11 → 0 同时 `focus` 0 → 1，约 0.5 s；平时不要设 `blur` |

## 字幕组件

- 用 `<DatavizCaptions captions={sentenceCaptions([...])} kicker="…" />`，放在 `DatavizFrame` 的 `caption` 槽里。
- 字幕时间：`sentenceCaptions([{ text, from, to }])`，单位是秒。
- 组件已经实现的效果：
  - 底带、细线、kicker 常驻，换句只换字；
  - 字按时间戳每 0.125 s 出现；
  - 最多两行，两行时自动等长，放不下时缩字号（≥ 34）。
- 字幕区位置用 `captionBox(W, H)`：横屏基线 91% 高、左 9.4%；竖屏基线 86%、左 7%。
- 分页用 `captionPages(captions)`。

## 跨镜转场

- 画风里转场就是图表操作，kit.json `transitions.default` = `cut`：平台默认硬切，相邻镜头靠相机位置、刻度和画到哪一步接续（上一镜末帧 = 下一镜首帧的构图）。
- 实在接不上时，分镜可写 `transition: "panPaper"`：平台在 Root 的 `TransitionSeries` 里插入纸面平移（上一镜向左滑出、下一镜从右滑入，两镜都不透明，15 帧）。没有别的转场。
- 转场期间上一镜**停在最后一帧**、下一镜从第 0 帧开始播：镜头组件不要在结尾淡出、在开头淡入；下一镜开头约 0.4 秒会被盖住，这段里不放关键文字。
- `DatavizCaptions` 在最后一句说完 0.6 秒后整条自己消失；镜头里不要自己写 `TransitionSeries`。

## 不要做

- 不要自己用 `<text>` 写批注，用 `HandText` / `Annotation`。
- 序列线用 `InkLine`；批注、圈、引线、涂鸦用 `PencilStroke`。不要混用。
- 一个镜头只放一个 `DatavizFrame`，因为滤镜和图案用的是固定 id。
- 平时不要设 `Pencil` 的 `blur`。
- 画面里不放声音，声音化由平台合成。

## 常见坑

- **取数据**：按列名取，不要按序号。旁白里说的每个数字都要打印出来核对。
- **改刻度太快**：刺破的状态要停 ≥ 半拍（30 fps 下 ≥ 10 帧），否则看不见。
- **笔身压住新点**：每 2 帧一个点时，把 `ang` 加到 ~1.0。
- **改刻度后版面乱**：点、线、批注、铅笔的位置都从同一个 `dot(year, t)` 算，改刻度时一起动。

## 竖屏

- `k = 1`，可见世界宽度 = 1080/zoom。
- 字幕由 `captionBox` 自动放在 86% 基线。
- `Pencil` 的 `ang` 用 ~1.0。
- 批注文本里用 `\n` 换行写成两行。

## 素材

- `paper.png`：512 × 512 可平铺的奶油纸，`DatavizFrame` 自动使用。
- 其余点阵、颗粒、铅笔、涂鸦全部是代码画的，没有图片。
