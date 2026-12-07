---
name: remotion-whiteboard
description: 「白板讲解」组件库接口：马克笔笔画和手绘图形、单线手写字、时间表（笔按时限写完）、2D 镜头、白板渲染、马克笔/板擦/磁铁道具、字幕。
---

# 白板讲解组件库（whiteboard）

做片时在 `src/kit/whiteboard/`，镜头里 `import { … } from "../../kit/whiteboard";`。素材在 `public/whiteboard/`（组件自己引用，不用管）。

## 1. 一个镜头的标准写法

```tsx
import React, { useMemo } from "react";
import { AbsoluteFill } from "remotion";
import { Camera, INK, Pen, Timeline, WhiteBoard, WhiteboardCaptions, buildBoard, circle, ghostMarks, line, text } from "../../kit/whiteboard";
import { captionsOf } from "../../slate/captions";

export default function S01() {
  const board = useMemo(() => buildBoard(() => {          // 只建一次；buildBoard 会重置笔画种子
    const tl = new Timeline();
    const K = new Pen("k", INK.black);                     // 一支笔一个 id，颜色就是墨色
    const O = new Pen("o", INK.orange, { park: [2350, 1150] });
    tl.draw(K, text("光为什么会弯", 960, 420, { h: 110, align: "center" }), 0.3, { by: 2.4 });   // 2.4 秒前写完
    tl.draw(O, circle(960, 640, 160, { w: 10 }), 2.0, { by: 3.0 });
    const cam = new Camera([[0, 960, 540, 1.05], [4, 960, 560, 1, 0, "l"]]);
    return { tl, cam, ghosts: ghostMarks([-400, -300, 2800, 1700], 8) };
  }), []);
  return (
    <AbsoluteFill>
      <WhiteBoard board={board} />
      <WhiteboardCaptions captions={captionsOf("01")} />
    </AbsoluteFill>
  );
}
```

- **世界坐标**：缩放 1 时 1 单位 = 1080p 画面的 1 像素（竖屏 1080×1920 时也是：短边 1080 单位）。镜头 `[秒, x, y, 缩放]` 的 x、y 是画面中心对着的世界点。
- 时间都是**秒**，相对这一镜开头（`WhiteBoard` 的 `offset` 可以让一镜从共用时间表的某一秒开始）。
- 所有东西都在 `buildBoard` 里排好，画面由 `useCurrentFrame()` 换算的 t 决定。不要在渲染时改时间表。

## 2. 笔画和图形（stroke.ts）

所有图形返回 `Stroke` 或 `Stroke[]`，可以随意嵌套成数组交给 `tl.draw`。公共参数 `StrokeOpts`：

| 参数 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `w` | number | 9 | 笔宽（单位）。画图 6～11，写字约字高 13% |
| `color` | string | 笔色 | 只给这一笔换色（单色变体里给唯一的强调元素用） |
| `jitter` | number | 1 | 手抖强度（1 = ±2.6 单位，波长 `wav` 默认 220） |
| `over` | number | — | 结尾过冲长度，带小勾（下划线、强调线用 12～14） |
| `alpha` | number | 0.94 | 墨水不透明度 |
| `clip` | `[x,y,w,h,r]` | — | 只在这个圆角矩形里显示（手机屏幕里的地图） |

| 函数 | 说明 |
|---|---|
| `line(x0,y0,x1,y1,{bow})` | 一笔直线，中段略弯（`bow` 长度比例，默认 0.012；刻度、尺子用 0～0.003） |
| `poly(pts)` / `curve(pts)` | 折线 / 过控制点的平滑曲线（一笔）。`pts: [x,y][]` |
| `arc(cx,cy,r,a0,a1,{ry})` | 弧（弧度，顺时针为正），`ry` 画椭圆 |
| `circle(cx,cy,r,{ry,a0,lap,dir})` | 手画圆：从 `a0`（默认 −2.2）起笔，多转 `lap`（默认 0.22）——永远不正好闭合 |
| `rect(x,y,w,h,{over})` | 四笔矩形，拐角出头 `over`（默认 6） |
| `roundRect(x,y,w,h,r)` | 圆角矩形，一笔画完 |
| `arrow(x0,y0,x1,y1,{curve,head})` | 箭头：杆一笔 + 两笔箭头（`curve` 给一个控制点就是弯箭头，`head` 默认 34） |
| `dashed(pts,{dash,gap})` | 虚线，每段一笔（默认 40 / 26），每段最短用时只有 0.02 秒 |
| `hatch(polygon,{angle,spacing})` | 之字形排线涂满一块（默认宽 6、不透明 0.55、间距 26） |
| `zigzag(x,y,w,h,n)` | 盖住一个框的来回路径，给板擦用 |
| `handSpeed(u)` | 手速曲线 `u − sin(2πu)/2π × 0.8` |

## 3. 手写字（text.ts）

`text(str, x, y, opts): TextStrokes`——x、y 是**基线**上的点，`align: "left" | "center" | "right"`。

| 参数 | 默认 | 说明 |
|---|---|---|
| `h` | 60 | 字高（大写字母高度）。标题 120～200，标签 30～70 |
| `w` | max(5, h×0.13) | 笔宽 |
| `color` | 笔色 | |
| `spacing` / `slant` | 1 / 0 | 字距倍数 / 斜度 |
| `weight` | 300 | 中文字重 |

- 英文、数字、符号：单线手写字形，**按笔顺一笔一笔写**，每个字 ±2° 旋转、±3.5% 基线和大小抖动。补了 μ ≈ → ← × ÷ − ✓ ² ³ ↑ ↓ ° ± % 和句点。
- 中文：思源黑体，每个字按"上中下三行、每行从左到右"三笔扫出来（笔尖跟着走），带低频扭曲和加大的字间抖动；中文字号 = h × 1.3（和同字高的英文一样大）；中文标点一笔。
- 返回值带 `.width`（总宽）和 `.x0`（左端）；只量宽度用 `textWidth(str, {h})`。

