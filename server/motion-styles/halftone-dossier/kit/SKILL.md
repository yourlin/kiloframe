---
name: halftone-dossier-kit
description: 「复古半调案卷」Remotion 组件库的接口清单：纸页根和相机、半调网点、逐字弹入标题、印章、字幕条、HUD、网点擦除、道具和粗描边角色。
---

# 复古半调案卷组件库（halftone-dossier）

做片时在 `src/kit/halftone-dossier/`，镜头里 `import { … } from "../../kit/halftone-dossier";`。素材在 `public/halftone-dossier/`（组件自己引用，不用管）。

**单位**：位置 x、y 都是画面像素；`useBox()` 给出 `W、H、u`（u = 短边 / 1080，1080p 横屏和 1080×1920 竖屏都是 1）。下文写的"px"都按 1080p 写，自己算坐标时乘 `u`。`At` 和道具组件内部已经乘了 u；`Txt`、`PopText` 的 `size` 是实际像素，要自己乘 u。
**时间**：所有 `at`、`start`、`from` 都是秒，相对所在的 `<Sequence>`（`useT()` = 当前秒）。

## 1. 镜头骨架

```tsx
import React from "react";
import { Sequence, useVideoConfig } from "remotion";
import { C, DossierShot, Page, Layer, CaseHud, DotWipe, Halftone, radial, PopText, CaptionBar, Stamp, useBox } from "../../kit/halftone-dossier";

const Card1: React.FC = () => {
  const B = useBox();
  return (
    <>
      <Page bg={C.paper} shakes={[[2.0, 16, 0.3]]} pulse={0.5}>          {/* 画面 + 二维相机：children 是 SVG 元素 */}
        <Halftone color={C.yellow} f={radial(1500 * B.u, 520 * B.u, 700 * B.u, 1.0)} angle={15} maxK={0.68} />
        <PopText text="标题四字" x={B.left} y={B.headY} size={150 * B.u} at={0.05} shadow={{ fill: C.pink, dx: 8, dy: 8 }} />
        <Stamp text="属实" x={1450 * B.u} y={640 * B.u} at={2.0} rot={-8} />
        <CaptionBar text="一句话，【关键词】高亮。" at={1.0} />
      </Page>
      <Layer><CaseHud caseNo="案卷 No.2026-X-001" section="第 1 条" title="标题四字" date="2026.09" /></Layer>
    </>
  );
};

export default function Shot() {
  const { fps } = useVideoConfig();
  return (
    <DossierShot>                                   {/* 根：滤镜 + 最上层的纸张和灰尘 */}
      <Sequence durationInFrames={3 * fps}><Card1 /></Sequence>
      <Sequence from={3 * fps}>{/* 下一张卡 */}</Sequence>
      <Layer><DotWipe at={3} color={C.yellow} /></Layer>   {/* 转场放最上层，at = 切点 */}
    </DossierShot>
  );
}
```

图层顺序固定：`DossierShot` › 若干 `Sequence`（每个里面 `Page` + 不跟相机动的 `Layer`：HUD、闪光、字幕）› 最上层 `Layer`（DotWipe、FadeTo）。纸张和灰尘由 `DossierShot` 自动盖在最上面。

## 2. 根、画面、相机（Page.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `DossierShot` | `bg?: string`、`grain?: number`（灰尘倍数，默认 1，0 关掉） | 一镜的根。放滤镜 `hd-boil`（角色线条抖动）、`hd-stamp`（印章墨色）、`hd-ink`（涂黑条），最上面盖 `Paper`（斑驳+暗角+折痕+细噪点，正片叠底）和 `Grain`（每 2 帧换一次的斑点） |
| `Page` | `bg?`、`shakes?: [秒, 振幅px, 时长][]`、`pulse?: number`（每拍秒数）、`zoom?: {from?, to, start, end, ease?: "io"\|"in"\|"out", cx?, cy?}`、`pan?: [秒, x偏移px][]` | 一个画面：全屏 SVG + 底色 + 相机组。震屏二次衰减；脉冲 0.6%；慢推 1→1.05～1.08 |
| `Layer` | `blend?: "multiply"\|"normal"` | 不跟相机动的全屏 SVG 层 |

## 3. 半调网点（Halftone.tsx）

