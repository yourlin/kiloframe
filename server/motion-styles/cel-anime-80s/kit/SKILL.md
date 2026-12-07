---
name: remotion-cel-anime-80s
description: 「80 年代赛璐璐动画」Remotion 组件库的组件清单和接口。镜头外壳 CelFrame（两张 2D 画布 + 录像带/CRT 后期）、赛璐璐上色、色指定、80 年代头像、喷绘背景、雨/速度线/光斑、片名、字幕。
---

# 80 年代赛璐璐动画组件库（cel-anime-80s）

做片时在 `src/kit/cel-anime-80s/`，镜头里 `import { … } from "../../kit/cel-anime-80s"`。所有组件只由 `useCurrentFrame()` 决定画面；随机数一律用 `rng(种子)`、`hash(n)`。

## 1. 一个镜头的标准写法

画面是**画在 Canvas 2D 上的**（和手绘赛璐璐一样一层层画），不是 DOM 元素。镜头写一个 `draw(S)` 函数交给 `CelFrame`：

```tsx
import React from "react";
import {
  CelFrame, CelScene, celLayer, cel, poly, vgrad, airbrush, lamp, rain, lightBands, PAL, f12, q12, powerOn,
} from "../../kit/cel-anime-80s";
import { captionsOf } from "../../slate/captions";

const draw = (S: CelScene) => {
  const { g, e, t, lt, u, W, H } = S;          // g 画面层，e 发光层（黑 = 不发光），t/lt 秒，u 进度 0→1
  vgrad(g, 0, 0, W, H * .66, [[0, "#0a0924"], [.55, "#261452"], [1, "#6b2a70"]]);  // 背景画：喷绘渐变
  airbrush(g, W * .7, H * .6, 500, 160, "#ff3fa4", .25);
  lamp(g, e, W * .2, H * .4, 16, "#35e7ff");                                          // 透过光：g 白芯 + e 色光
  celLayer(S, (c) => {                                                                  // 赛璐璐层（自动在 e 上挖剪影）
    c.translate(W * .5, H * .62 + Math.sin(q12(t) * 3) * 4);                             // 角色 12 张/秒
    cel(c, poly([[-120, 0], [120, 0], [90, -160], [-90, -160]]), { ...PAL.night.white, so: [0, -14], ho: [0, 5], rim: { c: "#ff6ad0", d: [3, 4] }, lw: 2.5 });
    lightBands(c, lt);                                                                    // 霓虹光带扫过（只照赛璐璐）
  });
  rain(g, e, f12(t), { n: 160, ang: -.55, len: [30, 70], a: .22, w: .8, seed: 1 });
};

export default function S01() {
  return <CelFrame draw={draw} post={(S) => ({ power: powerOn(S.lt) })} captions={captionsOf("01")} />;
}
```

- **写短**：一镜的 `draw` 控制在 40～60 行，不写长注释。背景画优先用现成的 `nightStreet`、`bokeh`、`neonStreaks`、`titleBackdrop`，片名用 `chromeTitle`，只把这一镜独有的赛璐璐（人物、道具）手画。
- **图层顺序**（每帧从黑开始）：背景画（渐变、喷绘、预画的大背景）→ 远景特效（远雨、拖影）→ `celLayer`（赛璐璐）→ 灯和光斑（`lamp`、`flare`）→ 近景（近雨、飞过的柱子）。
- **发光层 e** 只画发光体：霓虹、窗灯、车灯、片名轮廓、光斑。后期从 e 做强辉光，从 g 只做很弱的高阈值辉光（白色物体不会发粉）。
- **字幕**：`captions` 传 `captionsOf("NN")`（`{text, from, to}`，秒），字幕画进录像带层（吃扫描线和光栅、不吃调色）。第二个说话人加 `who: "radio"`（青色 + BASE 标签，`tag` 改标签字）。示范镜头里不放字幕。
- **多镜一个组件**时每镜一个 `<Sequence layout="none">` 包一个 `CelFrame`，并写 `dur`（秒），`S.u` 才是这一镜的进度。

## 2. 外壳和后期

