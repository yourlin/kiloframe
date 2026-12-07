---
name: remotion-exec-dark
description: 「深色管理简报」Remotion 组件库的组件清单和接口：近黑舞台、照片底板、整片进度条、Kicker、章节卡、片名卡、片头片尾卡、大字陈述、玻璃卡、大数字、点阵、圆点行、四周卡片时间轴、圆环、带刻度的进度条、两扇门、漏斗、交接箭头、群聊卡、字幕、转场。
---

# exec-dark 组件库

做片时在 `src/kit/exec-dark/`，镜头里 `import { … } from "../../kit/exec-dark";`。全部按 `useCurrentFrame()` 计算，可任意跳帧；时间参数一律是**秒**（镜头内 `T.t`），尺寸一律是**像素**（乘 `u`）。

## 1. 镜头标准写法

```tsx
import React from "react";
import { staticFile } from "remotion";
import { DarkShot, Stage, Plate, Progress, Kicker, Card, CardTitle, List, Statement, CamLayer, useSlowPush, useShotTime, useStage, DarkCaptions } from "../../kit/exec-dark";
import { captionsOf } from "../../slate/captions";

export default function Shot() {
  const T = useShotTime();                       // T.t 秒、T.f 帧、T.dur 总秒数、T.p(a, d, ease)、T.at(i, t0, gap)
  const { W, H, u, m, cx, top, bottom } = useStage();  // m 页边距 96u；top / bottom 内容区（Kicker 之下、字幕区之上）
  const cam = useSlowPush(1, 1.02, { x: cx, y: H * 0.5 });
  return (
    <DarkShot accent="#F5A524">                                            {/* 唯一强调色 */}
      <Stage>                                                              {/* 近黑径向渐变 */}
        <Plate src={staticFile("gen/p_report.jpg")} shade="right" brightness={0.56} />   {/* 照片底板：渐进蒙版（右暗左亮，内容放右）、慢推 + 微漂移 */}
        <CamLayer cam={cam}>
          <Statement lines={["周报机制 = **控制点**"]} x={m} y={top + 20 * u} px={58 * u} serif={false} weight={800} t={T.t} t0={0.6} />
          <Card x={m} y={top + 140 * u} w={560 * u} h={440 * u} t={T.t} t0={1.2} accentEdge>
            <CardTitle text="AI · 检查与提炼" accent />
            <List items={["数据有没有？", "结论清不清楚？", "风险有没有暴露？"]} marks={["red", "amber", "red"]} x={0} y={70 * u} w={480 * u} t={T.t} t0={1.5} />
          </Card>
        </CamLayer>
        <Kicker no="02" chapter="方案与行动" section="改变什么 · 人和 AI 如何分工" t={T.t} />
      </Stage>
      <Progress at={65.1} total={119.8} t={T.t} marks={[21.3, 65.1]} />   {/* at = 本镜在整片的起点秒 */}
      <DarkCaptions captions={captionsOf("08")} />                         {/* 永远最上层 */}
    </DarkShot>
  );
}
```

图层顺序：`DarkShot` → `Stage` → `Plate` → `CamLayer`（内容）→ `Kicker` →（章节第一镜）`ChapterCard` → `Progress` → `DarkCaptions`。

## 2. 主题和工具（theme.ts、motion.ts、camera.tsx）

| 名字 | 说明 |
|---|---|
| `PAL` | `bg #0E1116` `bg2 #1B212C` `bg3 #0A0C10` `text #F2EFE9` `text2 #D8D3CA` `mute #9AA1AD` `card rgba(16,19,25,.58)` `cardBorder` `rule` `rule2` `shadow` `red #E5484D` `green #30A46C` `white` |
| `ACCENTS` | `amber #F5A524`（默认）、`gold #D9A441`、`coral #FF7A59`、`cyan #5FD4FF` |
| `FONT.serif / sans` | Noto Serif CJK SC / Noto Sans CJK SC |
| `labelStyle(px, weight, tracking)`、`numStyle(px, weight)`、`glassStyle(u, borderColor?)` | 标签、数字、玻璃卡的 CSS |
| `LAYOUT` | `margin 96` `top 150` `bottom 190` `kickerTop 72` `progress 5` |
| `useAccent()`、`rgba()`、`mix()` | 强调色、颜色工具 |
| `useStage()` | `{W, H, u, portrait, cx, cy, m, col(c), span(n), colW, top, bottom, innerH}` |
| `clamp lerp seg ss eo eo3 ei eio hash rnd keys zoomKeys countTo` | 同商务简报 |
| `riseBlurStyle(t, t0, d=.9, dy=30)` | **标准进场**：上移 + 由模糊到清晰 |
| `slideInStyle(t, t0, d=.9, dx=60)` | 从左滑入（清单条目） |
| `popStyle(t, t0, d=.75)` | 0.8 → 1 弹出，带很轻的过冲（节点、门、圆环内核） |
| `TIMING` | `reveal .85` `stagger .3` `rule .9` `marker .6` `count 1.6` `settle .5` `min .25` |
| `useShotTime()`、`useSlowPush(z0=1, z1=1.05, focus?)`、`useCamera`、`<CamLayer cam z?>` | 同商务简报；本画风推进 1.02～1.04 |

