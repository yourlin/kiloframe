# 丝印旅行海报 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/silkscreen-poster/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图（竖屏坐标换算见 D3）。

## 每镜怎么拼

- 全部从 `../../kit/silkscreen-poster` 引入。整个画面是**一个 SVG**：`SilkStage` 给相机，世界坐标里放台面、纸、网版、刮板；`overlay` 里放屏幕坐标的东西（树影转场、字幕）。画面只由 `useCurrentFrame()` 决定，组件里**没有随机数和 CSS 动画**。
- 图层顺序固定：`PrintTable` → 定位胶带、纸影 → 纸（`Poster`/`Banner`）→ `WetSheen` → `ScreenFrame` → `Squeegee`；`overlay`：`TreeWipe` → `PrintCaptions`。
- 刮板位置要和 `Poster` 这一组的拉墨前沿对上：场景层向下刮时，前沿 = `PO.y + wipeFront([0, ART[1]-60, PW, ART[3]+120], "down", min(1,q*1.35), 30) - 60`，刀口再往前 14。
- **不放声音组件**；示范镜头和试写镜头不放字幕（不 import `captionsOf`），正式镜头字幕放 `overlay` 里用 `PrintCaptions`。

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

## 风格规则 → 组件

### 刮印与墨层

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 刮板推墨，一色一层印出画面 | `Squeegee`（刀口 `a→b`，向 `lead` 前进；`roll` 用前沿/30 控制滚动）配 `wipeRegion`/`wipeFront` 算拉墨前沿 |
| 不透明平涂色块 | `Ink`（一块不透明平涂墨，`clip` 配 `wipeRegion(...)` 做拉墨遮罩；场景层用 `sheen 1, trap 1`） |
| 套色偏移，色块间露出细纸白缝 | `Poster.st.off(id, plane)`、`sep`、`reg`，或 `Ink` 的 `reg: [dx,dy]` |
| 网版 | `ScreenFrame`：`lift` 用 `EASE.ss(seg(t,a,a+0.4))`，印完 `lift=1` 后不要再画 |
| 湿墨反光 | `WetSheen({box, front, dir?, amount})`，`amount = 1 - seg(t, 刮完, 刮完+0.8)` |
| 墨斑、针孔 | `InkFinish`，盖在整张纸最上层；`Poster.st.finish: false` 可关掉 |

### 天空阶梯色带（代替渐变）

| 风格规则 | 实现 |
|---|---|
| 天空用阶梯色带，不用渐变 | `bandSteps(x,w,y0,y1,n,curve)`（形状工具）+ 场景 `skyPlane`；`Scene.planes` 里 `id: "sky"` 的层归 `prog("sky")` 控制 |
| 远山、树林 | `ridgeLine`、`mountainRange`、`facets`（受光面）、`pine`/`forestRow` |
| 太阳/镂空 | `sunParts(x,y,r,rings) => {disc, knock}` |
| 水面反光 | `wavesPath` |

### 海报与横幅模板

| 风格规则 | 实现 |
|---|---|
| 同一构图换配色，表示季节或时段 | `<Poster scene content pal st?>` 的 `pal` 换成 `PALETTES` 里另一套（`dawn`/`noon`/`golden`/`dusk`/`night`/`harbour`/`winter`），或 `st.swap: {pal, p, angle?}` 做镜内换色重印 |
| 底部深色信息栏印出地名和数据 | `content: {header, name, num?, stats: StatItem[]}`，`StatItem.level` 控制难度小山形图标，`accent` 点缀色印 |
| 横幅片头 | `<Banner title pal footer? sky? titleP? footerP?>`：分色刮的墨珠分段用 `BANNER_BANDS` |
| 场景按印刷顺序建 | `buildScene("lake"|"waterfall"|"ridge"|"forest"|"coast", seed)`，层 id 必须用 `sky`/`sun`/`far`/`mid`/`near` 才能被 `st.prog` 分组识别 |

### 舞台、相机与转场

| 风格规则 | 实现 |
|---|---|
| 整屏 SVG 根 | `SilkStage({cam, children, overlay?, bg?})`，必须是镜头的根 |
| 相机运镜 | `lerpCam`/`logCam`（拉远到墙用对数）、`camTrack`（关键帧）、`fitCam`（框入画）、`useCapZ`（竖屏压缩放） |
| 换下一张海报 | `TreeWipe({t, t0, color, dur?})`：屏幕空间树影转场，`t0` 盖满画面时切换内容，前后相机可完全不同 |
| 挂墙展示多张 | `wallLayout(n, W?, H?)` + `WallBoard` + `Hung`（墙上一张纸）+ `WallGlint`（扫光） |

## 时间、颜色

`useShotTime() => {t, f, fps, dur, s(秒), p(a,b,ease)}`；`seg(t,a,b)`；`EASE.linear/ss/inOut/out/in`；`BEAT = 0.6`。`PALETTES`、`PAPER`、`TABLE`、`WALL`、`pickInk`、`contrast`、`mix`、`shade`、`mulberry(seed)`、`hash`。

## 不要用 / 常见坑

- 不要用 `Math.random`，画面只由 `useCurrentFrame()` 决定，随机用 `mulberry(seed)`/`hash`，种子固定建在组件外（`buildScene`、大路径都在组件外只建一次）。
- 不要在 `SilkStage` 上叠独立于相机坐标的 HTML/CSS，台面、纸、网版、刮板都在 `SilkStage` 的 SVG 世界坐标里。
- 一个 `Poster` 有几十块墨，同一画面最多放 4 张。
- 场景不是路线主题时记得把 `st.trail` 设为 0（内置场景默认带步道虚线）。
- 镜头开头就要有台面和纸（哪怕是空纸），不要从空白开始。
- 不放声音组件。
