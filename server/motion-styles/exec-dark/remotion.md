# 深色管理简报 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。这里只讲：用组件库里的哪个组件实现哪条规则、每镜怎么拼、import 路径、哪些不要用、示范镜头在哪。

## 0. 动手前

- 先读做片手册 `core-director/SKILL.md`（手册上一级目录）的**第 4 节**（画面写法）。
- 组件库源码在 `kit/`，做片时在 `src/kit/exec-dark/`。镜头里：`import { … } from "../../kit/exec-dark";`
- **组件清单、参数和标准写法在 `kit/SKILL.md`，写镜头前读完。**
- 示范镜头 `demo/D1~D3/index.tsx` 只用来学写法，不要照搬它们的文案。D1 群聊开场；D2 章节卡 + 大数字 + 点阵；D3 圆环 + 三栏卡 + 结尾圆环。
- 所有组件按 `useCurrentFrame()` 计算，可任意跳帧；时间参数是**秒**（镜头内 `T.t`），尺寸是**像素**，一律乘 `useStage().u`（短边 / 1080）；位置用 `useStage()` 的 `m`（页边距）、`top` / `bottom`（内容区）、`cx`、`col(c)`、`span(n)`。确定性随机用 `hash` / `rnd`。
- 本画风没有自带图片素材，`kit-public/` 为空；照片底板来自 `slate-gen image`（见 gen.md），放在 `public/gen/`，`Plate` 的 `src` 用 `staticFile("gen/<名字>.png")`。字体用系统里的 Noto Serif CJK SC / Noto Sans CJK SC（`FONT.serif` / `FONT.sans`），渲染端都有。

## 1. 每镜怎么拼

图层顺序：`DarkShot` → `Stage` → `Plate` → `CamLayer`（内容）→ `Kicker` →（章节第一镜）`ChapterCard` → `Progress` → `DarkCaptions`（永远最上层）。

```tsx
import React from "react";
import { staticFile } from "remotion";
import { DarkShot, Stage, Plate, Progress, Kicker, ChapterCard, Handoff, Body, CamLayer, useSlowPush, useShotTime, useStage, DarkCaptions } from "../../kit/exec-dark";
import { captionsOf } from "../../slate/captions";

export default function Shot() {
  const T = useShotTime();
  const { W, H, u, m, cx, top } = useStage();
  const cam = useSlowPush(1, 1.02, { x: cx, y: H * 0.5 });
  return (
    <DarkShot accent="#F5A524">
      <Stage>
        <Plate src={staticFile("gen/p_handoff.jpg")} shade="right" brightness={0.58} intro />
        <CamLayer cam={cam}>
          <Handoff x={m + 60 * u} y={top + 120 * u} w={W - 2 * m - 120 * u} from="Leader" to="对口的人" label="授权" strike="甩出去"
            fromSub={<span style={{ color: "#E5484D" }}>进展 ？　风险 ？</span>} toSub="任务交出" t={T.t} t0={1.4} slideAt={2.0} strikeAt={5.2} />
          <Body text="授权没错，错在转交之后，**leader 心里没底**" x={0} y={H * 0.72} w={W} align="center" t={T.t} t0={4.0} />
        </CamLayer>
        <Kicker no="01" chapter="原因分析" section="问题与影响" t={T.t} t0={1.3} />
        <ChapterCard no="01" title="原因分析" t={T.t} t0={0} />
      </Stage>
      <Progress at={21.3} total={119.8} t={T.t} marks={[21.3, 65.1]} />
      <DarkCaptions captions={captionsOf("04")} />
    </DarkShot>
  );
}
```

- 出场时刻 `t0` 对着这一镜的字幕时间（`captionsOf("NN")` 的 `from`，或 `voice/NN.json` 的 `words`）：说到哪一句，哪一行升起；数字在念到数字时开始计数。
- 章节第一镜：内容的 `t0` 从 1.3 秒起（`ChapterCard` 占前 1.6 秒），`Kicker` 的 `t0` 1.3。其余镜头 `Kicker` 的 `t0` 0.1，内容 0.3～0.8 秒内上画。
- `Progress` 的 `at` 是本镜在整片里的起点秒：按分镜各镜 `duration` 累加（配音后重算），`total` 是全片秒数，`marks` 是两个章节第一镜的起点。片头、片名、片尾卡不放 `Progress`。
- 每个正片镜头一张 `Plate`；片头片尾卡也可以放一张（`brightness` 0.4、`shade="center"`）。蒙版是**方向性的渐变**：`shade="left"` 左暗右亮——内容放左边（`x` 在 `m`～`W*0.5`），照片主体露在右边；`shade="right"` 右暗左亮——内容放右边（`x={W * 0.42}` 起），主体在左。按生成图里主体在哪一侧选。不要再在 `Plate` 之上自己加整屏的半透明黑层；文字要更清楚就把它放进玻璃卡，不要压照片。`t`、`dur` 可以不传，照片按当前帧自己慢推 + 微漂移。
- 跨镜转场由平台插入（见「跨镜转场」）；镜头开头不淡入、结尾不淡出。