| 组件 / 函数 | 参数 | 说明 |
|---|---|---|
| `Halftone` | `color`、`f: Density`、`step?`（默认 22u）、`angle?`（度）、`maxK?`（0.6～0.72）、`multiply?`、`x0? y0? w? h?`（默认全屏）、`clip?`（裁进这个矩形）、`opacity?` | 一层网点（一条 path）。第二层起 `multiply` |
| `radial(cx, cy, R, pw=1.2)` | | 径向：中心最大，R 处消失 |
| `edge(cx, cy, R, pw=1.6)` | | 边缘：中间空、四周挤（cx, cy 用画面中心，R ≈ 700～900u） |
| `rampY(y0, y1, lo=0.25, hi=1)` / `rampX` | | 线性："上方打光" |
| `flat(v)`、`scaleD(f, k)`、`maxD(...fs)` | | 均匀；整体乘系数（随时间膨胀＝情绪）；取最大 |
| `HalftoneNumeral` | `text, x, y(基线), size, fill, dotColor, anchor?="end", f?, step?, angle?=25, opacity?` | 网点填充的巨型编号：平涂底 + 裁进字形的深色网点，可出血 |
| `halftonePath(...)` | | 底层函数，返回 path 的 d |

## 4. 文字（Type.tsx、fonts.ts）

文字角色 `role`：`headline`（大标题，Black 900）、`display`（胖圆数字/名字：Black + 同色圆角描边）、`cute`（拟声）、`mono`（案卷号、日期、刻度：等宽数字）、`sans`（字幕、印章、正文，Black）。只有一种字体 Noto Sans CJK SC。

| 组件 | 参数 | 说明 |
|---|---|---|
| `PopText` | `text, x, y(基线), size, at?, stagger?=0.06, d?=0.38, from?=60, role?, fill?, anchor?, ls?, shadow?: {fill, dx, dy}, stroke?, sw?, idle?: {from, amp?, spd?}, tremble?: [始, 终], tilt?` | 逐字弹入：每字下落 from px 并挤压回弹。`shadow` 是错版阴影（叠底）；`idle` 出齐后上下弹跳；`tremble` 一起抖；`tilt` 每字轻微歪斜 |
| `FallText` | `text, x, y, size, at?, gap?=0.25, fall?=700, role?="display", fill?, anchor?="middle", shadow?` | 标题字母一拍一个从上方砸下、挤压回弹（片头大字） |
| `Txt` | `x, y, size, role?="sans", fill?, anchor?, opacity?, children 或 parts: [文字, 颜色?][]` | 静态文字，可分段上色 |
| `TypeOn` | `text, x, y, size, at?, rate?=42, perLine?=22, lineH?, fill?, cursor?` | 打字机（等宽），带闪烁光标 |
| `countUp(t, a, b, start, end)` | | 计数数字 |
| `textWidth(s, size, weight)` / `roleWidth(s, size, role)` / `roleAttrs(role, size, fill)` | | 测宽度；SVG 文字属性 |

## 5. 印章（Stamp.tsx）

`Stamp`：`text, x, y, at(落定的秒), rot?=-8, size?=180u, color?=C.red, border?, padX?, padY?`。0.09 秒从 2.6× 砸到 1×，5% 衰减回弹，不透明 0.93。**同一秒**给 `Page.shakes` 加 `[at, 14～26, 0.3～0.45]`，大结论再在 Layer 里放 `<Flash hits={[[at, 0.5, 0.12]]} />`。

## 6. 字幕（Captions.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `CaptionBar` | `text`（关键词用【】）、`at`、`x?`、`y?`（默认 `captionY`）、`size?=46u`、`hi?=C.yellow`、`shadow?=C.pink`、`ink?`、`textColor?` | 一张卡一条：0.4 秒弹入后停到本镜结束。夜景反色：`ink={C.cream} textColor={C.navy}` |
| `DossierCaptions` | `captions: {text, from, to}[]`（秒）、`size?`、`hi?`、`y?`、`dark?` | **有旁白时用它**：第一句弹入一次，之后框常驻只换字，框宽取最长一句；最后一句停 ≥ max(1.8 s, 说话 + 0.6 s) |
| `markParts(s, hi)` | | 【】→ 分段 |

## 7. HUD、转场、闪光（Hud.tsx、Wipe.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `CaseHud` | `caseNo, section?, title?, date?, dark?` | 左上案卷号 + 章节签（左半明黄、右半奶油）；右上 REC 点（1 Hz 闪）+ 日期框。深底 `dark` 反色。标题卡上不放 |
| `DotWipe` | `at, color?=C.yellow, grid?=80u, win?=0.44` | 网点擦除，在 at 时刻全盖住，切场景就切在 at |
| `Flash` | `hits: [秒, 峰值, 时长][]` | 拍照 `[t, 0.95, 0.3]`；结论 `[t, 0.5, 0.12]` |
| `FadeTo` | `start, end, color?=C.navy` | 片尾淡出到深墨 |

