# hologram-hud 组件库接口

做片时在 `src/kit/hologram-hud/`，镜头里 `import { … } from "../../kit/hologram-hud";`。全部是 TypeScript；画面是一张 Canvas 2D 画布，每帧整张重画。

## 1. 镜头骨架

```tsx
import React from "react";
import { HoloCanvas, HoloFrame, HoloCaptions, CAMS, mixCam, toPx, drawStage, chrome, telemetry, drawCallout, explodeK, vignette, seg, eio } from "../../kit/hologram-hud";
import { captionsOf } from "../../slate/captions";
import { myModel } from "../../shared/model";      // 自己建的线框模型（见第 3 节），全片共用

function draw(ctx: CanvasRenderingContext2D, f: HoloFrame) {
  const { t, frame, W, H, T, holo } = f;            // t 秒，frame 帧号，T 主题（颜色 + 单位 u）
  const m = myModel();
  const cam = toPx(mixCam(CAMS.hook(m.ymax), CAMS.side(m.ymax), eio(seg(t, 0, 4))), W, H);
  drawStage(ctx, T, cam, t);                        // 1 背景点阵 + 投影台
  const info = holo.draw(ctx, m, cam, { hue: T.hue, scanOffset: frame, explode: { lens: explodeK(t, 2, true) }, focus: t > 2 ? "lens" : null, dim: 0.13 });   // 2 主体线框（带辉光）
  drawCallout(ctx, T, info, { t, frame, part: "lens", at: 2, long: true, index: "01",   // 3 界面：锁定 + 引线 + 参数卡
    spec: { label: "光圈", value: "1.8", unit: "f", detail: "七片六组 · 两片非球面" }, card: { x: W - 680 * T.u, y: 318 * T.u } });
  chrome(ctx, T, { tl: "产品 // SPEC SCAN", tr: "TARGET 1/3", px: -cam.yaw * 200, ...telemetry(cam, frame) });
  vignette(ctx, T, 0.5);                            // 4 暗角永远最后（故障闪烁 glitch 在它之后）
}

const Scene: React.FC = () => (
  <>
    <HoloCanvas hue={188} accent={38} draw={draw} />
    <HoloCaptions captions={captionsOf("01")} hue={188} />
  </>
);
export default Scene;
```

- `draw` 只能用 `f` 里的时间算画面，不能把东西存在外面跨帧累加。模型这种不变的东西可以缓存（`let cached`）。
- 画的顺序固定：`drawStage` → `drawScanPlane`（扫描时，在主体后面也行）→ `holo.draw` → `beam` → 目标框 / 引线 / 卡片 / 芯片 / 标记 → `chrome` → `streaks` → `vignette` → `glitch`。字幕 `HoloCaptions` 是 DOM，放在画布上面。
- **一镜的代码控制在 150 行以内**：部件讲解用 `drawCallout` / `explodeK`（标准节拍），模型用十来个基本体（20~40 行）就够，不要逐个螺丝建模。全片共用的模型放 `src/shared/`。
- 所有界面像素尺寸都写成"1080 高时的像素 × `T.u`"（`T.u = min(宽,高)/1080`），横竖屏通用。

## 2. 组件和函数

