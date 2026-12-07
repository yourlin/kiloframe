---
name: silkscreen-poster-kit
description: 「丝印旅行海报」Remotion 组件库的清单和接口：SilkStage 相机舞台、Ink 墨层、Poster 海报模板、Banner 横幅、Squeegee 刮板、ScreenFrame 网版、PrintTable 印刷台、TreeWipe 转场、WallBoard 系列墙、PrintCaptions 字幕。写镜头前读完。
---

# silkscreen-poster 组件库

全部从 `../../kit/silkscreen-poster` 导入。整个画面是**一个 SVG**：`SilkStage` 给相机，世界坐标里放台面、纸、网版、刮板；`overlay` 里放屏幕坐标的东西（树影转场、字幕）。画面只由 `useCurrentFrame()` 决定，组件里没有随机数和 CSS 动画。

## 1. 标准写法

```tsx
import React from "react";
import {
  SilkStage, PrintTable, RegTape, SheetShadow, Poster, ScreenFrame, Squeegee, PrintCaptions,
  PALETTES, PW, PH, ART, buildScene, wipeFront, seg, EASE, lerpCam, useShotTime, useCapZ,
} from "../../kit/silkscreen-poster";
import { captionsOf } from "../../slate/captions";

const PO: [number, number] = [-500, 420];            // 海报左上角（世界坐标）
const scene = buildScene("coast", 7);                // 建在组件外：只建一次
const pal = PALETTES.harbour;
const content = { header: "海湾灯塔", name: "北岬步道", num: "01",
  stats: [{ label: "难度", value: "轻松", level: 1 }, { label: "距离", value: "4 公里" }, { label: "开放", value: "8:00—18:00", accent: true }] };
const PULLS: Record<string, number> = { sky: 0.3, far: 0.9, mid: 1.5, near: 2.1 }, PD = 0.45;   // 一刮一拍

export default function Shot() {
  const { t } = useShotTime();
  const cap = useCapZ();                               // 竖屏时把缩放压进画面宽度
  const full = { x: 0, y: PO[1] + PH / 2 - 10, z: cap(0.66, 1000) };
  const band = { x: 0, y: PO[1] + 1290, z: cap(1.5, 960) };
  const cam = lerpCam(full, band, EASE.inOut(seg(t, 3.2, 4.0)));
  const prog = (g: string) => seg(t, PULLS[g] ?? PULLS.near, (PULLS[g] ?? PULLS.near) + PD);
  const lift = seg(t, 2.6, 3.0);
  return (
    <SilkStage cam={cam} overlay={<PrintCaptions t={t} captions={captionsOf("01")} band={pal.near} ink={pal.sun} />}>
      <PrintTable avoid={[[PO[0], PO[1], PW, PH]]} inks={[pal.sky2, pal.mid, pal.near, pal.sun]} />
      <RegTape x={PO[0]} y={PO[1]} w={PW} h={PH} />
      <SheetShadow x={PO[0]} y={PO[1]} w={PW} h={PH} a={0.22} />
      <g transform={`translate(${PO[0]} ${PO[1]})`}>
        <Poster scene={scene} content={content} pal={pal} st={{ prog, band: seg(t, 3.0, 3.3), trail: seg(t, 3.0, 3.6),
          name: seg(t, 3.3, 3.6), header: seg(t, 3.3, 3.6), items: [3.75, 3.93, 4.11].map((a) => seg(t, a, a + 0.18)) }} />
      </g>
      {lift < 1 && <ScreenFrame box={[PO[0] - 70, PO[1] - 70, PW + 140, PH + 140]} lift={EASE.ss(lift)} frame={44} />}
      {Object.entries(PULLS).map(([g, a]) => {
        const q = seg(t, a, a + PD);
        if (q <= 0 || q >= 1) return null;
        const y = PO[1] + wipeFront([0, ART[1] - 60, PW, ART[3] + 120], "down", Math.min(1, q * 1.35), 30) - 46;
        return <Squeegee key={g} a={[PO[0] - 30, y]} b={[PO[0] + PW + 30, y]} lead={[0, 1]} color={g === "sky" ? pal.sky1 : pal[g as "far" | "mid" | "near"]} roll={y / 30} scale={1.3} />;
      })}
    </SilkStage>
  );
}
```

**图层顺序**：`PrintTable` → 定位胶带、纸影 → 纸（`Poster`/`Banner`）→ `WetSheen` → `ScreenFrame` → `Squeegee`；`overlay`：`TreeWipe` → `PrintCaptions`。刮板的位置要和 Poster 里这一组的拉墨前沿对上：海报场景层是向下刮，前沿 = `PO.y + wipeFront([0, ART[1]-60, PW, ART[3]+120], "down", min(1, q*1.35), 30) - 60`，刀口再往前 14。

## 2. 舞台和相机（Stage.tsx）

