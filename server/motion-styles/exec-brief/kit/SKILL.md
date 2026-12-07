---
name: remotion-exec-brief
description: 「商务简报」Remotion 组件库的组件清单和接口：纸面、12 栏网格、2.5D 慢推摄影机、大字陈述、Kicker、章节卡、大数字、左右对比、流程图、时间轴、引语、清单、卡片、配图、字幕胶囊、转场。
---

# exec-brief 组件库

做片时在 `src/kit/exec-brief/`，镜头里 `import { … } from "../../kit/exec-brief";`。全部按 `useCurrentFrame()` 计算，可任意跳帧；时间参数一律是**秒**（镜头内 `T.t`），尺寸一律是**像素**（乘 `u`）。

## 1. 镜头标准写法

```tsx
import React from "react";
import { BriefShot, Paper, Folio, Kicker, Statement, CamLayer, useSlowPush, useShotTime, useStage, BriefCaptions } from "../../kit/exec-brief";
import { captionsOf } from "../../slate/captions";

export default function Shot() {
  const T = useShotTime();                       // T.t 秒、T.f 帧、T.dur 总秒数、T.p(a, d, ease)、T.at(i, t0, gap)
  const { W, H, u, m, col, span } = useStage();  // 12 栏网格：m 页边距、col(c) 第 c 栏左边、span(n) 跨 n 栏的宽
  const cam = useSlowPush(1, 1.05, { x: W * 0.45, y: H * 0.5 });
  return (
    <BriefShot accent="#C8371E">                 {/* 唯一强调色 */}
      <Paper>                                    {/* 纸面 + 页边线 + 暗角 */}
        <CamLayer cam={cam}>
          <Folio text="原因分析 · 02 / 05" t={T.t} t0={0.1} />
          <Kicker text="事实依据" serial="01" x={m} y={H * 0.16} t={T.t} t0={0.2} />
          <Statement lines={["授权还是不授权，", "其实不是关键。", "关键是授权之后，", "leader 还能不能**对结果负责**。"]}
            x={m} y={H * 0.26} px={84 * u} t={T.t} t0={0.9} gap={0.36} maxW={span(10)} underlineAt={0.9} />
        </CamLayer>
      </Paper>
      <BriefCaptions captions={captionsOf("01")} />   {/* 永远最上层 */}
    </BriefShot>
  );
}
```

图层顺序：`BriefShot` → `Paper` → `CamLayer`（内容）→ `BriefCaptions`。

## 2. 主题和工具（theme.ts、motion.ts、camera.tsx）

| 名字 | 说明 |
|---|---|
| `PAL` | `paper #F7F3EA` `paper2 #EEE8DA` `card #FBF9F4` `ink #16181E` `ink2 #3A3E47` `graphite #5C616B` `mute #8E939C` `rule #CDC6B6` `rule2 #E2DCCD` `shadow` `white` |
| `ACCENTS` | `vermilion #C8371E`（默认）、`cobalt #1F3DFF`、`forest #1E6B4B`、`gold #B8892B` |
| `FONT.serif / sans` | Noto Serif CJK SC / Noto Sans CJK SC |
| `labelStyle(px, weight=600, tracking=0.18)` | 标签 CSS：大写、宽字距、等宽数字 |
| `numStyle(px, weight=600)` | 数字 CSS：等宽数字、字距 −3%、行高 1 |
| `useAccent()` | 当前强调色 |
| `useStage()` | `{W, H, u, portrait, cx, cy, m, col(c), span(n), colW}` |
| `rgba(hex, a)`、`mix(h1, h2, t)` | 颜色工具 |
| `clamp lerp seg ss eo eo3 ei eio` | 夹紧、插值、区间进度、平滑阶跃、五次缓出（标准）、三次缓出 / 缓入 / 缓入缓出 |
| `rise(t, t0, d=.7, dy=28)` → `{p, a, dy}` | 标准进场姿态（升起 + 淡入）；`riseStyle(...)` 直接给 CSS |
| `countTo(p, from, to, decimals)` | 计数字符串 |
| `keys(t, [[秒, 值]…], ease)`、`zoomKeys(...)` | 多段关键帧 / 对数空间缩放关键帧 |
| `TIMING` | `reveal .7` `stagger .14` `rule .9` `marker .6` `count 1.4` `settle .5` `min .25` |
| `useShotTime()` | `{t, f, fps, dur, p(a, d, ease), at(i, t0, gap)}` |
| `useSlowPush(z0=1, z1=1.05, focus?)` → `cam` | 整镜缓慢推进的摄影机；focus 只在放大余量里平移，纸边不出画 |
| `useCamera({x, y, zoom})` → `cam`、`cam.proj(x, y, z)`、`cam.scaleAt(z)` | 自定义摄影机 |
| `<CamLayer cam z?>` | 子元素放进深度 z 的世界平面（子元素按世界坐标绝对定位）；z>0 朝镜头，视差更大 |

