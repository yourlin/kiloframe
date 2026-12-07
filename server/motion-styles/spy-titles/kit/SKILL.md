---
name: spy-titles-kit
description: 「60s 间谍片头」组件库（spy-titles）的组件清单和接口。写镜头前读完。
---

# spy-titles 组件库

统一从 `../../kit/spy-titles` 导入。**单位都是像素**（SVG 用户坐标，左上原点，y 向下），**角度都是弧度**，**时间都是秒**（镜头内，`useShotTime().t`）。整个画面是 `SpyShot` 里的一张全屏 SVG，所以下面的组件都是 SVG 元素，必须放在 `SpyShot` 里面。

## 1. 一个镜头的标准写法

```tsx
import React from "react";
import {
  SpyShot, Camera, CutLine, layoutLine, landAt, Floor, Agent, Courier, SpyCaptions,
  POSE, runPose, cyclePhase, C, EASE, seg, mix, tempo, twos, useShotTime, useStage,
} from "../../kit/spy-titles";
import { captionsOf } from "../../slate/captions";

const TM = tempo(132);                               // 节拍网格：TM.beat、TM.bar、TM.B(小节, 拍)

const Shot: React.FC = () => {
  const { t } = useShotTime();                       // t 秒；t2 = twos(t) 一拍二
  const { W, H, u } = useStage();                    // u = 短边/1080，所有尺寸乘 u
  const t2 = twos(t);
  const size = 520 * u, floor = H * 0.8;
  const lay = layoutLine("主演 特工", size);           // 每个字的位置：lay.letters[i].x / .w / .cx
  const x0 = (W - lay.width) / 2;
  const s = mix(1, 1.25, EASE.inOut(seg(t, 1.2, 2.2)));  // 摄像机：每帧连续
  const ax = mix(-200 * u, x0 + lay.letters[1].cx, seg(t2, 0, 1.6));  // 人物：一拍二
  return (
    <SpyShot ground={C.warm}>                        {/* 一场一种底色 */}
      <Camera cx={W / 2} cy={H / 2} s={s}>
        <Floor y={floor} />
        <CutLine text="主演 特工" layout={lay} x={x0} y={floor} size={size} col={C.ink} seed={3}
          each={(L, i) => ({ dy: (1 - landAt(t, TM.B(1, 2 + i * 0.5))) * -900 * u })} />
        <Agent x={ax} y={floor} s={0.8 * u} pose={runPose(cyclePhase(t, TM.beat, 1.5))} />
      </Camera>
      <SpyCaptions captions={captionsOf("01")} />   {/* 字幕永远最上层，在 Camera 外面 */}
    </SpyShot>
  );
};
export default Shot;
```

**图层顺序**：`SpyShot`（底色）→ 远景（`Hills`、`Poles`、`Skyline`、`Moon`）→ 地面和布景字 → 人物 → 挡在人物前面的字（`only`）→ 转场层（`DiagonalSplit`、`Shatter`、`Blinds` 包住上一场景）→ `SpyCaptions`。换场景（硬切）= 按时间返回不同的 `SpyShot ground` 和内容。

## 2. 舞台和纸片（Stage）

| 组件 / 函数 | 参数（类型） | 说明 |
|---|---|---|
| `SpyShot` | `ground?: string`（底色，默认 inks.paper）、`inks?: InkSet`、`texture?: number`（0～1，默认 1）、`grain?: number`（0～1，默认 0.5）、`children` | 镜头外壳：底色 + 全屏 SVG + 纸纹 / 漏印点 / 颗粒。共用滤镜 `spy-shadow`（纸影）、`spy-cut-0…3`（字母剪边）在这里定义 |
| `useStage()` | → `{ W, H, u, portrait, cx, cy }` | 画面尺寸；`u` = 短边/1080 |
| `useSpy()` | → `{ inks, ground, inLayer }` | 当前墨和底色 |
| `Piece` | `poly?: Poly \| Poly[]`、`d?: string`、`fill: string`、`gap?: number`（切缝像素，默认 2.4，0 = 无）、`gapColor?: string`、`shadow?: boolean`（默认 true）、`transform?: string`、`opacity?: number` | **一块纸片**。poly 先用 `rough`/`roughC` 剪好边。多个轮廓 evenodd 镂空 |
| `Silhouette` | `outline?: number`（默认 2.4）、`outlineColor?`、`shadow?`、`opacity?`、`children` | 剪影图层：里面的纸片融成一个外轮廓，外圈底色缝 + 纸影。自己拼人物、道具组合时用 |
| `Slit` | `x, y, ang, len: number`、`w?: number`（默认 1.7） | 剪影里的关节细缝（底色） |
| `Ground` | `color: string`、`children` | 子元素的切缝改用这个颜色（比如红底场景里一块黑地面上的纸片） |
| `Camera` | `cx, cy: number`（世界点放到画面中心）、`s?: number`、`children` | 摄像机。**每帧连续**，不要一拍二 |
| `At` | `x?, y?, rot?, s?, sx?: number`、`children` | 平移 / 旋转 / 缩放一组 |
| `useUid(prefix)` | → `string` | 安全的 SVG id（自己写 clipPath 时用） |