| 名字 | 参数 | 作用 |
|---|---|---|
| `<HoloCanvas draw hue? accent? blur? subFrames?>` | `draw(ctx, f: HoloFrame)`；`blur(t)→0~1` | 画布。`blur` > 0.05 时取 5 个子帧（半帧快门）平均成运动模糊，只给甩镜那 0.5 秒 |
| `HoloFrame` | `{t, frame, fps, W, H, T, holo, holo2}` | `holo` 主画面绘制器，`holo2` 放大镜用 |
| `<HoloCaptions captions hue? bottom?>` | `captions: {text, from, to}[]`（秒） | 字幕条：深底板 + 斜对角括号 + 4 根声纹条，框常驻只换字 |
| `theme(hue, accent, W, H)` → `Theme` | | `T.line(a)` 主色线、`T.hi(a)` 热白、`T.dim(a)` 暗主色、`T.acc(a)` 强调色、`T.bg0/bg1`、`T.plateFill(a)`、`T.u` |
| `FONT.ui` / `FONT.mono` | | Noto Sans CJK SC / 等宽（Noto Sans Mono CJK SC） |
| `seg(t,a,b)` `eo` `eio` `sine` `ss` `lerp` `clamp` `hash` `BEAT=0.5` `BAR=2` | | 时间工具（全是纯函数） |
| **线框引擎** | | |
| `new Holo(W,H).draw(ctx, model, cam, opts)` → `HoloInfo` | 见下表 | 画主体（加色线 + 景深雾 + 两级辉光）。返回 `info.bbox[零件]`（静止姿态的屏幕外接框）、`info.anchor[零件]`（热点 `[x,y,深度]`）、`info.project` |
| `drawScanPlane(ctx, cam, W, H, y, {hue, r, rot, alpha})` | y 世界高度 | 扫描面：一圈带刻度的投影环 + 横贯屏幕的光幕和亮线 |
| `drawPad(ctx, cam, W, H, {hue, rot, alpha, scale})` | | 投影台（`drawStage` 已经包含） |
| `drawStage(ctx, T, cam, t, {padAlpha, spin, dotAlpha, padScale})` | | 背景 + 视差点阵 + 投影台（按 0.12 rad/s 转，转台时加 spin） |
| `makeCamera(cam, W, H)` | | `{project}`：任意世界点 → 屏幕 |
| **相机** | | |
| `CamSpec` | `{target, yaw, pitch, dist, cx, cy, roll?, fov?}` | 比例相机：cx / cy 是 target 落在画面上的位置 0~1；yaw 0 = 从 +z 看，pitch 正 = 俯视；fov 默认 0.6 |
| `toPx(c, W, H)` / `mixCam(a, b, w)` | | 换成像素 / 插值（距离对数插值） |
| `CAMS.hook / side / eye / sheet (ymax)`、`CAMS.push(target, t)`、`CAMS.orbit(target, t)` | | 常用机位起点（见说明书"镜头语法"） |
| **模型** | | |
| `new WireBuilder(name)` | `.part(id,{anchor,center,tagDir})` `.piece(id,{explode,axis,internal,hot,box})` 之后画基本体 | 建线框模型。基本体：`line` `circle` `ring` `tube`（`arc` 可做半圈外壳） `polyTube` `box` `disc` `loft`（截面放样） `lathe`（回转体） `arcBlock` `fender` `wheel` `cells` `board` `hubCap` `magnetRing` `stator` `rotor` `caliperHalf` `pistons` `pad` `saddle` `lever`；`.toJSON()` |
| `prepModel(json)` → `WireModel`、`normalizeModel(m, diag=2.3117)` | | 准备 + 归一化（落地 y=0、居中、对角线 2.31，镜头参数可通用）。`m.ymax` 是归一化后的高度 |
| `modelFromPath(pts2d, {depth, id, slices, explode, hot})` | | 任意 2D 闭合路径挤出成线框体（logo、图标、外形轮廓） |
| `mergeModels(a, b, …)` | | 合并模型（零件 id 不重名） |
| `wireFromAsset({factory, card}, {edgeAngle=25, maxFaces=6000})`、`wireFromObject(obj, …)` | | 素材库 3D 模型（`model.js` + `asset.json`）→ 线框：按折边取线，按零件节点分组，拆解位移取模型自带的拆解步骤 |
| **界面** | | |
| `background(ctx, T, {px, py, cx, cy, alpha})` / `vignette(ctx, T, k=0.5)` | | 背景、暗角 |
| `chrome(ctx, T, {tl, tr, bl, br, px, alpha})` / `telemetry(cam, frame, y)` | | 取景框四角 + 刻度尺 + 四角状态；`telemetry` 生成底部两角的遥测字 |
| `plate(ctx, T, x, y, w, h, a, {op})` | | 文字底板（深色 72% + 细框 + 四角短刻） |
| `targetBox(ctx, T, bbox, k, {pad=26, lockK, alpha, flash, tag})` | k 0~1 | 目标框：1.9 倍大斜 45° → 贴合 |
| `leader(ctx, T, from, elbow, to, prog, {alpha, pulse})` | 像素点 | 引线：锚点圈 → 斜线 → 水平线 |
| `rollText(str, k, frame, seed)` | k 0~1 | 乱码滚到真值（右往左锁定；数字、字母、汉字各用同类乱码） |
| `monoText(ctx, s, x, y, adv)` / `fitFont(...)` / `wrap(ctx, text, maxW)` | | 等宽排数字（小数点画方点）/ 缩字号 / 换行（中文按字） |
| `specCard(ctx, T, x, y, spec, {reveal, roll, detail, frame, flash}, {w=460, big=132, alpha, index})` → `{w,h}` | `spec: {label, value, unit?, detail?}` | 参数大卡 |
| `chip(ctx, T, x, y, spec, a, {w=360, index})` → 高 | | 侧栏芯片 |
| `marker(ctx, T, p, label, a, pulse, dir)` | | 落版热点编号圈 + 编号牌 |
| `titleBlock(ctx, T, x, y, {product, code, tagline}, {roll, sub, tag, frame}, a, {size=176, maxW=420})` | | 标题块（产品名像数值一样滚入） |
| `beam(ctx, T, project, a, t, {r0, r1, y1, c})` | | 投影光柱 + 光纹 + 光尘（实心全息时） |
| `drawLoupe(ctx, T, holo2, model, {open, at, cx, cy, R, cam, draw, t, zoom})` → `HoloInfo` | | 放大镜（画中画第二相机） |
| `streaks(ctx, T, k, seed)` | | 甩镜速度线 |
| `glitch(ctx, T, amt, seed)` | amt 1→0 | 故障闪烁（全片最多一次、3 帧） |
| `subtitle(ctx, T, text, a, {t})` | | 画布版字幕（镜头里优先用 `HoloCaptions`） |
| **标准节拍** | | |
| `drawCallout(ctx, T, info, {t, frame, part, at, spec, index, card:{x,y}, until?, long?, dock?:{x,y,w?}, cardW?, big?, box?})` | | 一个部件的锁定框（0.22 秒）+ 引线 + 参数卡滚数（long：锁定后 2 秒出卡、2~3 秒滚数；否则 1 秒出卡、1~1.5 秒滚数）；给 `until` 和 `dock` 时卡片在 until 前 0.4 秒淡出、芯片停进侧栏 |
| `calloutBeats(at, long)` → `{lock, ex0, ex1, lab, roll0, roll1}` | | 上面用的节拍表（秒） |
| `explodeK(t, at, long, closeAt?)` | | 同一节拍的拆开进度 0~1，交给 `holo.draw({explode: {零件: k}})` |

