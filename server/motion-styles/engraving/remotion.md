# 铜版画 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/engraving/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图。
   - D1：主体从无到有刻出的完整介绍镜头（示范主体 `D1/subjects/bee.ts`、细节放大图 `D1/subjects/details.ts`、`D1/subjects/scallop.ts`）。
   - D2：圆框放大知识点（推近 → 刻圆框 → 相机跟圆框飞到槽位 → 引线和三行标注刻出）。
   - D3：另一种构图，参考用。

## 每镜怎么拼

- 整张画面是**一张 canvas**：`PlateCanvas({ draw })` 是唯一画布，重的几何（刻线、上色区域、圆框内容）在 `useMemo` 里建一次，`draw(ctx, v)` 每帧按 `v.t`（镜头内秒数）画，不在 draw 里累加状态。
- 组件从 `../../kit/engraving` 引入。
- 字幕用 `<EngravingCaptions captions={captionsOf("NN")} />`，`captionsOf` 从 `../../slate/captions` 引入，是 canvas 外的 HTML 层，永远最上。
- **不放任何声音组件。**
- 图层顺序固定：`sheet`（纸）→ `Wash.draw`（上色，在墨线下）→ `ink.draw`（墨线）→ 边框 → `plateTitle`（文字）→ 引线/圆框（`drawLeader`/`drawRoundel`/`roundelLabel`）→ `printVignette`（暖色暗角）→（可选 `drawTissue` 衬纸转场）；`EngravingCaptions` 最上层。
- 坐标：`applyCam(ctx, v, cam)` 进入"纸面世界坐标"，`cam = { cx, cy, z, rot? }` 把纸面点 (cx, cy) 放到画面中心并放大 z 倍；不随相机的东西（暗角、刻刀特写）用 `screen(ctx, v)` 回到屏幕坐标。
- 相机用 `camPath([[秒, cam, 缓动?], …])` 建关键帧函数，缩放对数插值，默认缓动 `EASE.inOut`；静止画面上可叠 `breathe(cam, t, t0, t1)` 做 ≤2% 呼吸推镜。

```tsx
import React, { useCallback, useMemo } from "react";
import { AbsoluteFill } from "remotion";
import { PlateCanvas, View, B, engraveShape, scheduleBuild, borderInk, applyCam, sheet, plateTitle,
  printVignette, camPath, wide, EngravingCaptions, sheetOf } from "../../kit/engraving";
import { captionsOf } from "../../slate/captions";

const Shot: React.FC = () => {
  const film = useMemo(() => {
    const v = sheetOf(1920, 1080);                          // 竖屏片子用 sheetOf(1080, 1920)
    const { ink, shape } = engraveShape("M0 -150 C80 -150 150 -80 150 0 C150 80 80 150 0 150 C-80 150 -150 80 -150 0 C-150 -80 -80 -150 0 -150 Z",
      { at: B.xf(960, 600, 1.5), spacing: 4, style: "contour" });
    scheduleBuild(ink, 0.3, 3.3);                           // 轮廓 → 第一族排线 → 交叉 → 暗部，3 秒刻完
    const frame = new B.Ink(); borderInk(frame, v.border); frame.schedule("main", 0.2, 2.6, { conc: 1.2 }); frame.build();
    const cam = camPath([[0, { cx: 960, cy: 600, z: 2.2 }], [3.2, wide(v)]]);
    return { ink, shape, frame, cam };
  }, []);
  const draw = useCallback((ctx: CanvasRenderingContext2D, v: View) => {
    applyCam(ctx, v, film.cam(v.t));
    sheet(ctx, v);
    film.ink.draw(ctx, v.t);
    film.frame.draw(ctx, v.t);
    plateTitle(ctx, v, v.t, "一颗珍珠", "Pinctada margaritifera", 3.0);
    printVignette(ctx, v);
  }, [film]);
  return (
    <AbsoluteFill>
      <PlateCanvas draw={draw} />
      <EngravingCaptions captions={captionsOf("01")} />
    </AbsoluteFill>
  );
};
export default Shot;
```

## 风格规则 → 组件

### 刻线与上色

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 明暗全靠平行与交叉排线，没有灰色填充 | `B.hatch`（一族平行排线，`tone` 决定线宽、`thr` 以下不刻）、`B.engraveTone`（刻版三遍：`g`/`g2` 交叉/`g3` 暗部）、`engraveShape`（最常用，闭合形状一步生成轮廓 + 三遍排线） |
| 每根线入刀细、中段粗、收刀尖 | `B.stroke`（两头尖中间鼓的一条开放刻线）、`B.outline`（闭合轮廓，背光一侧加粗） |
| 排线顺着形体 | `B.contourHatch`（等距线，圆润物体）；`engraveShape` 的 `style: "contour"` |
| 明暗场 | `B.formTone`、`B.sphereTone`、`B.cylTone`、`B.linTone`、`B.blobTone`、`B.addT`/`B.maxT` 组合，光向 `B.LIGHT`（左上） |
| 刻版按顺序显现 | `ink.schedule(组, t0, t1, { conc })` 按加入顺序给一组线排时间，`scheduleBuild` 按刻版顺序给 `engraveShape` 的四组（轮廓→h1→h2→h3）自动排时间 |
| 印好后才手工刷上透明水彩 | `new Wash({ scale })`，`wash.add({ path/polys, color, alpha, origin, t0, dur, spill, lift, seed })`，在 `sheet` 之后、`ink.draw` 之前 `wash.draw(ctx, t)`：multiply 叠在纸上墨线下，带湿边水痕和回流 |