| 名称 | 类型 | 说明 |
|---|---|---|
| `SilkStage` | `{cam: Cam; children; overlay?: ReactNode; bg?: string}` | 铺满画面的 SVG，带纹理贴图。必须是镜头的根 |
| `Cam` | `{x: number; y: number; z: number; rot?: number}` | 看向世界坐标 (x,y)；z = 每单位像素数（以短边 1080 为基准）；rot 弧度 |
| `lerpCam(a,b,t)` / `logCam(a,b,t)` | `Cam` | 线性 / 缩放按对数插值（拉远到墙时用） |
| `camTrack(t, [[秒, Cam], …], ease?)` | `Cam` | 关键帧相机，默认 easeInOutCubic |
| `fitCam(box, W, H, margin?)` | `Cam` | 让世界里的框正好放进画面 |
| `useCapZ(margin=0.03)` | `(z, worldW) => z` | 竖屏适配：把 z 压到 worldW 宽能完整入画 |
| `TreeWipe` | `{t; t0; color; dur?=0.6}` | 屏幕空间树影转场，t0 时盖满画面，在 t0 换张；color 用上一张的 near |
| `wallLayout(n, W?, H?)` | `{s, pw, ph, bs, bw, bh, banner:[x,y], posters:[x,y][]}` | 墙面布局（世界 = 一面 W×H 的墙，相机 `{x:W/2, y:H/2, z:1}` 看全）；竖屏 3 张以上排两列 |
| `WallBoard` | `{W?; H?; children; colors?}` | 竖向木板墙 + 挂镜线 |
| `Hung` | `{x; y; s; w; h; pins?; children}` | 墙上一张纸：影子、缩放、图钉；children 用纸自己的单位画 |
| `WallGlint` | `{t; t0; t1; rects: Box[]; W?; H?}` | 墙上纸面扫过一道 10% 的斜向光泽 |
| `PrintCaptions` | `{t; captions: {text, from, to}[]; band?; ink?; paper?}` | 常驻印刷色带字幕，每句 0.18 s 一刮印上；放 overlay 里，`captionsOf("NN")` 直接给 |

竖屏用世界宽高时：`const u = Math.min(W, H) / 1080; const WW = W / u, WH = H / u;`（见 demo/D3）。

## 3. 海报和横幅（Poster.tsx）

`<Poster scene content pal st? seed? paper?>`：海报 1000×1500，左上角在当前原点。
- `content: PosterContent = { header: string; name: string; num?: string; stats: StatItem[] }`；`StatItem = { label; value; level?: 1|2|3（难度小山形）; accent?: boolean（点缀色印） }`。stats 1～4 项。name 建议 ≤ 8 个汉字（自动缩 122→60），header ≤ 12 个汉字；`num` 是 2～3 个字符的编号（01、02、A），不要放词语。
- `st: PrintState`（都不给 = 印好的海报）：
  - `prog(group, id) => 0..1`：每个刮印组 `sky`（含太阳）/ `far` / `mid`（ridge 的几道山梁也算 mid）/ `near`；
  - `header`、`band`、`name`、`trail`：0..1（不给 = 1；**内置场景都带步道虚线，题材不是路线时 `trail: 0`**）；`items: number[]` 每个统计项；
  - `off(id, plane) => [dx,dy]`、`sep`、`reg`：松版（用 `looseLayers` 给）；
  - `swap: { pal, p, angle? = -0.2 }`：换色重印；刀口两端 `swapBlade(p, angle)`；
  - `dir`：场景层刮的方向（默认 "down"）；`finish: false` 关掉墨斑针孔。
- `seed`：套色错位和前沿参差的种子，每张海报给不同的数。

`<Banner title pal footer? sky? titleP? footerP? paper? finish?>`：1800×440 横幅。`title` 字符串或两行数组；天空分色带 + 镂空太阳环 + 远山 + 片名 + 深色底条。分色刮的墨珠分段 `BANNER_BANDS`（`sky2 [0,150]`、`sky1 [150,300]`、`far [300,374]`）。

常量：`PW=1000, PH=1500, ART=[26,26,948,1164]`（场景坐标的画面区），`BAND=[26,1148,948,326]`，`BW=1800, BH=440`。

## 4. 场景（scenes.ts）

`buildScene(name: "lake"|"waterfall"|"ridge"|"forest"|"coast", seed?) => Scene`（有缓存）。
`Scene = { planes: Plane[]; trail: {x,y,plane}[]; sun?; summit? }`；`Plane = { id; depth; side?; parts: Part[] }`；`Part = { ink: InkKey; d: string; knock?: string; sub?: 0|1 }`。
- planes 按印刷顺序（远→近）；`ink` 是调色板键；`sub: 1` 点缀色晚半拍；`depth` 只在松版视差里用（1 = 纸面）。
- **自己写场景**：照这个结构拼一个对象（`skyPlane(sunKnock, bandTop, bandBot)` 给天空层），层 id 用 `sky`/`sun`/`far`/`mid`/`near` 才能被 `prog` 分组。坐标 1000×1500，画面区 y 26..1190。