## 2. 风格规则 → 组件

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 唯一强调色 | `<DarkShot accent>`，取 `ACCENTS.amber / gold / coral / cyan` 或品牌色；组件里 `useAccent()` |
| 色板 | `PAL`（`bg bg2 bg3 text text2 mute card cardBorder rule rule2 shadow red green white`）；`rgba` / `mix` |
| 近黑渐变底 | `Stage` |
| 照片底板：压暗、降饱和、冷暖调、暗角、慢推 | `Plate`（`brightness` `shade` `kx` `intro`） |
| Kicker | `Kicker`（`no` `chapter` `section`） |
| 整片进度条 | `Progress`（`at` `total` `marks`） |
| 章节卡 | `ChapterCard`（镜内，`no` `title`） |
| 片名卡 / 片头片尾卡 | `TitleCard` / `BrandCard` |
| 大字陈述 + 强调短语 + 下划线 | `Statement`（`**短语**`，`underlineAt`，`gap`） |
| 玻璃卡、卡片标题 | `Card`（`accentEdge` `glow`）、`CardTitle` |
| 大数字、点阵、圆点 | `Stat`（`suffix="+"`）、`DotMatrix`、`DotRow` |
| 清单 + 批注点 | `List`（`marks: ["red","amber","red","green"]`，`accent`） |
| 两行职责 | `RoleRows` |
| 四周时间轴 | `WeekCards`（`steps: [{label, lines, hi}]`） |
| 圆环 | `Ring`（`dashed` / `snap`）、`Rings` |
| 交接箭头 | `Handoff` |
| 两扇门、带刻度的槽、引语 | `Doors`、`Meter`、`Quote` |
| 漏斗 | `Funnel` |
| 群聊 | `ChatCard`、`GreenPill`、`BigQuestion` |
| 细线、下划线、圆点 | `Rule`（`glow`）、`Marker`、`Dot` |
| 缓动与节奏 | `riseBlurStyle`（标准进场）、`slideInStyle`、`popStyle`、`eo` `eio` `seg` `keys`、`TIMING`（`reveal .85` `stagger .3` `rule .9` `marker .6` `count 1.6`） |
| 摄影机 | `useSlowPush(1, 1.02, focus)`、`<CamLayer cam>` |
| 字幕 | `DarkCaptions`（放 `Stage` 外面、最上层） |

## 3. 字幕

- 每镜都放 `<DarkCaptions captions={captionsOf("镜号")} />`（示范镜头里没放，做片时必须放）。
- 字幕区底部 190u 不放别的文字；大数字、金句的底边离画面底部 ≥ 200u。

## 4. 性能和坑

- `DotMatrix` 用 CSS 渐变按行画点，一万个点也只有几十个 DOM；不要自己用一万个 `div`。
- `Funnel` 每帧最多 80 个粒子 `div`，够用；不要再加。
- `Plate` 的 `backdrop-filter` 玻璃卡在它之上才有模糊效果；玻璃卡不要嵌套玻璃卡。
- `Statement` 一行别超过 14 个汉字（会换行，节奏就乱了）；要换行就多写一行。`Quote` 是 `nowrap`，超过 18 个字就缩 `px`。
- `ChapterCard` 和 `Kicker` 同时在章节第一镜里：`Kicker t0={1.3}`，接缝处 0.2 秒有重叠，可以接受；不要把 `ChapterCard` 做成独立一镜。
- `Stat` 一屏只放一个；`group` 默认开千分位，年份传 `group={false}`；"20+" 用 `suffix="+"`。
- 任何动作不短于 `TIMING.min`（0.25 秒）；整镜靠 `Plate` 慢推 + `useSlowPush` 保持在动，不要另加漂移。
- 文字直接压在照片上时开 `Statement` 的 `shadow`（默认开）；小字一律放进 `Card`。

## 跨镜转场

- 镜头之间的转场由平台插入：Root 的 `TransitionSeries` 按分镜 `storyboard.scenes[].transition`（不写则用 kit.json `transitions.default` = `softFade`）从 kit 的 `PRESENTATIONS` 取演示组件，长度 `TRANSITION_FRAMES`（9 帧 = 0.3 s @30fps）。
- `softFade` 一般换镜；`chapterDip` 章节第一镜（接 `ChapterCard`）；`cut` 情境镜之间（s01 → s02 同一个聊天窗）。**不要用** `dipWhite`、`slide`、`wipe`、`zoomIn`（本画风 `generic: false`，写了按硬切处理）。
- 转场期间上一镜**停在最后一帧**、下一镜从第 0 帧开始播：镜头组件**不要**自己在结尾淡出、开头淡入；最后一帧要是完整画面。
- `DarkCaptions` 在最后一句说完 0.6 秒后自己消失。

## 5. 不要用

- 不要自己写 `TransitionSeries`、淡入淡出或黑帧。
- 不要画图表（柱状、折线、饼图），数据只用 `Stat` / `DotMatrix` / `DotRow` / `Meter` / `WeekCards`。
- 不要白底、第二种彩色、发光网格、扫描线、颗粒滤镜。
- 不要用 `spring`、`back` 这类弹跳缓动（`popStyle` 已经是上限）。
- 不要外部图片；照片只走 `slate-gen image` → `public/gen/` → `Plate`。

## 6. 竖屏【推】

- 尺寸全部乘 `u`（竖屏 u = 宽 / 1080），位置用 `W`、`H` 比例写；`useStage().portrait` 判断。
- 并排的两张 `Card` 改成上下；三栏改成竖排三段；`WeekCards` 改成 2×2 或竖排四张（自己用 `Card` 拼）；`Funnel` 缩到 0.8 倍宽。
- `DarkCaptions` 竖屏自动离底 220u、最宽 90% W。
