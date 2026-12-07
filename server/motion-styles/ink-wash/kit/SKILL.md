---
name: remotion-ink-wash
description: 「中国水墨」组件库接口：宣纸合成器 InkPaper、笔触引擎（mk/draw/blot/mass）、墨层和缓存、墨晕显现、山水、巨浪、写意人物、书法骨架、飞白、劈开、印章、题跋字幕。写镜头前读完。
---

# 中国水墨组件库（ink-wash）

统一从 `../../kit/ink-wash` 导入。单位：坐标和尺寸都是**画布像素**；`u = min(W,H)/1080`，所有笔宽、字号、距离都乘 `u`，横竖屏通用。时间是**秒**（镜头内）。

## 画面

| 组件 | 说明 |
|---|---|
| `<InkShot>` | 镜头外框：纸色底 + 字体。所有东西放在它里面 |
| `<InkPaper paint={…} />` | 全屏宣纸（显卡合成，用 `@remotion/three` 的 `ThreeCanvas`）。一镜一个 |
| `<InkCaptions captions={captionsOf("01")} at?={[x,y]} size?={0.043} maxWidth?={0.6} />` | 题跋字幕（DOM）。`captions: {text, from, to}[]`（秒）；`at` 字幕块左上角占画面的比例（默认横屏 [0.07,0.8]、竖屏 [0.08,0.78]），放在这一镜的留白里 |

`InkPaperProps`：

```ts
paint: (L: Layers, c: PaintCtx) => void;          // 必填：往墨层里画这一帧（L 已清空）
paintB?: (L: Layers, c: PaintCtx) => void;        // 墨晕转场的下一个画面
trans?: { x: number; y: number; r: number } | null; // 转场：B 从 (x,y) 的墨团里长出，r 当前半径 px（0→约 1.05×对角线 盖满），用 bloomR 算
reveal?: { x: number; y: number; r: number } | null; // A 自己的显现蒙版（一般用 blitReveal 代替）
bleed?: number;   // 湿墨洇开半径 px（1080p 下，默认 6，自动乘 u）
rim?: number;     // 边缘积墨，默认 .8
vig?: number;     // 暗角，默认 .22
warm?: number;    // 旧纸暖调，默认 .5
paper?: number[]; // 纸纹偏移 [x, y, 缩放]：镜头平移时传相机位移，纸纹跟画走
paperB?: number[];
shake?: number[]; // 震动 [dx, dy] px
flash?: number; fade?: number; // 闪白 / 淡到黑 0..1
paperColor?: number[];          // rgb 0..1，默认 [.95,.925,.87]
```

`PaintCtx`：`{ f, t, fps, W, H, u, t2 }`，`t2` 是一拍二的时间。

## 墨层

```ts
type Layers = { W, H, wet, dry, col /* 画布 */, ink: InkCtx /* {wet, dry, col} 2D 上下文 */, clear(), xf(s, tx, ty) };
cached(key: string, W: number, H: number, paint: (L: Layers) => void): Layers   // 只画一次（key 全片唯一）
blit(dst: Layers, src: Layers, tx = 0, ty = 0, s = 1, am = 1)                  // 贴缓存层：src 的 (0,0) 放到 (tx,ty)
blitReveal(dst, src, center: number[], R: number, tx = 0, ty = 0, s = 1)       // 按扩散的墨滴形状贴，前沿积墨水线；center 是 src 坐标
liftInk(L, poly: number[][], a: number, jit = 4, seed = 0)                      // 留白即物：擦掉一块墨
mistBand(L, y, h, a, drift = 0, seed = 1)                                      // 云雾：在 y 处擦出一条高 h 的软雾带（画完山之后调用）
splitDraw(L, line: [x0,y0,x1,y1], k: number, paint: (am: number) => void, o?: { lift?: number; slump?: number })
splatter(L, x, y, dx, dy, age: number, n = 30, s = 1, seed = 61)              // 沿 (dx,dy) 飞出、受重力下落的墨点，age 秒
inkText(L, text, x, y, { size, a?, weight?, tracking?, vertical?: true | "rotate", align? }) // 写在画上的字：a 0→1 由湿到干
seal(L, x, y, size, am = 1, seed = 3, glyph: "water" | "mountain" | "dot" = "water")    // 白文方印，(x,y) 左上角
```

`L.xf(s, tx, ty)` 给三层同时设变换（世界 → 画布），画完记得 `L.xf(1, 0, 0)`。`blit`、`blitReveal` 不受它影响，其余（`draw`、`blot`、`mass`、`figure`、`wave`、`inkText`、`seal`…）都受它影响。

## 笔触引擎

```ts
TONE = { jiao: .96, nong: .82, zhong: .6, dan: .34, qing: .16 }  // 焦浓重淡清
VERM = [176, 46, 34]                                              // 朱砂 rgb
mk(pts: Pt[] /* [[x,y,笔压?]] */, o?: StrokeOpts): Stroke         // 建一笔（建一次可以画很多帧）
draw(L.ink, stroke, p = 1 /* 画到哪 */, am = 1)
drawSeq(L.ink, strokes, p, am = 1, overlap = .15)                 // 按笔顺画一组
blot(ctx, x, y, r, a, rot = 0, sq = 1, seed = 0)                  // 墨点（苔点、溅墨），ctx 一般是 L.ink.wet
mass(ctx, poly, a, jit = 0, seed = 0, g?: [x0,y0,x1,y1,a0,a1])   // 抖动边缘的渐变墨块
qpts(x0, y0, cx, cy, x1, y1, n = 8, p0 = 1, p1 = 1): Pt[]         // 二次贝塞尔点列
```

`StrokeOpts`（常用）：

