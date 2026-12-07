# 综艺节奏扁平 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/game-show/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图。

## 每镜怎么拼

- 每镜一个组件，文件为 `src/scenes/NN/index.tsx`，用 `GameStage` 包住。
- 字幕用 `<GameCaptions lines={captionsOf("NN")} />`，放进 `GameStage` 的 `overlay`（不跟镜头冲击一起抖）。
- 组件从 `../../kit/game-show` 引入：`import { … } from "../../kit/game-show";`。
- 位置一律从 `useStage()` 取（`{W, H, floorY, banner, judgeY, safe, captionTop}`），不要写死 1920×1080。
- 时间一律用 `grid(bpm)` 建节拍网格，`G.at(bar, beat)` 取某一拍的秒数，`beats(G, bar, beat, n, step)` 取一串拍点，不要自己拿帧数手算节拍。
- **不放任何声音组件。**
- 图层顺序：
  1. `GameSet`（布景：底色 + 条纹/圆点/放射图案 + 地面带）
  2. 远处道具（`Table`、`Podium` 等）
  3. 角色（`Contestant` / `Bean` / `Twins` / `Human` / `Robot`）
  4. 近处道具
  5. 特效（`Burst`）
  6. 横幅、计数器（`Banner`、`Counter`、`BarChart`）
  7. 判定字（`Judge`、`Stamp`）
  8. `overlay` 字幕（`GameCaptions`，不跟镜头冲击）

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

## 风格规则 → 组件

### 画面与描边

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 粗描边平涂，硬偏移阴影，无渐变 | `GText`（描边大字，`stroke`/`sw` 控制描边宽）、`ShadowBox`（硬影圆角框）。角色组件本身自带固定粗描边，不要另外叠滤镜 |
| 玩具般的角色 | `Bean`（豆豆，原点在脚底中心，1 倍宽 160、身高 172）、`Contestant`（Bean 外观参数 + 自带节拍表演）、`Twins`、`Human`、`Robot` |

### 布景

| 风格规则 | 实现 |
|---|---|
| 糖果色条纹和放射背景 | `GameSet`（`set` 取预设 `SETS` 之一：`tangerine`/`sun`/`ocean`/`bubble`/`mint`/`grape`/`lime`/`cherry`/`sky`/`night`/`royal`），或自传 `SetLook`。底层图案是 `Stripes`（斜条纹）/`Dots`（错位圆点）/`Rays`（旋转放射） |
| 每轮换一个背景色 | 每轮一个独立 `GameSet`，`set` 换成不同预设；轮次之间可以整镜切 `LevelCard` |

### 节拍与动作

| 风格规则 | 实现 |
|---|---|
| 每个动作都落在固定节拍网格上 | `grid(bpm)` 建网格，所有出现/喊话/命中时刻都用 `G.at(bar, beat)` 或 `beats(G, …)` 算，不手填秒数 |
| 角色随拍跳动、喊话、被打 | `Contestant` 的 `shouts`（举手张嘴的拍点）、`hits`（被打挤压的拍点）、`phase`（错开半拍）；底层缓动工具 `hopY`（每拍小跳）、`hitSq`（被打挤压）、`beatSq`（每个重拍的小挤压）、`pop`（回弹弹出） |
| 镜头随重拍轻微冲击、切点闪白 | `GameStage` 的 `punches: Punch[]`（`[秒, 幅度]`）、`cuts: number[]`（切点时刻），内部用 `punchZoom`/`cutFlash` 处理，不要自己再叠一层镜头抖动 |

### 回合结构与数据

| 风格规则 | 实现 |
|---|---|
| 每轮一张轮次卡 | `LevelCard`（整屏：布景 + 滚动条纹 + 奶油卡片飞入飞出），单独占一镜或一小节，不跟游戏画面混在一起 |
| 回合结束弹出判定大字 | `Judge`（`word`、`t0`，默认落在 `judgeY`）；配合 `Stamp`（印章式砸下）、`Burst`（打击星爆） |
| 计分、价格、进度 | `Podium`（记分台）、`Counter`（阶梯计数，配 `countTo`/`fmt`）、`PriceTag`（价签随拍换价）、`BarChart`（柱状图按拍点长出）、`ReportCard`（成绩单） |
| 下一关预告 | `Egg`（彩蛋，`children` 是孵出来的角色） |

### 文字与字幕

| 风格规则 | 实现 |
|---|---|
| 超大标题、逐字弹出 | `Chars`（GText 参数 + 逐字弹出，`stagger`/`hopFrom` 跟拍小跳）、`Typewriter`（打字机效果，配 `typeEnd` 算完成时间） |
| 字幕常驻 | `GameCaptions`（墨底圆角条 + 硬影 + 白字），放进 `GameStage` 的 `overlay`，`useStage().captionTop` 以下不要放别的内容 |

## 竖屏

- `useStage()` 的地面高度、安全区、`captionTop` 自动按竖屏调整，组件参数不用改。
- `ReportCard` 竖屏自动按 `W*0.92/1520` 缩放。

## 不要用 / 常见坑

- 不要手填秒数当节拍点，一律用 `grid`/`beats`/`G.at` 算，否则动作会跟不上 BPM 改动。
- 不要在镜头组件里自己叠镜头冲击/白闪，一律通过 `GameStage` 的 `punches`/`cuts` 控制。
- 不要用渐变做阴影，硬偏移阴影 + 纯色描边才是这个画风的识别特征。
- 不放声音组件。
- `Note`/`itemScreen` 之类其他画风的「跟相机算锚点」套路这里不存在——这个画风没有移动相机，所有坐标直接用 `useStage()` 给的屏幕坐标。