## 3. 剪边和形状（rough）

`type Pt = [number, number]; type Poly = Pt[];`

| 函数 | 说明 |
|---|---|
| `rough(pts, seed=1, amp=1.3, step=10, closed=true): Poly` | 剪刀毛边：每 step 像素重采样、法线方向低频摆动 amp 像素、偶尔一个小豁口。大纸片 amp 1.8～2.2，小纸片 0.6～1.3 |
| `roughC(key, fn, seed, amp, step): Poly` | 缓存版（形状不变的纸片；key 要唯一）。移动纸片时用 `shift`/`transform` 移动，不要每帧换形状 |
| `rectP(x,y,w,h)`、`circP(cx,cy,r,n?,a0?)`、`ellP(cx,cy,rx,ry,n?,rot?)`、`arcP(cx,cy,r,a0,a1,n?)` | 基本形状（未剪边） |
| `smooth(pts, it=2, closed=true)` | Chaikin 平滑 |
| `xf(pts, x, y, s, r)`、`shift(pts, dx, dy)` | 变换点 |
| `toD(polys)` | 多边形 → SVG path |
| `hash(x)`、`vnoise(x)` | 确定性随机数 [0,1) |

## 4. 时间（motion）

| 函数 | 说明 |
|---|---|
| `useShotTime()` → `{ f, fps, t, t2, dur, s(sec) }` | 镜头内时间 |
| `tempo(bpm=132, off=0, beatsPerBar=4)` → `{ bpm, beat, bar, B(bar, beat=1) }` | 节拍网格。`B(2,3)` = 第 2 小节第 3 拍（秒） |
| `twos(t)` | 一拍二（取整到 1/12 秒） |
| `cyclePhase(t, beat, speed=1)` | 跑 / 走循环相位 0～1（一个循环 2 拍，已经一拍二） |
| `stopTime(t, [[开始, 时长], …])` | 定格后的剧情时间（定格段内不变） |
| `landAt(t, tLand, dur=0.22)` → 0～1 | 字幕滑入、在 tLand 硬停 |
| `seg(t, a, b)`、`clamp`、`mix(a, b, u)` | 进度、插值 |
| `EASE.linear / out / in / inOut / smooth / back(u, k=1.3)` | 缓动 |

## 5. 字（Type）

| 组件 / 函数 | 参数 | 说明 |
|---|---|---|
| `layoutLine(text, size, { track?=0.04, weight?=500, condense?=0.86 })` → `LineLayout` | `{ letters: {ch, i, x, w, cx}[], width, size, weight, cap }` | 排一行（中文、英文都行）。`cap` = 字面高（拉丁约 0.73×size，中文约 0.88×size）。空格不出现在 letters 里，但 i 保留原序号 |
| `CutLine` | `text, x, y（行首基线）, size, col`；`seed?`、`jit?`（1 = ±0.8°/±1.5px）、`track?`、`weight?`、`anchor?: "start"\|"middle"\|"end"`、`each?: (L, i) => { dx, dy, rot, s, hide, col, opacity }`、`only?: (i) => boolean`、`gap?`、`shadow?`、`layout?` | 剪纸字一行。每个字单独剪边、微旋转、基线错位，带切缝和纸影 |
| `titleRow(text, x0, y0, h, seed=500, widths={})` → `TitleGlyph[]` | h = 字高；`widths = {序号: 宽（h 的百分比）}` | 片名一行（基线错落、微旋转）。多行就把几次结果拼起来 |
| `CutTitle` | `glyphs: TitleGlyph[]`、`col`、`each?: (g, i) => { dx, dy, rot, hide, col }`、`lock?: number`、`lockHole?: string` | 片名：几何字形（没有字形的字用压窄 900 粗体）。`lock` 这个序号的字换成黑锁板 + 钥匙孔 |
| `GLYPH` | `Record<string, { w, p() }>` | 现有几何字形：T H E V L C P R I A O N D K Y U M |

## 6. 人物（Figures）