| 参数 | 含义 | 常用值 |
|---|---|---|
| `w` | 笔宽 px | 线 2～5u，山体 15～40u，浪 80～130u |
| `tone` | 墨色 | `TONE.*` |
| `dry` | 干湿 | .15 实笔、.3 有纹理、.5 枯、.62 飞白、.75+ 只剩丝 |
| `wet` | 墨体进湿层的比例 | 0 干净、.35 书法、.8～.9 含墨笔 |
| `prof` | 压力轮廓 | `brush` 顿起渐收、`even` 匀、`tip` 两头尖、`lens` 叶形、`nail` 起重出锋、`na` 捺、`press`、`fan`、`robe`、`rise` 由细到粗、`cone`、`dot` |
| `darkDir` + `side` + `brWet` | 含墨笔：浓的一侧朝 darkDir（如 `[0,-1]` 朝上） | side .7～.9，brWet true |
| `body` | 墨体倍数（含墨笔常 .2～.3，让笔毫做主） | |
| `seed` | 种子，**一定写死** | |
| `gapLen` | 断墨参考长度（反复重画、形变的笔固定它） | |
| `color` | 颜色笔（画进 col 层），如 `VERM` | |
| `solid` | 书法实笔 | |

## 山水

```ts
ridgeFn(peaks: [x, 峰高, 半宽][], base: number /* 山脚线 y */, seed = 1, rough = 18): (x) => y
mountain(L, { ridge, depth, tone, rim?, rimW?, mist?, seed?, xmask?, x0?, x1? })  // 逐像素，放进 cached
cun(L.ink, { x0, x1, ridge, tone, cun?, moss?, seed?, cunLen?, cunW?, mossR?, s? }) // 披麻皴 + 苔点（s 传 u）
cliff(L.ink, x, y, s, seed = 3, flip = 1)       // 崖：(x,y) 崖顶左端，约 250×260 单位 × s，flip=-1 崖面朝左
pine(L.ink, x, y, s, seed = 5, t = 0, wind = 0, flip = 1) // 松：(x,y) 树根，约 230 单位高 × s
reed(L.ink, x, y, h, s, seed = 9, bend = 0, tone = .8)    // 芦苇：只放前景
ripple(L.ink, x, y, r, a, seed = 1, sq = .2, w = 3)       // 一圈墨圈（缺口 1.86π）
rippleAt(L.ink, x, y, age, s = 1, seed = 1, maxR = 70)     // 落脚 age 秒后的墨圈，2.4 秒淡出
waterStreaks(L.ink, x0, x1, y, n, s = 1, seed = 31)        // 水面干笔水痕
```

参考值【测】：远山 `tone .12～.16, rim .55, rimW 24u, mist .9`，不加皴；中山 `tone .44～.46, rim .8～1, rimW 14～20u, mist .7` + `cun`；近山 `tone .5～.55, rim .85～1, rimW 12～16u`。

## 浪

```ts
wave(L.ink, { x, y /* 浪脚 */, s, rise?, curl?, t?, seed?, am?, p? /* 逐笔画出 0..1 */ })  // 面朝左卷，浪高约 700×s
waveShape(o)                                     // 只要浪形（crest 浪顶等，局部坐标）
waveLines(L.ink, x0, x1, y, n, s = 1, t = 0, seed = 41, am = 1) // 宋人水纹线
```

## 人物

```ts
figure(L.ink, pose, { x, y /* 脚底 */, s /* 1=100px 高 */, dir /* 1 朝右 -1 朝左 */, seed, t, am, p /* 画出来的进度 */, boil, hat = true, sword = true, accent = VERM | null })
POSE.stand / leap / touch / skid / walk1 / walk2 / draw / front / bow / back / backWrite
mixPose(a, b, k)            // 两个姿势插值
leapCycle(phase) → { pose, lift }   // 轻功一步（phase 每 0.9 秒 +1）
walkCycle(phase) → pose
```

姿势字典：身高 100 单位、y 向下、脚底原点、面朝右；`v: 'side' | 'front' | 'back'`。新姿势可以复制一个改关节坐标。人物一律一拍二（`onTwos(t)`、`boil: Math.floor(c.f / 2)`），位置每帧走。

## 书法和飞白

```ts
GLYPHS                      // 有骨架的字：一 二 三 人 大 天 山 川 水 心 永
writeGlyph(L.ink, ch, box: [左, 上, 边长], p: number | number[], o?: { dry?, wet?, wk?, seed?, tone?, boil?, am? }): Stroke[]
glyphStrokes(ch, box, o): Stroke[]   // 只生成笔
seqProgress(strokes, p): number[]    // 整体进度 → 每笔进度
tipAt(strokes, i, p): [x, y]         // 第 i 笔写到 p 时笔尖位置
sweep(x0, y0, x1, y1, w, { dry = .62, seed, tone }): Stroke  // 飞白一笔，用 draw(L.ink, s, 进度)
```

## 时间工具

```ts
prog(t, a, b, ease?)          // a..b 秒的进度 0..1
onTwos(t)                      // 一拍二（12 fps）
bloomR(t, t0, dur, rMax)       // 墨晕半径
scrollPan(t, t0, t1, x0, x1)   // 手卷平移（easeInOutCubic）
holdPush(t, t0, hold, push = .05) // 静止推镜的缩放
clamp, lerp, ss, eo, eio, mulberry(seed), vnoise, vn2, fbm1, fbm2
```

## 规范

- 一镜一个 `InkPaper`；`paint` 只依赖 `c`，不要读外部可变状态。
- 种子写死；不要 `Math.random`（要随机用 `mulberry(seed)`）。
- 逐像素的东西进 `cached`；`cached` 的 key 带上镜头号，宽高变了会自动重算。
- 每帧的笔数控制在几百笔以内（一个人物约 40 笔，一道浪约 15 笔大笔）。
