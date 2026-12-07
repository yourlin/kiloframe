# 彩色玻璃窗 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完——组件库在 `kit/`，做片时位于 `src/kit/stained-glass/`。
3. 示范镜头 `demo/D1～D3`（道具在 `demo/D1/props/`）只用来学写法，它们的故事（骑士、龙）是旧示范片的，不要搬进用户的片子；做片时组件库里没有这些道具，角色要自己设计。
4. **写一镜的最短路径**：照 `kit/SKILL.md` 第 1 节的模板改——先定 `makeWindow(n)`、每扇窗的 `LancetState`，再写光（`SUN` + `sunU`）和相机（`key`）的关键帧。一镜 100～150 行就够，不用读组件库源码里的着色器细节。
5. 全部程序化生成，`kit-public/stained-glass/` 里没有图片：玻璃条纹、灰绘点刷、石头噪点都是运行时生成/缓存的，没有生图环节，不配 `gen.md`。

## 每镜怎么拼

- 画面只由 `useCurrentFrame()` 决定：每帧算一个 `SceneState`，交给唯一的画布组件 `GlassStage`，它把石墙、窗、地面、光束、辉光一起画出来。
- 图层顺序固定：`GlassStage`（唯一的画布）→ 极少需要的其他 DOM → `Banderole`（字幕，永远最上层）。
- 窗里的内容用 `Pass`（`P.piece`/`P.lead`/`P.surf`）画：`LancetState.bg(P, cx)` 画背景图案、`figures(P, base, cx)` 画人物、`after(P, base, cx)` 画最上层（比如裂纹）。
- **玻璃自己不发光**：东西"出现"靠光带照到它（`sunU` 移到这扇窗的 `W.LX[i]`），不靠淡入；没照到的窗暗、人物定格在光离开的那一刻（`min(t, 光离开的秒)`）。
- 人物动作一律用 `sp(t, a, b)`（8 fps 阶梯 + smoothstep），刚性玻璃片在 2D 骨骼上转动，不弯不变形；相机、光束、灰尘按每帧顺滑地走（`key()` 关键帧）。

```tsx
import React from 'react';
import {
  GlassStage, Banderole, SceneState, makeWindow, SUN, mixSun, clouds, key, ss, seg, sp, lerp,
  useGlassTime, closeCam, COL, smooth, brush, roundel, sunDisc,
} from '../../kit/stained-glass';
import { captionsOf } from '../../slate/captions';

const W = makeWindow(3, true);

const pane = (t: number, i: number) => ({
  bg: (P: any, cx: number) => { roundel(P, cx, -150, 78, COL.sky, 3000 + i * 300); sunDisc(P, cx, -150, 30, COL.gold2, 3100 + i * 300); },
  figures: (P: any, base: DOMMatrix, cx: number) => {
    const lift = sp(t, 1.0, 1.5) * 40;
    P.setTransform(base.translate(cx, 420 - lift));
    P.piece(smooth([[-40, 0], [0, -60], [40, 0], [0, 30]]), COL.ruby, { id: 5000 + i, lead: 6, wash: .35, paint: (g: any) => brush(g, [[-20, -5], [0, -30], [20, -5]], 2.4) });
  },
});

export default function S01() {
  const { t } = useGlassTime();
  const mv = ss(seg(t, 3.0, 4.4));
  const sun = mixSun(SUN.dawn, SUN.noon, mv);
  const state: SceneState = {
    ...sun, sunI: sun.sunI * clouds(t), sunU: lerp(W.LX[0], W.LX[1], mv),
    cam: key<number[]>(t, [[0, closeCam(W, 0)], [3.0, closeCam(W, 0, 1.4)], [4.6, closeCam(W, 1)]]) as [number, number, number],
    time: t, lancets: [pane(t, 0), pane(t, 1), pane(t, 2)],
    floorMode: 1, floor: { camD: 2600, eyeH: 320 },
  };
  return (
    <>
      <GlassStage state={state} win={W} />
      <Banderole lines={captionsOf('01')} />
    </>
  );
}
```

## 风格规则 → 组件

### 身份

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 尖顶窗并排 + 玫瑰窗 + 石墙 | `makeWindow(n, rose)`（放在组件外，只建一次）、`GlassStage` |
| 光带照到才亮、投下彩色光斑 | `SceneState.sunU`/`bandW`/`bandSoft`/`skew`；`floorMode: 1`（墙+透视地面）投光斑 |
| 一块玻璃一种颜色、一张铅条网 | `Pass.piece(path, color, {id, lead, …})` |
| 面孔、衣褶用棕色灰绘 | `brush(g, pts, w)`（渐细描线）、`line(g, pts, w, color)`，不是黑色描边矢量画 |
| 光色就是时钟 | `SUN.dawn/noon/afternoon/dusk/violet/night` + `mixSun(a, b, u)` |

### 动作

| 风格规则 | 实现 |
|---|---|
| 人物 8 fps 一格一格动 | `sp(t, a, b)`、`step(t, fps=8)` |
| 光离开后人物定格 | 回调里对时间取 `min(t, 光离开的秒)` |
| 裂开、补铅 | `makeCracks` + `crackPainter` + `crackFlash`/`crackShake`；`releadStep` + `weldSpark` |
| 光带换窗过渡 1.2～1.6 秒 | `mixSun` + `sunU` 用 `key`/`ss`/`seg` 过渡 |

### 镜头语法

| 风格规则 | 实现 |
|---|---|
| 跟着光带横移 / 锁定一扇窗 / 拉开整面窗 | `wideCam(W)` / `closeCam(W, i, zoom)` / `mediumCam(W, i, zoom)` |
| 顺光束摇到地面俯拍 | `floorMode: 2` + `topCam` + `pm`（投影贴图范围）+ `patchK` |
| 刻字扫光 | `inscription` 字段 + `gild` + `sweep`，机位用 `inscriptionCam(zoom)` |

### 字幕

| 风格规则 | 实现 |
|---|---|
| 羊皮纸飘带字幕 | `Banderole`（开头展开 0.33 秒后常驻只换字） |

## 竖屏（9:16）

- 相机缩放按短边换算，正好装下一扇尖顶窗：以锁定一扇窗的近景为主（缩放 1.1～1.3）；全景用 `makeWindow(2～3)` + 缩放 0.45。
- `Banderole` 在 86% 高度，上方留出 ≥8% 给地面光斑。

## 不要用 / 常见坑

- 灰绘太少、平涂色块会像剪贴画；泰森多边形格会像滤镜：手切菱形格、每块都有纹理、灰绘下重。
- 肤色太浅会一背光就烧白：肤色比想象的深（`#d2a288`）。
- 地上光斑太清晰会像贴纸：保持默认的模糊、去饱和和光晕。
- 一镜里几扇窗都在大幅动画会让重点散掉：同一时间只让亮着的那一扇动。
- 渲染约 1 秒一帧：一镜别放超过一两个复杂人物，窗扇数不要加到 5 以上；不要每帧新建 `makeWindow`（放在组件外面）。
- 不要每帧随机，要随机用 `mulberry(种子)` 或 `hash(x)`。
