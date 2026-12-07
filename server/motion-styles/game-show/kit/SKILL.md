---
name: kit-game-show
description: 「综艺节奏扁平」Remotion 组件库的组件清单和接口。写镜头前读完。
---

# game-show 组件库

做片时在 `src/kit/game-show/`，镜头里 `import { … } from "../../kit/game-show";`。

**全库约定**
- 所有时间参数都是**秒**，从所在镜头（Sequence）开头算；组件内部用 `useT()`（= frame / fps）取当前时间。
- 坐标是**画面像素**（SVG 的 viewBox 就是画面宽高）。位置一律从 `useStage()` 取，不要写死 1920×1080。
- 所有画面元素都是 SVG，必须放在 `<GameStage>` 里面；字幕放在 `GameStage` 的 `overlay`。
- 每个组件在自己的时间窗外返回 `null`（不渲染），不用自己包 `if`。

## 1. 一个镜头的标准写法

```tsx
import React from "react";
import { GameStage, GameSet, Banner, Contestant, Burst, Judge, GameCaptions,
  useStage, useT, grid, beats, type Punch, K } from "../../kit/game-show";
import { captionsOf } from "../../slate/captions";

const G = grid(150);                               // 150 BPM：一拍 0.4 秒，一小节 1.6 秒
export default function Shot() {
  const t = useT();
  const s = useStage();
  const calls = beats(G, 0, 0, 4, 2);              // 第 0 小节起每 2 拍一个：出题
  const hits = beats(G, 0, 1, 4, 2);               // 反拍：作答
  const slam = G.at(3, 3);                          // 最后一拍重击
  const punches: Punch[] = [...hits.map((h) => [h, 0.02] as Punch), [slam, 0.05]];
  return (
    <GameStage punches={punches} cuts={[0]} overlay={<GameCaptions lines={captionsOf("03")} />}>
      <GameSet set="mint" />
      <Banner year="2024" name="第一关" sub="一句话说明这一轮" color={K.purple} t0={G.at(0)} t1={G.at(4)} />
      <Contestant body="coral" head="heart" name="小红" x={s.W * 0.35} y={s.floorY + 20} scale={0.9} shouts={calls} />
      <Contestant body="sea" head="q" name="小蓝" x={s.W * 0.65} y={s.floorY + 20} scale={0.9} phase={0.5} hits={hits} />
      {hits.map((h, i) => <Burst key={i} x={s.W * 0.65} y={s.floorY - 200} t0={h} />)}
      <Judge word="Perfect!" t0={slam} />
    </GameStage>
  );
}
```

**图层顺序**：`GameSet`（布景）→ 远处道具（桌子、棋盘）→ 角色 → 近处道具 → 特效（`Burst`）→ 横幅、计数器 → 判定字 → `overlay` 字幕（不跟镜头冲击）。

## 2. 节拍和时间（beat.ts）

| 接口 | 说明 |
|---|---|
| `grid(bpm = 150, offset = 0): Grid` | 节拍网格。`G.B` 一拍秒数，`G.BARL` 一小节，`G.at(bar, beat)` 某拍的时间（都从 0 数，beat 可以是 0.5），`G.frac(t)` 拍内进度 0～1。`offset` 让第 0 拍从某个时间开始（比如关卡卡之后） |
| `GRID` | `grid(150)` |
| `beats(G, bar, beat, n, step = 1): number[]` | 一串拍点：从 (bar, beat) 起每 step 拍一个，共 n 个 |
| `useT(): number` | 当前秒 |
| `seg(t, a, b)` / `lerp(a, b, p)` / `clamp` | 进度、插值 |
| `E.out / E.in / E.io / E.back / E.elastic` | 缓动。出现用 `E.back`，退场用 `E.in` |
| `pop(t, t0, d = 0.35)` | 回弹弹出的缩放值 |
| `hopY(t, h = 20, G?)` | 每拍抛物线小跳，返回 y 偏移（负 = 向上），h 取 8～30 |
| `hitSq(t, t0 \| null, amt = 0.2)` | 被打中的挤压（0.35 秒、30 rad/s 阻尼），返回纵向缩放 |
| `beatSq(t, G?, amt = 0.1)` | 每个重拍的小挤压 |
| `dropY(t, t0, y, h = 600, d = 0.28): number \| null` | 从天而降，t0 正好落到 y；还没入画时返回 null |
| `heyAt(times, t, w = 0.24)` | 是否在某个喊的窗口里 |
| `nearestIn(times, t, before, after)` | 正在生效的拍点（喂给 hitSq） |
| `countPast(times, t)` | 已经过了几个拍点 |
| `rnd(seed)` | 带种子的随机数 0～1 |
| `type Punch = [秒, 幅度]`、`punchZoom`、`cutFlash` | 镜头冲击、切点白闪（GameStage 内部用） |