### 圆形放大图框和引线

| 风格规则 | 实现 |
|---|---|
| 圆形放大图框配引线和编号 | `RoundelSpec`（`from`/`to`/`ring`/`burn`/`travel`）、`roundelAt(spec, t)`、`drawRoundel(ctx, v, r, content)`（圆内按半径 500 局部坐标画 content，再刻双线圆）、`drawLeader(ctx, from, r, { wp, num, numP })`（黑点→拐点→圆框边的引线） |
| 引线避开主体部件 | `routeLeader(from, slot, 障碍多边形, v)`，useMemo 里算一次 |
| 相机跟圆框飞到槽位 | `rideWithRoundel(spec, t, start, frame, zStart?, settle?)` |
| 圆框下三行标注 | `roundelLabel(ctx, x, y, t, { name, latin, note, at })` |

### 版面文字

| 风格规则 | 实现 |
|---|---|
| 圆形放大图框配引线和编号（标题） | `plateTitle(ctx, v, t, 标题, 副题, p0)`：50px 字距 0.16，下接 24px 斜体副题，逐字刻出 |
| 老式博物图鉴的刻字感 | `engraveText`（罗马大写逐字从左向右露出）、`writeScript`（手写注释一笔从左写到右） |
| 定字号断行 | `wrapLines`（不缩字，中文按字、西文按词） |

### 纸、边框和转场

| 风格规则 | 实现 |
|---|---|
| 版画纸质感 | `sheet(ctx, v, tone?)`：`#f1e8d2` 纸色 + 纤维/帘纹/霉斑 + 版色 + 压印斜边 |
| 双线边框（本身也是刻出来的） | `borderInk(ink, rect, { gap? })`，作为墨线纳入 `ink.draw` |
| 印刷品暗角 | `printVignette(ctx, v, amt?)`，画在 draw 的最后，屏幕坐标 |
| 衬纸转场 | `drawTissue(ctx, v, p, lines, tt)`：衬纸从上落下盖住版面，上面刻字 |
| 铜版特写、刻刀 | `drawCopperScene(ctx, v, cam, { ink, tCut, guide, burin })`：铜面反光、凹槽、底稿、刻刀和铜屑；`guideOf(ink, 组)` 取底稿 |
| 揭版转场 | `drawPeel(ctx, v, u, { copper, paper, paperInk })`：u 0→1，纸从铜版斜着揭开 |

### 字幕

`EngravingCaptions`：底部居中毛边纸条，字最多两行，竖屏 ×1.25 放大、离底边 160px；纸条常驻，新句 0.4 秒从左写出。

## 主体怎么建（本画风无现成主体）

组件库不带现成主体，每支片子按题材用 `engraveShape` + `B.hatch` 拼：

1. 每个部件一个形状（`B.shape(svg路径, B.xf(x, y, s))` 或 `B.ellipse`），按"从前到后"建，前面部件作 `excl` 挡住后面部件的排线。
2. 每个部件沿自己的轴排线（`angle` 取部件方向），关节/重叠处用 `B.addT` 叠一块暗部。
3. 组名统一 `ol`（轮廓）/`h1`/`h2`/`h3`，第一条长线单独一组方便跟拍。
4. 上色区域另存 `{path, polys}` 交给 `Wash.add`。
5. 主体很重（几千条线），只在 `useMemo` 里建一次；缩小显示（圆框里）复用同一个 `Ink` 加 `wScale`，不要建两份。

参考 `demo/D1/subjects/bee.ts`（完整主体）、`details.ts`（圆框放大图另刻一份）、`scallop.ts`。

## 不要用 / 常见坑

- 不要用纯色 `fill` 代替排线表达明暗，大面积明暗必须靠 `B.hatch`/`engraveTone`/`engraveShape`，`Wash` 只负责颜色不负责明暗。
- 不要用 `Math.random`，改用 `B.RNG(seed)` / `B.noise1`/`noise2`（带种子）。
- 刻线几何只在 `useMemo` 里建一次并 `ink.build()`，draw 里只负责 `ink.draw`，不要在 draw 里重新排线。
- 圆框内容是**另刻一份**（局部半径 500 坐标），不是把主体缩小画进去；参考 D2 的 `buildDetail`。
- 不放声音组件。
