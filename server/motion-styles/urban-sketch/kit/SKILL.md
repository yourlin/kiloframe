---
name: urban-sketch-kit
description: 钢笔淡彩组件库的接口清单：页面（静态层）、颜色到达场、镜头、动态图元（人物、草帽、自行车、任意形状）、画出来的风和手写字、字幕。
---

# 钢笔淡彩组件库（`src/kit/urban-sketch/`）

统一 `import { … } from "../../kit/urban-sketch"`。坐标一律是**页面像素**（一张大页面，常用 3840 × 2160），颜色是 `RGB = [r, g, b]`（`hex("#rrggbb")` 生成），点是 `Pt = [x, y]`，多边形 `Poly = Pt[]`。全部确定性：同样的 seed 画出同样的笔触，不用 `Math.random`，要随机就 `rng(seed)`。

## 1. 一个镜头的三层

```
SketchShot
 ├─ 静态页 page（buildPage 建一次）：颜色层 + 两层墨线（每一笔带"第几秒画到"）
 │    GL 合成：纸 × 淡彩（按颜色到达场 arrival 洇开）× 墨线（按笔顺揭开）
 ├─ draw(ctx, t, info)：每帧在页面坐标里画动态的东西（人物、道具、风、手写字）
 └─ 纸纹乘在最上面（动态的东西也带纸纹）
children：屏幕坐标的 HTML（字幕 SketchCaptions）
```

| 组件 / 函数 | 签名 | 说明 |
|---|---|---|
| `SketchShot` | `{ page: Page; arrival?: Arrival; camera: Cam \| (t) => Cam; draw?: (ctx, t, info: ShotInfo) => void; offset?: number; tooth?: number; children? }` | 一个镜头的完整画面。`t` = 镜头内秒数（帧 / fps + offset）。`info = { cam, boil, width, height, unit }` |
| `buildPage(spec)` | `{ id: string; W; H; windows?: [[开始秒, 时长秒], [开始秒, 时长秒]]; edge?: EdgeOpts \| false; build: (b: PageBuilder) => void } → Page` | 同一个 id 只建一次（放 `useMemo(() => buildPage(...), [])`）。`windows` 是两层墨线的时间窗，时间精度 = 时长 / 253，时间窗外的笔：早于开始的一直在，晚于结束的到结束才出现 |
| `EdgeOpts` | `{ margin?: [上, 右, 下, 左] (像素或 null); amp?: number; spray?: RGB[]; blank?: {x,y,rx,ry}[]; seed? }` | 页边碎成色点：边界 ±amp（默认 80）噪声，内侧 70 px 白色色点，外侧 70 px 彩色飞溅。默认 `[null, 60, 70, 60]`（上边不碎）。`blank` = 留空的椭圆（写标题的空白角） |
| `arrivalField(W, H, sources, o?)` | `sources: ArrivalSource[]; o: { amp?: 170; creep?: 0.028; cell?: 8; base? } → Arrival` | 颜色到达场。`sources` 为空 = 整页一开始就是彩色。`Arrival.T(x,y)` 到达时刻，`Arrival.colorAt(x,y,t)` 动态物体在这点的上色程度 0..1 |
| `ArrivalSource` | `{ x; y; t; v; R?; sy?; mask?: (x,y) => boolean; hard?; noise? }` | 从 (x,y) 在 t 秒开始，以 v 像素/秒洇开（常用 650～1500），R 以外按 creep 慢渗；`mask` 只在某一区（天空 / 楼 / 草地）生效；`hard` R 外不渗 |

**时间窗和颜色源要配合**：墨线先画（在 `windows` 里），颜色晚半拍到一拍（源的 `t` 晚于这一区的墨线）。没有颜色源覆盖的地方永远是线稿（`base: 999`，有源时的默认）。

## 2. PageBuilder（`build` 回调里用）

| 方法 | 说明 |
|---|---|
| `b.pen(pts, PenOpts?, When?)` | 一笔墨线。`When = { t0, dur, layer?: 0 \| 1 }`：t0 秒开始、dur 秒画完；不传 = 镜头开始就在 |
| `b.wash(poly, col, WashOpts?)` / `b.reserve(poly, a?, j?, seed?)` / `b.dab(x, y, r, ang, col, a, seed)` / `b.foliage(crown, FoliageOpts?)` | 画进颜色层：淡彩、留白（擦回纸色）、叶片色点、整团树冠 |
| `b.prims(prims, When?)` | 把一组图元（`sketchShape`、`figure`、`hat` 的结果）烘进静态页，墨线按顺序铺满 When |
| `b.eraseInk(poly, layer?)` | 擦掉这一层里形状范围内已画的线（近的挡远的） |
| `b.inPage(x, y, m?)` | 在页边以内（离边 m 像素）为 true |
| `b.R()` | 带种子的随机数 |