| 组件 / 函数 | 参数 | 说明 |
|---|---|---|
| `Agent` | `x, y`（脚底中点）、`s?`（1 ≈ 540px 高）、`pose?: Partial<Pose>`、`flip?`（面朝左）、`col?`、`accent?`（领带色）、`opacity?` | 特工：窄檐帽、宽肩外套、尖鞋、热色领带 |
| `Courier` | 同上 + `noKey?`、`keyCol?` | 信使：高 1.2 倍、宽平檐帽、A 字风衣（跑时翻出热色内衬）、手腕拴着钥匙 |
| `Glove` | `x, y, s?, rot?, fist?` | 黑手套 + 袖子（从画外伸进来抓东西；fist = 攥着钥匙） |
| `Key` | `x, y`（圆头中心）、`s?`、`rot?`、`col?`、`backing?`（黑衬底宽，默认 3.2） | 被追的东西，杆沿 +y，长约 145×s |
| `Keyhole` | `x, y`（圆心）、`h`（总高）、`col?`、`grow?`（横向长开 0～1） | 钥匙孔图形 |
| `POSE` | `stand / flatten（贴墙藏）/ skid（急停）/ overShoulder（回头）/ leap（跨越）/ reach（向上抓）/ lookBack（信使回头）` | 固定姿势 |
| `runPose(p, {lean?, tie?})`、`walkPose(p, {lean?, flare?})`、`sneakPose(p)`、`blendPose(a, b, u)` | p = 循环相位 0～1 | 跑、走、偷偷走、插值 |

## 7. 布景（Sets）

| 组件 | 参数 | 说明 |
|---|---|---|
| `DiagonalGrid` | `cx, cy`（中心切线经过的点）、`prog?`（0～1 长出）、`col?`、`dA?=170`、`dB?=150`、`nA?`、`nB?`、`reach?` | 斜线网格（A 族 30°、B 族 -20°）。尺寸记得乘 u |
| `gridBY(j, x, cx, cy, dB?)` | → y | B 族第 j 条线在 x 处的 y（把字排在网格线上） |
| `Slash` | `x`（cy 处带子中心）、`cy`、`w`（带宽）、`col?`、`len?`、`seed?` | 一条 30° 大斜带 |
| `Floor` | `y`、`col?`、`x0?`、`x1?`、`h?` | 地面（y 以下整块） |
| `TrainSet` | `words: string[]`、`size`、`base`（字基线）、`scroll`（像素）、`t`、`x0?`、`x1?`、`gapW?` | 整套列车场景（远山 + 电线杆 + 铁轨 + 单词车厢），车厢从世界 x=0 开始 |
| `trainLayout(words, size, gapW?)` → `{ cars: {w, L, x, x1}[], len, top(base) }` | | 车厢位置（人物在车顶跑：y = top(base)） |
| `Train`、`Rails`、`Poles`、`Hills` | 见源码注释 | 列车场景的单件 |
| `Wheel` | `x, y, r, spin?` | 车轮大特写（图形匹配） |
| `Roulette` | `x, y, r, spin?, ball?, ballR?` | 轮盘（字母 O 的位置 / 图形匹配） |
| `Eye` | `x, y`（虹膜圆心）、`r`、`pupil?`、`iris?`、`lid?`、`W?` | 眼睛特写（图形匹配：瞳孔） |
| `Moon` | `x, y, r, col?` | 巨大的圆（英雄时刻） |
| `Skyline` | `base, h0?, hv?, col?, x0?, x1?, seed?, offset?` | 远处楼群（暗墨纸） |
| `Building` | `x, top, w, h?, col?, win?, seed?` | 楼房 + 窗 |
| `Plane` | `x, y, s?, rot?, col?, win?` | 剪纸客机 |
| `Beam` | `x, y, len, spread, rot?, col?, opacity?` | 半透明平涂光束 |

## 8. 转场（Transitions）

| 组件 | 参数 | 说明 |
|---|---|---|
| `DiagonalSplit` | `p`（0～1，内部 ease-in）、`cx, cy`（切线经过的点）、`dist?=1300`、`children`（被劈开的那层） | 沿 30° 切线劈成两半飞走；p≥1 不画 |
| `Shatter` | `p`、`n?=9`、`stagger?=0.05`、`dist?`、`children` | 切条碎裂；下面先画下一场景 |
| `Blinds` | `t, t0`、`n?=12`、`each?=0.22`、`stagger?=0.025`、`children` | 百叶翻走 |

转场层的 children 里通常要先铺一块上一场景的底色（`<rect … fill={C.ink} />`），因为 `SpyShot` 的底色已经换成下一场景的了。

## 9. 字幕（Captions）

`SpyCaptions`：`captions: { text, from, to }[]`（秒，直接用 `captionsOf("NN")`）、`dark?: boolean`（默认按底色亮度自动）。放在 `SpyShot` 里最后、`Camera` 外面。

## 10. 墨和常量（theme）

`INKS.classic / teal / cobalt`（`InkSet`：`ink, paper, hot, warm, hotD, warmD, inkL, paperD`）、`C`（= classic）、`FONT`、`CONDENSE`（0.86）、`CUT_ANG`（30°）、`DIR`（切线方向，右上）、`NRM`（法线，右下）、`PAPER`（切缝和纸影的数字）。
