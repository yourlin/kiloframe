# 商务简报 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。这里只讲：用组件库里的哪个组件实现哪条规则、每镜怎么拼、import 路径、哪些不要用、示范镜头在哪。

## 0. 动手前

- 先读做片手册 `core-director/SKILL.md`（手册上一级目录）的**第 4 节**（画面写法）。
- 组件库源码在 `kit/`，做片时在 `src/kit/exec-brief/`。镜头里：`import { … } from "../../kit/exec-brief";`
- **组件清单、参数和标准写法在 `kit/SKILL.md`，写镜头前读完。**
- 示范镜头 `demo/D1~D3/index.tsx` 只用来学写法，不要照搬它们的文案。D1 大字陈述 + 下划线；D2 大数字 + 流程图；D3 章节卡 + 时间轴。
- 所有组件按 `useCurrentFrame()` 计算，可任意跳帧；时间参数是**秒**（镜头内 `T.t`），尺寸是**像素**，一律乘 `useStage().u`（短边 / 1080）；位置用 `useStage()` 的 `m`（页边距）、`col(c)`（第 c 栏左边缘）、`span(n)`（跨 n 栏的宽）。确定性随机用 `hash` / `rnd`。
- 本画风没有图片素材，`kit-public/` 为空。字体用系统里的 Noto Serif CJK SC / Noto Sans CJK SC（`FONT.serif` / `FONT.sans`），渲染端都有。

## 1. 每镜怎么拼

图层顺序：`BriefShot` → `Paper` → `CamLayer`（内容）→ `BriefCaptions`（永远最上层，放在 `Paper` 外面）。

```tsx
import React from "react";
import { BriefShot, Paper, Folio, Kicker, Statement, Stat, CamLayer, useSlowPush, useShotTime, useStage, BriefCaptions } from "../../kit/exec-brief";
import { captionsOf } from "../../slate/captions";

export default function Shot() {
  const T = useShotTime();
  const { W, H, u, m, col, span } = useStage();
  const cam = useSlowPush(1, 1.05, { x: W * 0.45, y: H * 0.5 });   // 整镜缓慢推进，看向左侧的内容
  return (
    <BriefShot accent="#C8371E">
      <Paper>
        <CamLayer cam={cam}>
          <Folio text="原因分析 · 02 / 05" t={T.t} t0={0.1} />
          <Kicker text="事实依据" serial="01" x={m} y={H * 0.16} t={T.t} t0={0.2} />
          <Stat value={23} unit="位 SA" label="一位 leader 直接带的人数" x={m} y={H * 0.24} px={200 * u} t={T.t} t0={0.8} />
          <Statement lines={["授权是必然的，", "问题是**转交之后心里没底**。"]} x={col(6)} y={H * 0.28} px={48 * u} t={T.t} t0={2.0} gap={0.3} maxW={span(6)} />
        </CamLayer>
      </Paper>
      <BriefCaptions captions={captionsOf("03")} />
    </BriefShot>
  );
}
```

- 出场时刻 `t0` 对着这一镜的字幕时间（`captionsOf("NN")` 的 `from`）：说到哪一句，哪一行升起。
- 整镜都要有 `useSlowPush`，推进 1.04～1.06；焦点放在内容重心（左侧或中部），组件会保证纸边不出画。
- 跨镜转场由平台插入（见「跨镜转场」）；镜头开头不淡入、结尾不淡出。

