# 木刻版画 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/woodcut/`。写镜头只需要 `kit/SKILL.md` 和示范镜头；其余 `.ts` 文件是引擎实现，不用逐行读，也不要在镜头里重写。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图（D1 是灯塔重新点亮的讲解类镜头，唯一色从灯芯铺开再收回）。

## 两张画布的约定（最重要）

每帧都在两张离屏画布上重画：

- **m：刻版蒙版**。组件交给你时**已经填满黑**（= 没刻的木版）。画**白** = 刻掉（印出来是纸色）；画**黑** = 留下 / 把木头补回来（退墨）。
- **c：色版**。透明画布，画任何不透明的东西（一般 `rgba(0,0,0,a)`）= 色版浓度 a，只在 m 刻白的地方显出来。

`draw(m, c, t)` 里的坐标是**版面坐标**：(0,0) 是图幅左上角，`pw = L.IMG.w`、`ph = L.IMG.h` 是右下角。相机 `cam` 也用版面坐标。坐标、宽度单位都是像素（1080p 下）；时间单位都是秒。一镜 80～150 行。

## 每镜怎么拼

组件从 `../../kit/woodcut` 引入。**不放声音组件。**

```tsx
import React, { useMemo } from "react";
import { WoodcutPrint, useWoodcut, shape, rays, sky, drawStrokes, plate, ellipse, light, COPPER, seg, eio, lerp } from "../../kit/woodcut";

export default function Shot() {
  const { L } = useWoodcut();
  const pw = L.IMG.w, ph = L.IMG.h;
  const S = useMemo(() => ({                       // 几何只建一次
    night: sky(-200, pw + 200, -200, ph * 0.6, { sp: 13 }),
    hill: shape([[[0, ph], [pw * 0.4, ph * 0.5], [pw, ph]]], { light: light(-0.5, -0.6, 0.4), sp: 8, halo: 5 }),
    burst: rays(pw / 2, ph * 0.4, { n: 36, r1: [200, 500], w: 12, reveal: { t0: 1.0, t1: 1.8 } }),
  }), [pw, ph]);
  return (
    <WoodcutPrint
      plate={COPPER}
      captions={[{ text: "那一年，灯又亮了。", startMs: 300, endMs: 2600 }]}
      cam={(t) => ({ z: lerp(1, 1.08, eio(seg(t, 0, 5))) })}
      draw={(m, c, t) => {
        S.night.draw(m);
        drawStrokes(m, S.burst, { t });
        S.hill.draw(m);
        plate(c, [ellipse(pw / 2, ph * 0.4, 30, 30)], seg(t, 1.0, 1.3));
      }}
    />
  );
}
```

## 风格规则 → 组件

### 黑是木头，白是刀刻掉的部分

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 黑是木头，白是刀刻掉的部分 | 蒙版 `m` 的约定本身（见上）；`shape(polys, opts)` 一步生成"闭合形体 → 排线刻出 → `draw(m)`"；明暗区间用 `lo`/`hi` |
| 刻线方向顺着形体，宽窄随明暗 | `shape` 的 `dir`（`"contour"` 或弧度或方向场）、`tone: reg => (x,y) => 0..1`；`hatch(region, {dir, tone, sp, wmax, lo, hi})` 单独排线用在不规则区域（海面、天空） |
| 唯一色版只留给最关键的发光物 | `plate(c, polys | (c)=>void, a)`：只往色版 `c` 上画，且只在 `m` 已刻白的地方显现；D1 示范的"色版只印在带光的刀口上"要点：先 `clip` 到光束范围再 `drawStrokes(c, ..., {color:"#000"})` 画出刀纹形状，再用 `globalCompositeOperation:"destination-out"` 把不该带色的剪影（礁崖/塔身）从色版上擦掉 |
| 版上文字是反的，揭纸后才正过来 | `PrintPull`/`WoodcutBlock`（`mirror` 默认开）；木版写法时文字/图案都是镜像，印出来的 `print` 回调里才是正像；`carvedText` 返回 `drawCut(m,t)`（木版刻字）和 `drawSolid`（印出后实心） |

