# 60s 间谍片头 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完——组件库在 `kit/`，做片时位于 `src/kit/spy-titles/`。
3. 示范镜头 `demo/D1～D3/index.tsx`（冷开场劈开 + 网格出字幕、字幕当布景 + 定格、图形匹配 + 片名拼合）只用来学写法，不要照搬故事、片名和字幕词。
4. 素材 `kit-public/spy-titles/`（`paper.webp` 纸纹、`speck.webp` 漏印点、`grain-0/1.webp` 颗粒）做片时复制到 `public/spy-titles/`，`SpyShot` 自己引用、自动叠加——这些是程序生成的纹理贴图，不是 AI 生图的内容素材，没有生图环节，不配 `gen.md`。

## 每镜怎么拼

- 每镜一个组件，用 `<SpyShot ground={C.warm}>` 包住（一场一种主导底色：黑/红/奶油/芥末）；所有组件都是 SVG 元素，必须放在 `SpyShot` 里面。
- 图层顺序固定：`SpyShot`（底色）→ 远景（`Hills`/`Poles`/`Skyline`/`Moon`）→ 地面和布景字（`CutLine`/`layoutLine`）→ 人物（`Agent`/`Courier`）→ 挡在人物前面的字（用 `only` 分两层画）→ 转场层（`DiagonalSplit`/`Shatter`/`Blinds`）→ `SpyCaptions`（最上层，在 `Camera` 外面）。
- 字幕就是布景：每个场景一行字幕，字母当柱子、单词当车厢。用 `layoutLine(text, size)` 拿到每个字的位置，再把人物、道具放到字后面/字上面/字缝里。
- 摄像机 `Camera` 每帧连续（不要一拍二）；人物、字母落位按一拍二（`twos(t)`）。

```tsx
import React from "react";
import {
  SpyShot, Camera, CutLine, layoutLine, landAt, Floor, Agent, SpyCaptions,
  runPose, cyclePhase, C, EASE, seg, mix, tempo, twos, useShotTime, useStage,
} from "../../kit/spy-titles";
import { captionsOf } from "../../slate/captions";

const TM = tempo(132);

const Shot: React.FC = () => {
  const { t } = useShotTime();
  const { W, H, u } = useStage();
  const t2 = twos(t);
  const size = 520 * u, floor = H * 0.8;
  const lay = layoutLine("主演 特工", size);
  const x0 = (W - lay.width) / 2;
  const s = mix(1, 1.25, EASE.inOut(seg(t, 1.2, 2.2)));
  const ax = mix(-200 * u, x0 + lay.letters[1].cx, seg(t2, 0, 1.6));
  return (
    <SpyShot ground={C.warm}>
      <Camera cx={W / 2} cy={H / 2} s={s}>
        <Floor y={floor} />
        <CutLine text="主演 特工" layout={lay} x={x0} y={floor} size={size} col={C.ink} seed={3}
          each={(L, i) => ({ dy: (1 - landAt(t, TM.B(1, 2 + i * 0.5))) * -900 * u })} />
        <Agent x={ax} y={floor} s={0.8 * u} pose={runPose(cyclePhase(t, TM.beat, 1.5))} />
      </Camera>
      <SpyCaptions captions={captionsOf("01")} />
    </SpyShot>
  );
};
export default Shot;
```

## 风格规则 → 组件

### 身份和材质

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 四色不透明平涂，没有渐变 | `INKS.classic/teal/cobalt`（`<SpyShot inks={…}>`） |
| 剪纸：剪刀毛边 + 切缝 + 纸影 | `Piece`（`gap` 切缝、`shadow` 纸影）、`rough`/`roughC` 剪边；一切形状都用 `Piece`，不要直接画干净的 `<rect>`/`<circle>`（全屏底色、网格线除外） |
| 字幕就是布景 | `CutLine` + `layoutLine`；人物夹在两层字之间用 `only` 先画后字、再画人物、再画挡在前面的字 |
| 剪影人物，全身只有一点颜色 | `Agent`/`Courier`（自带剪影图层：内部融合、外圈底色缝），自己拼的组合包一层 `Silhouette` |
| 被追的东西贴黑衬底 | `Key`（`backing` 黑衬底）、自画道具参照它包一层 `Silhouette` 或先铺稍大的墨色纸 |

### 字和字幕

| 风格规则 | 实现 |
|---|---|
| 片名几何字形拼合 | `CutTitle` + `titleRow`（`GLYPH` 现有字形：T H E V L C P R I A O N D K Y U M，没有字形的字用压窄 900 粗体）；`lock` 可把某个字换成锁板+钥匙孔 |
| 旁白字幕窄纸条 | `SpyCaptions`（左下，自动按底色亮度选深浅） |

### 动作

| 风格规则 | 实现 |
|---|---|
| 节拍网格，重音=剪辑点 | `tempo(bpm=132)`，`TM.B(bar, beat)` |
| 一拍二 / 一拍一 | `twos(t)`（人物、字母落位）；摄像机、字幕滑入、网格生长按每帧连续 |
| 跑步 / 走路 / 偷偷走 | `runPose`/`walkPose`/`sneakPose` + `cyclePhase(t, beat, speed)` |
| 字幕落地硬停 | `landAt(t, tLand, dur=0.22)` |
| 定格 2 拍 | `stopTime(t, [[开始, 时长], …])` |
| 斜线劈开 / 网格生长 / 碎裂 / 百叶翻走 | `DiagonalSplit` / `DiagonalGrid` / `Shatter` / `Blinds` |

### 镜头语法和布景

| 风格规则 | 实现 |
|---|---|
| 横向跟拍、图形匹配剪辑 | `Camera` 横移；`Wheel`/`Roulette`/`Eye`/`Moon` 共用同一个 `{x,y,r}` 押韵 |
| 列车场景（单词当车厢） | `TrainSet`/`trainLayout`（人物在车顶跑：`y = top(base)`） |
| 远景楼群、飞机、光束 | `Skyline`/`Building`/`Plane`/`Beam` |

## 竖屏（9:16）

- 所有组件按 `useStage()` 的 `W/H/u` 算尺寸，竖屏直接能用；布景字改 2～3 行竖着叠，巨字当建筑时一屏放 2～3 个字母。
- `SpyCaptions` 在竖屏自动抬高到底边上方 260×u。

## 不要用 / 常见坑

- 人物内部每块都留缝会像木偶关节图：一律用 `Agent`/`Courier`，自己画的道具组合包一层 `Silhouette`。
- 人物整个藏在字后面会读成"没人"：让帽檐、鼻尖、领带露出来。
- 黑色背景道具会被读成字母：远景用暗一档的底色，不要用纯黑。
- 图形匹配时圆心和半径必须跨切点完全一致，否则匹配不成立。
- 不要给摄像机用 `twos`；不要给人物用每帧连续时间（会显得像矢量动画）。
- 原片没有用过溶解转场：场景之间都是硬切，或者劈开/碎裂/百叶。