### `holo.draw` 的 opts

| 字段 | 说明 |
|---|---|
| `hue` | 主色相（给 `T.hue`） |
| `scan: {y, band=0.06}` | 扫描生长：只画世界高度 y 以下，前沿 band 米内发白，截断处打白点 |
| `scanDown: {y}` | 扫描擦除（收尾）：只留 y 以下 |
| `explode: {零件或刚体 id: 0~1}` | 拆开进度：刚体沿自己的 `explode` 向量移动；`internal` 内件随 k×3 淡入；`hot` 内件发白 |
| `angle: {刚体 id: 弧度}` | 绕 `piece.axis` 自转（转子、风扇、镜片组） |
| `solid: 0~1` | 实心全息面（需要模型有四边面 `q`） |
| `wave: {y, w}` | 光波：y ± w 内的线和面加亮 |
| `spin` / `spinC` | 转台角（绕 y 轴） |
| `focus` + `dim` | 聚焦零件，其余压暗到 dim（讲解时 0.13） |
| `flash: {零件: 0~1}` | > 0.5 时整个零件发白（落版打点） |
| `keep: {刚体 id: "#hex"}` | 唯一彩色例外：品牌标志保留自己的颜色 |
| `lineWidth`（默认 1.35u） `gain` `glow` `alpha` `only` `scanOffset`（给帧号，隔行纹滚动） | |

## 3. 模型怎么建

- 单位米，y 向上，地面 y = 0，x 是物体的正面方向。`normalizeModel` 之后对角线统一是 2.31，`m.ymax` 是高度。
- **零件 part** = 一次标注锁定的对象；**刚体 piece** = 拆开时单独动的一块。让数字成立的那个零件要有一个 `hot` 内件（`internal: true` 先藏着）和一个沿自己方向滑开的外壳（比如 `tube(..., {arc:[-0.08, 0.58]})` 做半圈盖子，`explode` 沿管子方向）。
- 每个刚体都要和邻居接触（悬空的零件最先被看出来）；管子是截面环 + 纵线；总量控制在 5 千个顶点、6 千条边左右。
- 长油管、线缆标 `box: false`，不然目标框会被撑大。
- 全片共用的模型写在 `src/shared/`，用 `let cached` 缓存一份。

```ts
import { WireBuilder, prepModel, normalizeModel, WireModel } from "../kit/hologram-hud";
let cached: WireModel | null = null;
export function camera(): WireModel {
  if (cached) return cached;
  const M = new WireBuilder("CAMERA");
  M.part("body", { anchor: [0, 0.3, 0.06] }); M.piece("body"); M.box([0, 0.3, 0], [0.4, 0.25, 0.12]);
  M.part("lens", { anchor: [0, 0.3, 0.2], center: [0, 0.3, 0.15] });
  M.piece("lens-barrel", { explode: [0, 0, 0.12] }); M.tube([0, 0.3, 0.06], [0, 0.3, 0.2], 0.07, { rings: 6, seg: 24, longs: 8 });
  M.piece("lens-glass", { internal: true, hot: true }); M.disc([0, 0.3, 0.12], [0, 0, 1], 0.06, { rings: [0.06, 0.04, 0.02], seg: 24 });
  return (cached = normalizeModel(prepModel(M.toJSON())));
}
```

素材库模型：

```ts
// @ts-ignore 素材库的工厂函数是 JS
import { createXxxModel } from "../models/m01/model.js";
import card from "../models/m01/asset.json";
import { wireFromAsset, prepModel, normalizeModel } from "../kit/hologram-hud";
let cached = null;
export const m01 = () => cached ??= normalizeModel(prepModel(wireFromAsset({ factory: createXxxModel, card }, { edgeAngle: 25 })));
```

零件 id 用 `asset.json` 的 `parts[].id`；不在任何零件节点下的网格归到 `"body"`。线太密时调大 `edgeAngle`（30~40），太少时调小（15~20）。

## 4. 示范镜头

`demo/D1`（扫描生长、标题、预备目标框、锁定）、`demo/D2`（推近、局部拆开、引线、参数卡、芯片停靠、甩镜运动模糊、绕轴环绕）、`demo/D3`（压暗、实心全息、故障闪烁、光波、光柱、转台、落版标记和右栏）。示范的模型在 `demo/D1/ebike.ts`，只用来学写法。