## 2. 风格规则 → 组件

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 唯一强调色 | `<BriefShot accent>`，取 `ACCENTS.vermilion / cobalt / forest / gold` 或品牌色；组件里 `useAccent()` |
| 色板 | `PAL`（`paper paper2 card ink ink2 graphite mute rule rule2 shadow white`）；`rgba` / `mix` |
| 纸面、页边线、暗角 | `Paper`（`light` `vignette` `margins`） |
| 12 栏网格 | `useStage()` → `m`、`col(c)`、`span(n)`、`colW`、`W`、`H`、`u` |
| 页眉 / 页码 | `Folio`（右上角小标签） |
| Kicker | `Kicker`（方点 + 编号 + 名称，大写宽字距） |
| 大字陈述 + 强调短语 + 下划线 | `Statement`（`lines` 里 `**短语**`，`underlineAt`，`gap` 逐行错开，`maxW`） |
| 章节卡 | `ChapterCard`（`no` `title` `sub`） |
| 大数字 | `Stat`（`value` `from` `decimals` `unit` `prefix` `label` `px` `d` `color` `align`） |
| 左右对比 | `Compare`（`left` / `right`：`{title, items, tone}`） |
| 流程图 | `Flow`（`nodes: [{title, sub, accent}]`，3～5 个，`w={span(12)}`） |
| 时间轴 | `Timeline`（`steps: [{label, text}]`，`gap`，`upto`） |
| 引语 | `Quote`（`text` `by` `w`） |
| 正文、清单、卡片 | `Body`、`List`（`numbered`）、`Card`（`accentEdge`，里面的子元素用相对坐标） |
| 细线、下划线、方点 | `Rule`（`dir` `p` `color` `w`）、`Marker`、`Dot` |
| 配图 | `Figure`（`src` 用 `staticFile(...)`，`caption`，`push`，`desat`） |
| 缓动与节奏 | `eo`（五次缓出，标准）、`eo3` `ei` `eio` `ss`、`seg`、`keys`、`zoomKeys`、`rise(t, t0, d, dy)`、`riseStyle`、`countTo`、`TIMING`（`reveal .7` `stagger .14` `rule .9` `marker .6` `count 1.4` `settle .5` `min .25`） |
| 摄影机 | `useSlowPush(z0, z1, focus)`、`useCamera({x, y, zoom})`、`cam.proj`、`<CamLayer cam z>` |
| 字幕 | `BriefCaptions`（放 `Paper` 外面、最上层） |

## 3. 字幕

- 每镜都放 `<BriefCaptions captions={captionsOf("镜号")} />`（示范镜头里没放，做片时必须放）。
- 字幕区底部 160u 不放别的文字；大数字、大字陈述的底边离画面底部 ≥ 180u。

## 4. 性能和坑

- `Statement` 的每一行是一个 `div`，强调段是 `span`，别在一行里放超过 14 个汉字（会换行，节奏就乱了）；要换行就多写一行。
- `Flow` 的节点字号跟卡宽自动缩放，但 5 个以上节点就挤了：拆成两屏，或改成 `List`。
- `Timeline` 的首尾标签分别左 / 右对齐，中间居中；标签文字 ≤ 12 个汉字。
- `Stat` 一屏只放一个；`group` 默认开千分位，年份、编号这种传 `group={false}`。
- 纸面是浅色，千万别用白色文字；卡片之外不要给文字加底色。
- 任何动作不短于 `TIMING.min`（0.25 秒）；整镜靠 `useSlowPush` 保持在动，不要另加漂移。
- `useSlowPush` 的 focus 只在放大出来的余量里平移，不会把纸边推出画面；想看向偏右的内容就把 focus.x 设在 W × 0.55～0.6。

## 跨镜转场

- 镜头之间的转场由平台插入：Root 的 `TransitionSeries` 按分镜 `storyboard.scenes[].transition`（不写则用 kit.json `transitions.default` = `paperSlide`）从 kit 的 `PRESENTATIONS` 取演示组件，长度 `TRANSITION_FRAMES`（12 帧 = 0.4 s @30fps）。
- `paperSlide` 一般换镜；`ruleWipe` 换章节、换论点；平台通用的 `fade`、`dipWhite`、`cut` 也可以用（本画风 `generic: true`）。
- 转场期间上一镜**停在最后一帧**、下一镜从第 0 帧开始播：镜头组件**不要**自己在结尾淡出、开头淡入；最后一帧要是完整画面。
- `BriefCaptions` 在最后一句说完 0.6 秒后自己消失。

## 5. 不要用

- 不要自己写 `TransitionSeries`、淡入淡出或黑帧。
- 不要画图表（柱状、折线、饼图），数据只用 `Stat` / `Timeline` / `Compare`。
- 不要引入深色底、发光、网格、颗粒、纸纹滤镜。
- 不要用弹跳 / 过冲缓动（`spring`、`back`），本库也没有提供。
- 不要外部图片；配图只放进 `Figure`。

## 6. 竖屏【推】

- 尺寸全部乘 `u`（竖屏 u = 宽 / 1080），位置用 `W`、`H` 比例写；`useStage().portrait` 判断。
- `Flow` 改成每屏 2～3 个节点或改用 `List`；`Compare` 改成上下两块；`Timeline` 可以竖排（自己用 `Rule dir="v"` + `Dot` 拼）。
- `BriefCaptions` 竖屏自动离底 220u、最宽 90% W。