## 3. 舞台（Stage.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `DarkShot` | `accent?` | 镜头外壳：近黑底、字体、强调色 |
| `Stage` | `children` | 径向渐变底 |
| `Plate` | `src t? dur? brightness?=.52 from?=1.09 to?=1 kx?=["1%","-1%"] shade?="left"\|"right"\|"center"\|"warm"\|"none" intro?` | 照片底板：亮度 .42～.62、降饱和、冷暖色调、**方向性渐进蒙版**（内容侧 90% → 照片侧 25%）、轻暗角、Ken Burns 慢推 + 微漂移（不传 t/dur 也动）；`shade="left"` 左暗右亮、内容放左边，`"right"` 反之；居中大字才用 `"center"` |
| `Vignette` | `a?` | 暗角 |
| `Progress` | `at total t marks?` | 整片进度条（底部 5u）：`at` 本镜起点秒、`total` 全片秒、`marks` 章节起点 |
| `Kicker` | `no chapter section? t t0? px?=26u` | 左上角：琥珀编号 + 灰章名 + 白小节名 |
| `Rule` | `x y len dir? p? color? w? glow?` | 细线；`glow` 是两头透明的琥珀片头线，从中心长出 |
| `Marker` | `x y w p? h?=4u color? a?` | 下划线 / 划掉线（`color={PAL.red}`） |
| `Dot` | `x y s? a? color? glow?` | 圆点 |

## 4. 文字（type.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `Statement` | `lines x y px?=56u lh?=1.4 t t0? gap?=.3 maxW? weight?=700 color? serif?=true align? underlineAt? shadow?=true` | 大字陈述，逐行由模糊到清晰升起；`**短语**` 变琥珀 |
| `Chars` | `text t t0? step?=.12 px serif? weight? color? tracking? emFrom?` | 逐字出现（片名、品牌字） |
| `ChapterCard` | `no title section? t t0?` | **镜内**章节卡：1.6 秒压暗 75% + 居中 88u 大标题 → 收小飞到左上角（之后 `Kicker` 接着显示） |
| `TitleCard` | `title sub? line? t t0?` | 片名卡：180u 衬线片名逐字出现 + 副题 + 带下划线的一句 |
| `BrandCard` | `brand em? tail? title? t t0?` | 片头卡（两条琥珀细线 + 150u "Team **O6**" + "出品"）；给 `title` 就是片尾卡 |
| `Quote` | `text by? x y w t t0? px?=40u` | 引语（衬线、`**短语**` 琥珀）+ 署名 |
| `Body` | `text x y w t t0? px?=38u color? align?` | 说明文字 |
| `parseEm(s)` | | `**` 标记拆段 |

## 5. 数据与结构（data.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `Card` | `x y w h? t t0? accentEdge? glow? pad?=36u children style?` | 玻璃卡（子元素相对坐标） |
| `CardTitle` | `text accent? px?=32u` | 卡片标题行 |
| `Stat` | `value from? decimals? suffix? unit? prefix? label? x y px?=124u t t0? d?=1.6 color?=琥珀 group? align?` | 大数字计数；`suffix="+"` 计满后出现 |
| `DotMatrix` | `n x y w h t t0? d?=2.2 cols?=200 color?` | 点阵（上万个点，按行渐铺） |
| `DotRow` | `n x y cols?=12 gap?=50u r?=16u t t0? step?=.06 color?` | 几十个圆点逐个弹出 |
| `WeekCards` | `steps x y w t t0? gap?=.6 h?=330u`；`step = {label, lines, hi?}` | 四周时间轴：琥珀横线 + 四张卡 |
| `Rings` | `n x y t t0? step?=.25 labels? gap?` | 一排圆环 W1…Wn 逐个点亮 |
| `Ring` | `x y s?=190u t t0? dashed? label? mark?="?" snap?` | 单个控制点：`dashed` 缺失（虚线 + 跳动 ?）、`snap` 嵌入 |
| `Meter` | `x y w t t0? value mark? markLabel? valueLabel? h?=56u` | 带刻度的进度条（七成 vs 我们手里） |
| `Doors` | `x y t t0? labels? mark? gap?` | 两扇门 |
| `Funnel` | `x y w? h? t t0? inLabel? midLabel? outTitle? outSub? passEvery?=9` | 漏斗 + 粒子流 |
| `Handoff` | `x y w t t0? from to fromSub? toSub? label? strike? cardText? slideAt? strikeAt?` | 交接箭头：任务卡滑过去、"授权"被划掉、弹出"甩出去" |
| `List` | `items x y w t t0? px?=36u gap?=.45 marks? accent?` | 清单逐条滑入；`marks` 红 / 琥珀 / 绿点（只给周报批注） |
| `RoleRows` | `rows x y t t0? gap?=1.6`；`row = {who, what, hi?}` | "Leader —— 对结果负责" 两行 |

## 6. 群聊、字幕（Chat.tsx、Captions.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `ChatCard` | `channel items x y w t t0? grayAt?`；`item = {kind:"alert"\|"msg"\|"divider"\|"typing", at, …}` | 群聊卡：消息按镜内秒 `at` 出现；`grayAt` 整卡转灰 |
| `GreenPill` | `text x y t t0?` | 绿色胶囊结论（全片一次） |
| `BigQuestion` | `x y t t0? px?=300u` | 巨大的半透明琥珀 ? |
| `DarkCaptions` | `captions` | 镜头字幕（底部居中、半透明黑底白字） |
| `CaptionPill` | `text a? all? px?` | 单个字幕框 |

## 7. 转场（transitions.tsx）

`PRESENTATIONS`：`softFade`（默认，9 帧 = 0.3 s 叠化）、`chapterDip`（章节第一镜用：压到近黑再出来，接 `ChapterCard`）。`TRANSITION_FRAMES = 9`。由平台在 Root 里插入，镜头代码不用管；也可以写平台通用的 `cut`。