## 3. 舞台和布景（stage.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `useStage()` | — | `{W, H, portrait, cx, cy, floorY, banner:{x,y}, judgeY, safe:{x,y}, captionTop}`。横屏地面在 81.5% 高，竖屏 75% |
| `GameStage` | `punches?: Punch[]`、`cuts?: number[]`、`fadeOut?: [秒, 秒]`、`overlay?: ReactNode`、`children` | 镜头外壳：全屏 SVG + 镜头冲击（0.16 秒衰减，叠加上限 6%）+ 切点白闪（0.08 秒、50%）+ 淡出到藏青 |
| `GameSet` | `set: SetName \| SetLook`、`kind?`、`floor = true`、`scroll = 0`、`raysAt?: [x, y]`、`dotsOver = false` | 布景：底色 + 图案 + 地面带 |
| `Stripes` | `color`、`w = 60`、`angle = -25`、`scroll = 0`（像素/秒） | 斜条纹 |
| `Dots` | `color`、`step = 90`、`r = 12`、`scroll = 0` | 错位圆点 |
| `Rays` | `color`、`n = 28`、`x?`、`y?`、`spin = 14`（度/秒） | 旋转放射 |
| `Floor` | `color`、`y?` | 地面带 + 8px 墨线 |

布景预设 `SETS`：`tangerine`（橘条纹）、`sun`（黄放射）、`ocean`（蓝条纹）、`bubble`（粉圆点）、`mint`（青绿圆点）、`grape`（紫条纹）、`lime`（绿条纹）、`cherry`（红放射）、`sky`（天蓝圆点）、`night`（藏青放射）、`royal`（亮蓝放射）。每个是 `{bg, pattern, floor, kind}`，也可以自己传一个 `SetLook`。

## 4. 字（text.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `GText` | `text, x, y, size, fill = 白, stroke = 墨 \| "none", sw = size×0.14, anchor = "middle", weight = 900, family, ls, fat` | 描边大字。y 是基线（居中放时 y 取中心 + size×0.36）。`fat` 是加肉的同色细描边，默认字号 4%（48 号以上） |
| `Chars` | GText 的参数 + `t0, stagger = 0.06, d = 0.3, from = 80, hopFrom?, hop = 12` | 逐字弹出的标题；`hopFrom` 之后每字跟拍小跳 |
| `Typewriter` | `text, t0, per = 0.05` + GText 参数（默认墨色、无描边、左对齐） | 打字机 |
| `typeEnd(text, t0, per)` | | 打完的时间 |
| `textWidth(text, size, weight?, family?)` / `fitSize(text, size, maxW)` | | 量字宽 / 缩字号放进 maxW |

## 5. 游戏 UI（ui.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `ShadowBox` | `x, y, w, h, r = 24, fill, shadow = 10, sw = 7` | 硬影圆角框（左上角坐标） |
| `Burst` | `x, y, t0, color = 黄, size = 1` | 打击星爆 0.3 秒 |
| `Judge` | `word, t0, x?, y? = judgeY, color = 粉, dur = 1.0, size = 120, tilt = -6` | 判定字 |
| `Banner` | `year, name, sub?, color, t0, t1, x?, y?` | 左上年份横幅：回弹滑入 0.35 秒，t1 前 0.2 秒上抬出 |
| `NameTag` | `name, x = 0, y = 16, color = 墨, size = 34` | 名牌药丸（Bean 自带） |
| `Pill` | `text, x, y, color, size = 52` | 色底药丸标签（GAME N） |
| `LevelCard` | `num, name, tag?, set, icon?, t0 = 0, t1 = 1.6, grid?` | 关卡卡：整屏布景 + 滚动条纹 + 奶油卡片飞入飞出，自己铺满全屏，单独占一镜或一小节 |
| `Stamp` | `text, t0, x, y, rot = -12, size = 90, color = 红` | 印章砸下 |
| `Bubble` | `text, t0, t1?, x, y, size = 70, fill = 白, tail = "left" \| "right" \| "down", tilt = -4` | 对话气泡 |
| `PopIn` | `t0, t1?, x, y, rot, d = 0.3, children` | 任何东西的回弹出现 / 缩没退场 |
| `starPath(n, r1, r2)`、`heartPath(s)` | | 路径 |