场景零件（都画进 `b`，数字是旧版公园页的）：

| 函数 | 说明 |
|---|---|
| `sky(b, { x0, x1, y0, y1, col?, deep?, n?, seed? })` | 天空：n 块大软边淡彩（浓度 0.14～0.26），中间浓、往上淡 |
| `cloud(b, x, y, rx, ry, belly?)` | 云 = 留白 + 云肚子一抹淡紫灰 `#b7b3c9` |
| `building(b, Building)` | 楼：`{ x, base, tiers: [[顶y, 半宽], …] 从下往上, col, far?, seed?, spire?: [底y, 顶y], pyramid?, tank?, glassy?, ink?: { t0, span, layer? } }`。留白 + 固有色 + 背光面（右 65%，混 45% 冷紫灰）+ 按台阶画上去的边线 + 一片片的窗。远的先画（近楼会擦掉远楼的线） |
| `buildingSources(page.buildings, { v?, delay? })` | 每栋楼一个颜色源：线画完 0.1 秒后上色，按台阶轮廓遮罩 |
| `insideBuilding(bd, x, y, pad?)` | 楼的真实轮廓测试（给 mask 用） |
| `tree(b, Tree)` | 树：`{ x, gy, crown, seed?, far?, big?, scale?, lw?, ink?: When, pal? }`。地面影子、树干、树冠留白 + 叶点、树干线、外缘断续的扇贝线和叶簇；树冠会擦掉后面已画的线 |
| `crownOf(x, y, r, seed)` | 四个圆组成的树冠 |
| `lawn(b, { y0, depth?, … })` / `grass(b, { y0, y1?, n?, depth?, avoid?: Poly[], when?: (x,y) => When })` | 草坪底色和横带、光斑 / 草的笔触（每簇 2～4 笔，越近越密越大） |
| `path(b, pts, { width: (y) => number, col?, when? }) → Poly` | 小路：留白 + 淡彩 + 碎石点 + 断续边线，返回路面多边形（给 `grass` 的 avoid） |
| `lamp(b, x, y, top, When?)` | 路灯 |
| `carrotPerson(b, x, y, S, { top, skin, hair, walk?, when? })` | 远处的"胡萝卜人"，配色取 `CROWD_TOPS / CROWD_SKIN / CROWD_HAIR` |

## 3. 底层笔触

| 函数 | 说明 |
|---|---|
| `penStroke(pts, PenOpts) → Stroke` | `PenOpts = { w?: 2.4 线宽; wob?: 1.1 抖动; over?: 4 出头; gap?: 断笔概率; seed?; smooth?: true; alpha? }` |
| `drawPen(ctx, st, p = 1, col = INK, alpha = 1, from = 0)` | 画到 p（画出来），从尾巴擦到 from |
| `wash(ctx, poly, col, WashOpts)` | `{ a?: 0.5 浓度; j?: 6 毛边; layers?: 3; edge?: 0.3 积色边; dx?, dy? 错位; seed? }`，乘法叠色 |
| `reserve(ctx, poly, a, j, seed)` / `dab(…)` / `foliage(ctx, crown, …)` | 同上，画在任意 canvas 上 |
| `rough(poly, amp, seed)`、`spline`、`resample`、`ellipse(cx, cy, rx, ry, n?)`、`rect(x, y, w, h)`、`sparkle(cx, cy, r, k?)`、`convexHull`、`inPoly`、`curve([[秒, Pt], …])` | 形状和轨迹工具 |
| `clamp lerp ss eio eo ei seg rng n2 fbm hex mix3 rgba` | 数学：`seg(t, a, b)` = t 在 [a,b] 里的进度；`eio` easeInOutCubic，`eo` easeOutCubic，`ei` easeInCubic |
| `INK PAPER SHADE SHADE_FIG HAZE LEAF FAR_LEAF PALETTES shade(c) haze(c)` | 颜色常量；`shade(c)` = 混 45% 冷紫灰，`haze(c)` = 混 50% 雾色 |

## 4. 动态图元（draw 回调里每帧生成、每帧画）