## 3. 纸面（Paper.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `BriefShot` | `accent?` | 镜头外壳：纸色、字体、强调色 |
| `Paper` | `light?=1` `vignette?=.08` `margins?=true` `children` | 纸面渐变 + 顶部暖光 + 页边线 + 内容 + 暗角 |
| `Vignette` | `a?` | 四角暗角 |
| `Rule` | `x y len dir?="h" p?=1 color?=PAL.rule w?=1` | 细线，从起点长出来（`p` 进度） |
| `Marker` | `x y w p? h?=6u color? a?=.9` | 强调色下划线 / 荧光笔（`a≈.35` 压在字下） |
| `Dot` | `x y s?=12u a? color?` | 强调色小方点（中心坐标） |
| `Folio` | `text t t0? side?="right"` | 右上角页眉 / 页码小标签 |

## 4. 文字（type.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `Statement` | `lines x y px?=88u lh?=1.32 t t0? gap?=.18 maxW? weight?=600 color? serif?=true align? underlineAt?` | 大字陈述，逐行升起；行里 `**短语**` 变强调色；`underlineAt` 是强调段出场后几秒扫下划线 |
| `Kicker` | `text x y t t0? px?=20u color? dot?=true serial?` | 小标签：方点 + 编号（强调色）+ 名称 |
| `ChapterCard` | `no title sub? t t0? x? y?` | 章节卡：240u 衬线编号（强调色）升起 → 墨色横线长出 → 标题、说明升起 |
| `Quote` | `text by? x y w t t0? px?=56u` | 引语：淡强调色大引号 + 衬线正文 + 署名 |
| `Body` | `text x y w t t0? px?=32u color? serif?` | 正文段，行高 1.6 |
| `parseEm(s)` | | 把 `**` 标记拆成段（自己排强调段时用） |

## 5. 数据与结构（data.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `Stat` | `value from?=0 decimals?=0 unit? prefix? label? x y px?=200u t t0? d?=1.4 color?=ink group?=true align?` | 大数字计数 + 单位 + 说明；一屏一个 |
| `Compare` | `left right x y w t t0? titlePx? itemPx?`；`side = {title, items, tone?: "plain"\|"accent"}` | 左右对比两栏，中线长出，条目逐条升起 |
| `Flow` | `nodes x y w t t0? gap?=.55 h?=150u`；`node = {title, sub?, accent?}` | 流程图：卡片一字排开，细线连接；字号随卡宽自适应 |
| `Timeline` | `steps x y w t t0? gap?=.7 upto?`；`step = {label, text?}` | 时间轴：亮段推进、刻度点亮、标签升起 |
| `Card` | `x y w h? t t0? accentEdge? pad? children` | 卡片（子元素相对坐标） |
| `List` | `items x y w t t0? px?=32u gap?=.22 numbered?` | 清单，逐条升起 |
| `Dots` | `x y n? a?` | 一行小圆点（装饰，克制） |

## 6. 配图与字幕（Figure.tsx、Captions.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `Figure` | `src x y w h caption? t t0? push?=.06 desat?=.15 r?` | 带框配图，升起淡入、图内慢推、图注 |
| `BriefCaptions` | `captions` | 镜头字幕（底部墨色胶囊，常驻只换字） |
| `CaptionPill` | `text a? width? px?` | 单个字幕胶囊（需要自己控制时） |

## 7. 转场（transitions.tsx）

`PRESENTATIONS`：`paperSlide`（默认，翻页推入）、`ruleWipe`（细线扫过）。`TRANSITION_FRAMES = 12`。由平台在 Root 里插入，镜头代码不用管。