## 6. 角色（cast.tsx）

原点都在脚底中心。豆豆 1 倍宽 160、身高 172（加头饰约 240），名牌在脚下。

| 组件 | 参数 | 说明 |
|---|---|---|
| `Bean` | `body?: BodyName` 或 `color` + `belly`、`head?: HeadMark`、`ball`、`acc?: "mask"\|"mustache"\|"speckles"`、`eyeFill`、`name?`、`tagColor`、`x, y, scale`，姿势 `hey 0～1, open, sq, lean, face "x"\|"up", blink, armL, armR` | 豆豆角色，只按 props 画 |
| `Contestant` | Bean 的外观参数 + `x, y, enterAt?, dropH = 700, hop = 20, phase = 0 \| 0.5, hits?: number[], shouts?: number[], pose?, grid?` | 自带节拍表演：掉落入场、每拍跳、重拍挤压、被打挤压、喊时举手张嘴。大多数时候用它 |
| `Twins` | `colors?: [string, string], name?, x, y, scale` + 姿势 | 两个 0.72 倍豆豆共用一个名牌（"一对""双人组"） |
| `Human` | `shirt, hair, glasses, open, sweat, arm?: [x1,y1,x2,y2], sq, x, y, scale` | 卡通人类（身高约 310）。常放在画面底边，只露出胸口以上 |
| `Robot` | `color, face, lights 0～3, open, bulb, label?, sq, x, y, scale` | 方头机器人（身高约 430），老机器、老年代 |

体色 `BODY`：`mint coral sea violet tang pearl slate honey rose cornflower cloud snow`（深色的 `slate` 配 `eyeFill={K.white}`）。
头饰 `HeadMark`：`ball`（天线小球）`q` `bolt` `moon` `heart` `cloud` `sprout` `brush` `beret` `captain` `ears`（毛绒耳朵）`spout`（喷水）`none`。

## 7. 道具和游戏化数据（props.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `Podium` | `color, label, score, lit?, x, y, scale` | 记分台（高 220） |
| `Counter` | `label, value, x, y, w = 500, tilt = 2` | 计数器（中心坐标），value 用 `fmt(countTo(…))` |
| `countTo(t, t0, t1, from, to, steps = 8)` / `fmt(n)` | | 阶梯计数 / 千分位 |
| `PriceTag` | `prices: string[], hits: number[], x, y, color, size = 90` | 价签，每个 hit 换下一个价、被锤一下、旧价划掉 |
| `BarChart` | `items: {label, value 0～1, color, t0}[], x, y, maxH = 420, barW = 130, gap = 60, valueText?` | 柱状图，每根柱在自己的拍点长出（基线中心坐标） |
| `Buzzer` | `presses?, color, x, y, scale` | 抢答按钮 |
| `Pawn` | `color, king, x, y, scale` | 棋子 |
| `TaskIcon` | `kind: "bug"\|"mail"\|"chart"\|"code"\|"play"\|"star", doneAt?, x, y, scale` | 任务方块，doneAt 盖绿勾 |
| `Table` | `x, y, w = 880, depth = 200, top, edge, children` | 透视木桌（前沿中点坐标）；`tablePoint(u, v)` 取桌面上的点 |
| `Egg` | `cracks: number[], hatchAt, label = "NEXT", x, y, children` | 下一关彩蛋，children 是孵出来的角色 |
| `ReportCard` | `title, lines, lineAt, grade, gradeAt, t0, t1?, x, y, scale` | 成绩单（1520×600，横屏 scale 1，竖屏 `W*0.92/1520`） |
| `toSlot(t, t1, from, slot, s = 0.27)` | | 缩成底部小格的位置 `{x, y, s}` |

## 8. 字幕（captions.tsx）

`GameCaptions`：`lines: {text, from, to}[]`（直接传 `captionsOf("NN")`）、`shadow = 粉`。墨底圆角条 + 粉色硬影 + 白色黑体字，在底部安全区内常驻，换句只换字。放进 `GameStage` 的 `overlay`。开字幕时，`useStage().captionTop` 以下不要放别的东西。