## 4. 时间表（timeline.ts）

- `new Pen(id, color, { park?, len? })`：一支悬空的马克笔。`park` 是不画时的停靠点（**屏幕坐标，按 1920×1080 写**，放在画面外：默认 `[2250, 1300]` 右下角外）。几支笔的停靠点错开。
- `tl.draw(pen, shapes, t, { by?, speed?, minGap?, maxGap?, color? }) → 结束秒数`
  - 给 `by`：这些笔画必须在 `by` 秒写完，引擎按窗口解出手速；笔画间的抬笔最多占窗口 35%。**写字一律给 by**，挂在旁白说出这个词的时刻（`wordsOf`）。
  - 不给 `by`：按手速 1500 单位/秒（写字 ×0.8），每笔最短 0.09 秒（短笔 0.05、虚线 0.02）。
  - 同一支笔正在画时会顺延到它空下来——这会让后面越拖越晚。重叠的任务交给另一支笔。
- `tl.erase(path, t, dur, { width=150, strength=0.9 })`：板擦沿路径匀速擦，留下 10% 旧痕。只擦掉**之前**画的墨；之后画的不受影响。
- `penPose(pen, t, toWorld)`：笔的姿态（`WhiteBoard` 自动调用）。间隔 < 0.75 秒抬笔跳过去，更长就 0.38 秒飞去停靠点、下一笔前 0.42 秒飞回。

## 5. 白板（board.ts、WhiteBoard.tsx）

- `buildBoard(() => ({ tl, cam, ghosts?, W?, H? })) → BoardSpec`：放在 `useMemo(…, [])` 里。白板默认 8000 × 4500 单位，`W`/`H` 改大小（镜头拉出白板时才看得到边）。
- `ghostMarks([x,y,w,h], n=46, seed=99, words?)`：旧痕（5～10% 不透明，灰或浅蓝的旧字、圈、箭头、线）。一屏（1920×1080 单位）里放 5～8 个就够；`words` 自己编和题材无关的课堂残迹。
- `rideKeys(strokes, t0, t1, z, { step=0.25, dx, dy })`：沿正在画的笔尖生成镜头键（"笔领着镜头走"），展开进 `Camera` 的键表。
- `<WhiteBoard board objects? overlay? offset? hidePens? eraserLabel? />`：画墙、白板（渐变 + 划痕贴图）、旧痕、墨水层（正片叠底，干笔纹理随缩放淡出，镜头缩放 < 0.3 时没有）、窗光反光带（0.35 倍速度跟镜头漂，10～16% 白）、`objects`（磁铁）、板擦、马克笔、`overlay`。缩放 < 0.5 时画铝框、笔槽和墙上投影。
  - `objects={(v) => …}`、`overlay={(v) => …}` 拿到 `BoardView`：`v.t` 秒、`v.s(x, y)` 世界→屏幕、`v.px` 世界 1 单位等于几像素、`v.W`/`v.H`。

## 6. 镜头（camera.ts）

`new Camera([[秒, x, y, 缩放, 滚转?, 缓动?], …])`。缓动写在**到达**的那个键上：`io` 五次平滑（默认）、`i` 渐入、`o` 渐出、`l` 匀速、`s` 平滑、`h` 停到下一键再切（甩镜用）。缩放按对数插值，位置按 1/z 加权（推拉像移动机位）。`toScreen`、`toWorld`、`camTransform`、`viewScale` 一般用不到。

## 7. 道具（props.tsx）

在 `objects` 里用，坐标是世界坐标：

- `<PinMagnet v x y lift? rot? size=150 color opacity id />`：地图钉磁铁（x, y 是钉尖），亮面渐变 + 白点 + 高光 + 软投影。
- `<DiscMagnet v x y lift? r=46 color opacity id />`：圆磁铁。
- `magnetAt(keys, t)`：`keys: [秒, x, y, lift?, rot?][]`，键之间 smoothstep，移动时自动抬起 0.25。`dropKeys(t0, x, y)`：t0 前 0.3 秒从抬起 1 落下。`sinkAt(t, t0, dur=0.8)` → `{rot, dy, fade}`：倾斜 0.5 弧度、下沉 40、淡出。
- 同一画面多个磁铁时各给不同的 `id`（滤镜和渐变的 id）。
- `Marker`、`EraserProp` 由 `WhiteBoard` 自动画，不用手动放。

## 8. 字幕（Captions.tsx）

`<WhiteboardCaptions captions={captionsOf("NN")} accent? ink? />`：底部米白圆角标签（90% 不透明）常驻，思源黑体 44 px（按短边 1080 换算）、深色字，左下一小段强调色马克笔短划；放不下先缩到 34 px，再两行。每句至少停 max(1.8 秒, 说话时长 + 0.6 秒)。

## 9. 常量（theme.ts）

`INK`（black `#23262c`、blue `#2a5cb3`、orange `#d97757`、red、green、navy、teal、purple），`INK_SETS`（classic / nature / night 三色组），`BOARD`（白板、墙、旧痕、字幕底色），`FONT.cjk`，`CAPTION_SAFE = 0.12`。随机数：`mulberry(seed)`、`hash`、`vnoise`。

## 字形许可

`glyphs.ts` 的单线字形来自 EMS Tech（SIL Open Font License 1.1，Architects Daughter 的单线版；Kimberly Geswein 设计，Sheldon B. Michaels 单线化，Windell H. Oskay 转换）。