| 接口 | 说明 |
|---|---|
| `<CelFrame draw t0? dur? post? captions? />` | 镜头外壳。`draw(S: CelScene) => Partial<PostParams> \| void`；`t0` 秒，`S.t = t0 + 镜头内秒数`；`dur` 这一镜的秒数（决定 `S.u`）；`post` 静态或 `(S) => {...}` 每帧覆盖后期参数；`captions: CelCaption[]` |
| `CelScene` | `{ t, lt, u, f, g, e, A, W, H, fps }`。`A` 是预画的大背景（懒加载），`W/H` 当前画面宽高 |
| `PostParams` / `POST_DEFAULTS` | 后期参数（默认值）：`bloom .85` 发光层辉光、`halo .22` 橙红晕染、`thr .9`/`sk .12` 画面层弱辉光、`soft .2`、`sat 1.05`、`lift .04`、`contrast .15`、`flick .01`、`expo 1.06`、`fade .03`、`scan .18` 扫描线（3 px 周期）、`grille .06` RGB 光栅、`bleed 7` px 色度渗色、`rshift 2` px 红右移、`glow .35` 荧光辉光、`corner .28` 四角压暗、`noiseA .018` 噪声、`power 1` 开机进度、`track 0` 跟踪噪声、`tint`、`shadowTint` |
| `POST_RAW` | 关掉全部后期（调试时 `post={POST_RAW}`，只看画本身） |
| `powerOn(t, dur=.6)` | 显像管开机：→ `post.power`，0 时一个亮点、横向拉成线、再纵向展开 |
| `tracking(t, at, frames=8)` | 磁带跟踪噪声：→ `post.track`，at 秒起 8 帧（逐行撕裂、滚动噪声带、底部磁头条、竖向跳） |

镜头函数返回的对象也会覆盖后期（比如冲击帧 `return { bloom: .4 }`、白闪 `return { bloom: 1.1 }`）。

## 3. 赛璐璐（cel.ts）

| 接口 | 说明 |
|---|---|
| `path(pts, closed=true, tension=1)` | 平滑/折角混合路径：`[x,y]` 平滑点、`[x,y,1]` 折角 |
| `poly(pts)` | 全折角多边形 |
| `cel(g, pts\|Path2D, o: CelOpts)` | 赛璐璐上色：`f` 底色 → `so:[dx,dy]` 自动硬边阴影（形状朝光源偏移，背光月牙涂 `s`）→ `sh` 手放投影 → `ho` 自动高光（涂 `h`）→ `rim:{c,d}` 霓虹轮廓光（d 取 2～4 px）→ `l`/`lw` 彩色描线。色指定可以直接展开：`{ ...PAL.night.jacket, so: [0,-14] }` |
| `line(g, pts, col, lw)` | 单线（描线粗细乘 `LWK.k`） |
| `LWK.k` | 全局描线倍率：大特写里设 `.45～.8`，画完设回 1 |
| `ribbon(spine, width(u))` | 飘带（发束、围巾）：中心线 + 宽度函数 → 闭合形 |
| `flutter(x, y, ang, len, n, amp, waves, phase, droop)` | 飘动的中心线：`phase = (f12(t) % 4) / 4 * 2π` 就是 4 张一循环 |
| `vgrad(g, x, y, w, h, stops)` / `airbrush(g, x, y, rx, ry, col, a, soft)` | 背景画用的竖向渐变、柔边喷枪光斑（赛璐璐上不用） |
| `rgba(c, a)` / `mix(a, b, t)` / `hex(c)` / `lineOf(fill)` | 颜色工具；`lineOf` 由填色得到描线色 |
| `rng(seed)` / `hash(n)` | 确定性随机 |
| `canvas(w, h)` | 离屏画布 `[canvas, ctx]`（只在加载时画大图用，不要每帧建） |
| `W`, `H`, `TAU` | 当前画面宽高（CelFrame 每帧设置）、2π |

## 4. 色指定（pal.ts）