### 刻刀和排线引擎

| 风格规则 | 实现 |
|---|---|
| 刻线一刀一刀现出 | `Stroke` 对象配 `reveal:{t0,t1,speed?,jit?}`，`drawStrokes(m, list, {t, color?, tips?})` 按时间画；`color:"#000"` 表示退墨（补黑） |
| 轮廓/排线生成 | `shape(polys, ShapeOpts)` 综合轮廓+排线；`cutAlong(path, o)` 单条刀线；`hatch`/`lines` 区域排线；`flecks` 刺点；`rays` 放射光；`carvedText` 刻字 |
| 扩散光环 | `rings(cx, cy, t, {n, speed, gap, w, max, flat})`（每帧现算） |
| 飘雪 | `snowField(n, w, h, seed)` 配 `flecks` |
| 自己拼明暗场 | `light(x,y,z)`、`reliefTone`、`dirAngle`/`dirRadial`/`dirRing`/`dirContour` |

### 景物（现成生成器）

| 风格规则 | 实现 |
|---|---|
| 山、天空、地面、房屋、树 | `peak`（山峰，左坡受光斜排右坡留黑）、`sky`（横刀天空，越近地平线越宽）、`ground`（雪地/沙地/水面）、`house`、`pine`，都是"建一次、每帧 `draw(m, t?)`"的对象，`reveal` 给了按时间刻出 |

### 滤镜和浮雕（把照片/立体感转成木刻刀线）

| 风格规则 | 实现 |
|---|---|
| 人物/复杂主体的明暗转木刻 | `Sculpt`（`.capsule`/`.blob`/`.plank`/`.creases` 拼出简易立体，`.shade(light, opts)` 出明暗图）→ `woodcutFilter(src, {rect, sp, reveal})` 转成 `{strokes, tone, dir}` → `drawStrokes(m, F.strokes, {t})` |

### 版面与印刷呈现

| 风格规则 | 实现 |
|---|---|
| 每帧都是一块印好的版 | `WoodcutPrint`（印好的一张：纸边+图幅+底边字幕，`impression` 默认开头两帧错位模拟手工印刷） |
| 木版在桌上，镜像 | `WoodcutBlock`（上墨木版在木桌上，`mirror` 默认 true） |
| 现场印刷过程 | `PrintPull`（木版→墨辊→落纸→木刷子→揭纸→印张，`PULL` 时刻表 `{ink:[0,.6], lay:[.667,.98], rub:[1,1.5], peel:[1.5,2]}`） |
| 两张印张之间揭纸转场 | `PlatePeel({from, to, at, dur?, fromCam?, toCam?})` |
| 多次硬切/自定义转场 | `WoodcutCanvas({paint})`，`paint(ctx)` 里 `ctx.press` 自己合成（`press.printTo`/`press.blockTo`） |

## 时间和缓动

`useWoodcut() => {W, H, L, f, t, fps, dur}`；`seg`、`clamp`、`lerp`、`eio`/`eo`/`ei`（缓动）、`mulberry(seed)`（带种子随机）。常量 `INK #111111`、`PAPER #EFE8D8`、`WOOD #D8C29C`、`COPPER #C8502A`、`PLATES = {copper, prussian, oxblood}`。

## 不要用 / 常见坑

- 不要用 `Math.random`，改用 `mulberry(seed)`，几何只在 `useMemo` 里建一次。
- 不要直接在蒙版上画纯色当明暗，明暗必须靠排线密度/宽度（`tone`/`lo`/`hi`），蒙版只有黑白两色的语义（刻/不刻）。
- 色版 `c` 画的东西只在蒙版已刻白处显现，不要指望色版自己控制形状范围——范围由 `m` 决定，`c` 只决定颜色浓度。
- 一般不用直接调 `makePrinter`，组件（`WoodcutPrint`/`WoodcutBlock`/`PrintPull`）会调。
- 不放声音组件。