## 5. 形状工具（paths.ts，全部返回 SVG d 字符串）

`rectPath`、`polyPath(pts)`、`circlePath`、`ellipsePath`、`ringPath(x,y,r0,r1)`、`unionPath(list)`、`PathB`（拼路径：moveTo/lineTo/quadTo/rect/ellipse/poly/add/d）、`ridgeLine(a,b,rough,depth,seed)`（中点位移山脊点列）、`mountainRange(x0,x1,yBase,peaks,seed,rough)`、`facets(peaks,side,depth,seed)`（受光面）、`pine(p,x,base,h,w,tiers)`、`forestRow(...)`、`sunParts(x,y,r,rings) => {disc, knock}`、`wavesPath`（水面反光短条）、`bandSteps(x,w,y0,y1,n,curve)`（阶梯色带）、`dashPath(pts, reveal)`（虚线，用 stroke 画、宽 7）、`wipeRegion(box, dir, p, seed, tail, step)`（拉墨前沿 = 已印区域，给 clip）、`wipeFront(box, dir, p, tail)`（前沿位置）。

## 6. 墨和纸（Ink.tsx）

| 名称 | 参数 | 说明 |
|---|---|---|
| `Ink` | `{d; knock?; color; reg?: [dx,dy]; clip?: string; sheen?: 0..1; trap?: 0..1; lw?; opacity?}` | 一块不透明平涂墨；clip 给 `wipeRegion(...)`；场景层用 `sheen 1, trap 1` |
| `InkText` | `{text; x; y; size; color; weight?=900; anchor?; tracking?(em); condense?=0.8; maxWidth?; minSize?; reg?; clip?; heavy?}` | 印上去的一行字；weight ≥ 800 自动加粗描边 |
| `PaperSheet` | `{x; y; w; h; paper?}` | 纸面 |
| `InkFinish` | `{x; y; w; h; amt?}` | 墨斑 + 针孔，盖在整张纸最上面 |
| `Clip` | `{d?; transform?; children}` | 用一块区域裁切 |
| `textWidth(text,size,weight,tracking,condense)` / `fitSize(...)` | number | 量字宽、自动缩字号 |
| `SilkDefs` | — | 纹理贴图 defs（SilkStage 里已有） |

## 7. 印刷道具（Press.tsx）

| 名称 | 参数 | 说明 |
|---|---|---|
| `Squeegee` | `{a: Pt; b: Pt; lead: Pt; color?; beads?: {t0,t1,color}[]; roll?; handle?=1; scale?; seed?; opacity?}` | 刮板（刀口 a→b，向 lead 前进）；beads 分色刮；roll 用 前沿/30；斜刮特写 `handle` 0～0.3 |
| `ScreenFrame` | `{box; lift?: 0..1; frame?=34; mesh?; meshLine?; meshStep?; emulsion?; emulsionAlpha?; tape?}` | 网版；lift 用 `EASE.ss(seg(t, a, a+0.4))`；印完 lift=1 后不要再画 |
| `WetSheen` | `{box; front; dir?; amount}` | 湿墨反光，amount = 1 − seg(t, 刮完, 刮完+0.8) |
| `PrintTable` | `{area?; avoid?: Box[]; inks?: string[]; seed?}` | 旧木工作台；avoid 是纸的位置，inks 是墨渍颜色（用本片的墨） |
| `RegTape` / `SheetShadow` | `{x; y; w; h}` / `+a?` | 定位胶带 / 纸影 |

## 8. 时间、颜色、招牌动作

- `useShotTime() => {t, f, fps, dur, s(秒), p(a,b,ease)}`；`seg(t,a,b)`；`EASE.linear/ss/inOut/out/in`；`BEAT = 0.6`；`readTime(text)`。
- `PALETTES`（dawn、noon、golden、dusk、night、harbour、winter、banner）、`Palette`、`PAPER`、`TABLE`、`WALL`、`pickInk(bgs, cands, need)`、`contrast`、`mix`、`shade`、`mulberry(seed)`、`hash`、`FONT`。
- `looseLayers({t, climb:[a,b], clack, camY, topY, pass?}) => {off, sep, reg, u, loose, settle}`；`climbEase(u)`：爬升曲线。

## 9. 注意

- 一个 `Poster` 有几十块墨：同一画面最多 4 张；`buildScene` 和自己的大路径放在组件外面建。
- 换张（`TreeWipe`）时在 `t >= t0` 那一帧切换内容，前后两张的相机可以完全不同。
- 镜头开头就要有台面和纸（空纸也行），不要从空白开始。
- 画面里不放声音组件。示范镜头和试写镜头不放字幕（也就不要 import captionsOf）。