- `BASE`：日光标准色，每种物件一组 `{f, s, h, l}`：`skin hair jacket stripe scarf pants boot glove cuff strap lens phone white teal magenta dark chrome gold tire seat eye`，另有 `blush lash white_eye mouth`。
- `LIGHTS`：时段乘色（亮部、阴影、描线分别乘）：`day`、`night [.78,.74,1.0]/[.58,.52,.92]`、`dawn [1.04,.9,.84]/[.86,.66,.8]`、`backlit`（暗紫 + 暖轮廓光用）、`sil`（剪影）。
- `PAL.day / night / dawn / backlit / sil`：换算好的整套。夜景皮肤单独指定（`#e9c9c4` / 冷紫阴影 `#9b82b4`），不按乘色换算（否则整张脸发粉）。
- `palette(name)`：按 `LIGHTS` 再算一套；要加新时段，往 `LIGHTS` 加乘色，再单独指定皮肤。

## 5. 人物、手、载具

| 接口 | 说明 |
|---|---|
| `head80(g, P, o: Head80Opts)` | 80 年代人设的头：局部坐标颅骨球心 (0,0)、半径 80，眼睛 y=+22，下巴 +114，脸朝右。`view: front/q/side`，`expr`（`EXPR`：neutral determined panting smile smileopen surprised talk closed），`open` 睁眼 0→1，`lid` 眼睑，`look:[x,y]`，`mouth`（closed set talk oh pant smile smileopen），`ph` 循环相位，`wind`，`reflect` 眼睛高光的环境色，`rim`，`light`，`detail`（大特写时 true），`body/neck/ponytail:false` 可关 |
| `EXPR` | 表情预设：`brow:[内端 dy, 外端 dy, 眉弓]` 等 |
| `hand(g, C, 'back'\|'front', {dir, squeeze})` | 戴手套的捏握手：先画 back（物体后的手掌手指），再画物体，再画 front（拇指）。`C = HER(PAL.night)` 或 `HIS` |
| `riderSide(g, P, o)` / `bike` / `wheel` / `limb` / `LAMPS` | 侧面骑手 + 白色摩托（旧示范的道具，可当载具画法范例）；`LAMPS.tail/head` 是尾灯、车头灯的局部坐标 |

人物绘制规则见说明书「人物」一节；新角色照 `head80` 的结构写（球体 + 下颌、杏仁眼在头的竖向中线、分层虹膜两个高光、发束重叠 + 锯齿高光环）。

## 6. 背景画（bg.ts、assets.ts）

| 接口 | 说明 |
|---|---|
| `streetPlate(LW, Hh, seed, 'night'\|'dawn')` | 可横向循环的街面楼群（窗、招牌、灯），返回 `{c, e, w, h}` |
| `skylinePlate(LW, Hh, seed, mode)` | 远景天际线 |
| `smear(plate, px=16, n)` | 横向拖影（运动背景防频闪，约 16 px） |
| `reflectPlate(plate, Hr, strength)` | 湿路面倒影（翻转 + 模糊 + 纵向拖长 + 压暗 + 波纹） |
| `drawLoop(g, img, w, x, y)` | 把可循环的长画按 x 平移铺满（颜色图和发光图各调一次，同样的 x） |
| `tallFar(H)` / `tallNear(street, H)` | 下摇用的纵向长画（远景 / 近景街面） |
| `neonText(g, e, txt, x, y, size, col, vertical, font)` / `neonRect(...)` | 霓虹灯管字和灯框（g 上白芯色边，e 上色光）。招牌只用通用词 |
| `NEON` | 霓虹六色 `#ff3fa4 #35e7ff #ffd23f #ff5a3c #b36bff #4dff9a` |
| `S.A.street / refl / sky / streetDawn / reflDawn / skyDawn / tallFar / tallNear` | 预画好的背景（第一次用到时画，0.3～1 秒；之后复用） |

**大背景要在加载时画一次，逐帧只平移**（一帧里现画 4800 px 宽的街景会很慢）。自己的新背景照 `assets.ts` 的懒加载写法：模块级缓存 + 第一次调用时画。

## 7. 特效（fx.ts、effects.ts）