| 函数 | 说明 |
|---|---|
| `drawPrims(ctx, prims, { color?, ink?, clip? })` | 画图元：`color` 0..1 淡彩到了多少（0 纯线稿）；`ink` 墨线进度（数字或 `inkProgress(...)`）；`clip` 颜色剪裁（`bloomClip`） |
| `inkProgress(prims, t, t0, t1)` | t0→t1 墨线按图元顺序一笔笔出现 |
| `bloomClip(cx, cy, R, seed)` | 颜色从一点长出来的噪声圆；R 用 `半径 × eo(color)` |
| `sketchShape(poly, col, { ink?, wash?, offset?, reserve?, seed? }) → Prim[]` | **任意形状的钢笔淡彩**：留白 + 错位淡彩 + 不封口墨线（产品、招牌、杯子、图标都用它） |
| `inkLine(pts, { w?, wob?, over?, gap?, seed?, smooth?, alpha? }) → Prim` | 一条开放墨线图元 |
| `figure(look, pose, place, { seed?, boil? }) → Prims` | 速写人物。`place = { x, y (脚底), S (身高像素), yaw }`，yaw 0 背对镜头、−π/2 朝左、π/2 朝右、π 朝镜头。`prims.head = { c, r, fwd }`、`prims.hand = { L, R }` 给挂道具 |
| `Look` / `LOOKS` | 造型 `{ skin, top, bottom?, hair, shoe?, dress?, sleeve?: "long" \| "none", hairLong?, curly?, pants?, torso? }`；`LOOKS` 有 sundress、curly、cyclist、coral、jogger、lilac、mustard、chef、coat |
| `sit(o?) run(ph, k?, o?) walk(ph, o?) stand(o?) cycle(ph) dive(p) prone(p?) wave(ph, o?) mixPose(a, b, t)` | 姿势库（ph 是相位弧度：`run(t * 2π / 两拍秒数)`，一循环两步）。`o` 可以覆盖 `headYaw nod lean side twist hipY handL handR footL footR`（hand/foot 是身体坐标的目标点 `V(x, y, z)`，单位 = 身高） |
| `hat(c, r, [rx, ry, rz], { seed?, color? })` | 草帽（帽檐 + 帽冠，可任意翻转） |
| `bike(place, ph, col, { seed? })` | 自行车，和骑车人共用 place |
| `groundShadow(ctx, x, y, S, a?, col?, long?)` | 脚下的影子（乘法叠色扁椭圆） |
| `paperHalo(ctx, c, r, boil?, a?)` | 小主角身后的纸色光环 |

## 5. 画出来的力和字

| 函数 | 说明 |
|---|---|
| `windCurl(ctx, at, dir, age, { size?, side?, seed?, w? })` | 一道"~@"风线：0.4 秒画出，0.55 秒后 0.75 秒擦掉 |
| `gust(ctx, t, t0, from, to, { n?, spacing?, seed? })` | 一阵长风线（n 道，错开 0.28 秒） |
| `leafTrail(ctx, t, path, { n?, boil?, cols? })` | 跟着物体的叶片色点 |
| `ripples(ctx, t, t0, c, { n?, flat? })` | 水面涟漪 |
| `soundArcs(ctx, t, c, ang, { r?, period?, seed? })` | 声音画成三道弧 |
| `heatWaves(ctx, t, base, { n?, h?, spread?, seed? })` | 热气、蒸汽、香味的波浪线 |
| `handwrite(ctx, text, x, y, size, p, { weight?, col?, alpha?, rot?, align?, jitter?, tracking?, seed? }) → 宽度` | 页面上的手写字，p = 写到百分之几；`measureHand` 量宽度 |
| `underline(x, y, w)` | 下划线的三个点，配 `penStroke` + `drawPen` 画出来 |

## 6. 镜头

| 函数 | 说明 |
|---|---|
| `Cam = { cx, cy, z, rot? }` | z = 1：1080p 上 1 页面像素 = 1 屏幕像素（竖屏按宽 1080 算）；整页 = 屏幕宽 / W |
| `camPath([[秒, Cam], …], ease = eio)` | 关键帧镜头（推、拉、升、摇） |
| `springFollow(target, t0, t1, { stiffness?: 28, lead?: 0.15, offset? })` → `(t) => Pt` | 跟拍目标（临界阻尼弹簧，70 = 紧跟） |
| `shake(cam, t, t0, dur = 0.35, amp = 5)` / `whipRoll(t, t0, t1, amp = 0.025)` | 冲击抖动 / 甩镜头滚转 |
| `fitCam(box, width, height, pad?)` / `wholePage(page, width, height)` | 把一个框装进画面 / 整页（横竖屏都对） |
| `boilOf(t)` | 沸腾种子，每 1/12 秒变一次 |

## 7. 字幕

`<SketchCaptions captions={captionsOf("01")} />`（`{ text, from, to }` 秒），放在 `SketchShot` 的 children 里。下边距一条纸色毛边带 + 一道钢笔底线常驻，只换字；`scale` 调字号，`align` 左对齐（默认）或居中。