## 8. 道具（Props.tsx）

都用 1080p 局部坐标画，`x, y, s?, rot?, opacity?` 放到画面上（内部乘 u）。

| 组件 | 额外参数 | 说明 |
|---|---|---|
| `At` | `boil?`（线条抖动）、`sx?`、`sy?`（挤压、翻面） | 位置包装：自己画的道具放进去 |
| `Heart` / `heartPath(s)` | `fill?` | 爱心 |
| `Starburst` | `text?="啪！"`、`fill?`、`textColor?`、`points?` | 24 角爆炸星 |
| `Bubble` | `w?, h?, text?, size?, role?, tail?: "left"\|"right", shadow?, children?` | 对话气泡 |
| `Confetti` | `x, y, at, n?=70, seed?, colors?` | 彩纸炸开 |
| `Rays` | `x, y, a?, b?, n?=28, spin?=12, opacity?` | 放射光（像素坐标，不乘 u） |
| `Stars` | `n?, frac?, seed?, color?` | 夜空星点闪烁 |
| `Moon` | | 黄月亮 + 橙色网点阴影 |
| `PawPrint` | `fill?` | 脚印 |
| `StickyNote` | `big, small?` | 便利贴 |
| `Folder` | `label?, sub?` | 案卷文件夹（940×470） |
| `EvidenceCard` | `label, tint?, children`（图标，原点在图区中心，约 200×160） | 钉着红图钉的证据卡 |
| `HeightChart` | `x0, x1, y0, rows?=9, top?=80, color?`（像素坐标） | 身高尺 |
| `NamePlate` | `name, no?, line3?: [文字, 颜色?][]` | 号牌 |
| `Redaction` | `x, y, w, h, printAt?, lift?, color?`（像素坐标） | 涂黑条：印上、到 lift 秒揭开 |
| `SpeedLines` | `x, y, dir?, opacity?, color?` | 速度线 |
| `DigitalClock` | `time` | 电子钟，冒号闪 |
| `DocWindow` | `w?, h?, title?, lines?, children`（内容区左上为原点） | 文档/网页窗口 |
| `burstAt(t, at, i, seed, cx, cy, u)` | | 第 i 个迸发物的 `{show, x, y, s, rot, o, pick}` |

## 9. 角色（Critter.tsx）

粗描边卡通角色（局部坐标，用 `At` 放）。配色 `colors?: CritterColors`（`fur, stripe, belly, inner, ink, eyeHi`），默认 `CAT`（橘猫）。表情 `face?: Face`：`open`（0..1，<0.18 闭眼）、`lookX/lookY`、`mouthOpen`、`earL/earR`（度）、`happy`（笑眼弧）、`stripes`、`whiskers`。

| 组件 | 额外参数 | 说明 |
|---|---|---|
| `CritterHead` | | 头，原点在脸中心，约 260×270 |
| `CritterSit` | `tail?`（摆角）、`headTilt?`、`headBob?`、`boil?=true` | 正面坐，向下到 y≈304 |
| `CritterRun` | `t`（秒，必填）、`speed?=30`、`amp?=50` | 侧面跑（朝右；`At sx={-1}` 朝左） |
| `CritterLoaf` | `tail?` | 趴（原点在身体底部中心） |
| `CritterCurl` | | 蜷睡（默认笑眼） |
| `Tail`、`Paw` | | 尾巴、爪子 |

## 10. 时间和缓动（motion.ts）

`useT()` 当前秒；`useBox()` → `{W, H, u, portrait, left, headY, subject:{x,y}, captionY}`；`seg(t,a,b)` 进度；`lerp`；`clamp`；`E.out/in/io/back`（back 过冲 1.9）；`pop(t, t0, d=0.35)` 从 0 弹到 1；`rise(t, t0, y, from, d=0.4)` 从下方升起到 y；`blinkAt(t, times)` 眨眼；`squash(a, k=0.3)` 落地挤压（`At sx={1/sq} sy={sq}`）；`shakeAt`、`beatPulse`。

颜色 `C`：paper、navy、blue、pink、yellow、red、cream、night、night2、orange、ored、pinkPale、folder、mint、skin、white。