| 接口 | 说明 |
|---|---|
| `nightStreet(S, {speed, horizon, rain, offset})` | 一行画完夜街背景画：夜空、天际线、楼群招牌、路肩、湿路面倒影、路面拖影、远层雨。`speed` px/s（0 = 固定机位），`horizon` 街面底边 y |
| `neonSign(g, e, lt, {text, x, y, size, col, vertical, box, onAt, stagger})` | 霓虹招牌：按字依次闪两下点亮（`onAt` 秒起，每字间隔 `stagger` .12 s），可加灯框 |
| `camMove(S, {from, to, panX, panY})` | 镜头慢推 / 平移（按 `S.u`），在 draw 开头调用，g、e 一起动 |
| `nearRain(S, {y0, y1, n})` | 近景雨 + 地面水花（在赛璐璐之后画） |
| `rain(g, e, f12(t), {n, ang, len, a, w, col, seed})` | 雨丝，3 张循环；远层 `n 160, len [30,70], a .22, w .8`，近层 `n 70, len [90,180], a .3, w 2.2` |
| `splashes(g, drawing, y0, y1, n, col)` | 地面水花 |
| `speedLines(g, f12(t), {type:'radial'\|'h', cx, cy, n, col, a, r0, hmax, seed})` | 速度线：放射（集中线）或横向拖影 |
| `flare(e, x, y, s, col, {streak, spikes, rot, ghosts, ghostA})` | 镜头光斑：亮核 + 横向光条 + 星芒 + 5 个六边形鬼影（穿过画面中心）；`ghosts:false, spikes:4` 就是眼睛里的星芒 |
| `lamp(g, e, x, y, r, col, a)` | 小光源 |
| `trail(g, e, pts, col, w)` | 光轨（尾灯拖影） |
| `lightBands(c, lt, {cols, speed, width, alpha, gap, slant, dir})` | 光带扫过：在 `celLayer` 回调里最后调用，只照赛璐璐。默认三色、1300 px/s、440 px 宽、alpha .28 |
| `silhouette(c, col)` | 把画好的赛璐璐整体涂成一色（冲击帧、逆光剪影） |
| `impactBackdrop(g, {dark, cx, cy})` | 冲击帧底：深底红放射线（起跳）或白底黑放射线（落地） |
| `whiteFlash(g, dt)` | 白闪：前 2 帧全白，之后 .42 起逐渐散去 |
| `bokeh(g, e, lt, {seed, n, cols, drift})` | 霓虹散景背景（插入镜头） |
| `neonStreaks(g, e, lt, {seed, n, cols, dir})` | 横向高速掠过的霓虹光条背景（胸像、特写） |
| `shine(g, w, h, p, col)` | 塑料、玻璃上滑过的斜高光（物件坐标里调用） |
| `chromeTitle(g, e, {text, kana, year, tagline, size, cy, lt, static})` | 铬金属片名（透过光、12 张/秒闪烁点亮、白光扫过、星芒） |
| `titleBackdrop(g, f12(t), {lines})` | 片名卡背景：深蓝夜空、细星、横向光条、地平线粉光、城市剪影 |
| `flickerOn(lt)` | 透过光的点亮曲线（0、1、.3、1、.6、1…） |

## 8. 时间（timing.ts）

`q12(t)` / `q8(t)` 量化到 12 / 8 张每秒的时间；`f12(t)` / `f8(t)` 张号；`jitter12(t, amp)` 12 张/秒的颠簸；`seg(t, a, b)` 区间进度；`ease` easeInOutCubic；`clamp`；`beatGrid(bpm)` 小节网格（`at(小节, 拍)`）；`impactOn(t, at, frames=2)`。

## 9. 旧示范片的镜头函数

旧示范片的六个镜头函数在示范镜头目录里（`demo/D1/old.ts`：磁带插入 `tape`、眼睛大特写 `eyes`；`D2/old.ts`：片名卡 `title`、夜雨侧面跟拍 `side`；`D3/old.ts`：胸像 + 光带 `bustShot`、高架桥俯瞰夜湾 `highway`），按 116 BPM 的旧时间轴和 1920×1080 坐标写，只用来学怎么一层层画、怎么组合组件。新片按本库的组件重新写，不要照搬它们的故事、角色和片名。
