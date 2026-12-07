# 科幻全息界面 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/hologram-hud/`；全部 TypeScript，画面是一张 Canvas 2D 画布，每帧整张重画。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法（D1 扫描生长/标题/锁定，D2 推近/局部拆开/引线/参数卡/甩镜，D3 压暗/实心全息/故障闪烁/转台），示范模型 `demo/D1/ebike.ts` 只用来学建模，不要照搬题材。
4. 本画风没有图片素材：主体是程序化线框模型（代码建或从素材库 3D 模型转线框），没有生图环节，不配 `gen.md`。

## 每镜怎么拼

- 一个镜头 = 一个 `draw(ctx, f: HoloFrame)` 函数交给 `<HoloCanvas hue accent draw />`；`draw` 只能用 `f`（`t`/`frame`/`W`/`H`/`T`/`holo`）算画面，不能把东西存在外面跨帧累加——不变的模型用 `let cached` 缓存。
- 画的顺序固定：`drawStage`（背景点阵 + 投影台）→ `drawScanPlane`（扫描时）→ `holo.draw(ctx, model, cam, opts)`（主体线框，带辉光）→ `beam`（实心全息光柱）→ 目标框/引线/参数卡/芯片/标记（`targetBox`/`leader`/`specCard`/`chip`/`marker`，或打包好的 `drawCallout`）→ `chrome`（取景框四角 + 遥测）→ `streaks`（甩镜速度线）→ `vignette`（暗角永远最后）→ `glitch`（全片最多一次）。字幕 `<HoloCaptions>` 是 DOM，叠在画布上面，不进 `draw`。
- 部件讲解用标准节拍 `drawCallout(ctx, T, info, {t, frame, part, at, spec, index, card})` + `explodeK(t, at, long)`，不要手写锁定/引线/滚数的时间表。
- 模型用 `new WireBuilder(name)` 搭 10 来个基本体（`box`/`tube`/`disc`/`lathe`/…），`.part()` 标注锁定对象、`.piece()` 标注拆开时整体移动的刚体，`prepModel`+`normalizeModel` 归一化后拿到 `m.ymax`；或用 `wireFromAsset({factory, card})` 把素材库 3D 模型转成线框。
- 相机用 `CAMS.hook/side/eye/sheet(ymax)` 起点，`mixCam`/`eio`/`seg` 插值过渡，`toPx` 换成像素；所有界面像素尺寸写成"1080 高时的像素 × `T.u`"，横竖屏通用。
- 字幕用 `<HoloCaptions captions={captionsOf("NN")} hue={...} />`。

## 不要用

- **一镜控制在 150 行以内**：模型用十来个基本体（20~40 行）搭出来，不要逐个零件精细建模；全片共用的模型放 `src/shared/`。
- 不要跳过 `drawStage`→`holo.draw`→`chrome`→`vignette`→`glitch` 的固定画序，`vignette` 必须最后画（`glitch` 除外，它在暗角之后）。
- `glitch` 故障闪烁全片最多用一次、3 帧；不要当转场滥用。
- 长油管、线缆建模时标 `box: false`，不然目标框会被意外撑大。
- 不要用 `Math.random`；确定性随机一律用 `hash`。
