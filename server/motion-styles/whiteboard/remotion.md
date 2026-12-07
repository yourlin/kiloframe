# 白板讲解 · Remotion 实现层

这是本画风在 Remotion 里的实现层。风格规则以 SKILL.md 为准，这里只说明怎么用组件库做出来。

## 位置与导入

- 组件库位置：`src/kit/whiteboard/`。
- 镜头里这样导入：`import { … } from "../../kit/whiteboard";`
- 素材在 `public/whiteboard/`，由组件自己引用，不用手动处理。
- 字幕数据：`import { captionsOf } from "../../slate/captions";`

## 每镜怎么拼（标准写法）

```tsx
import React, { useMemo } from "react";
import { AbsoluteFill } from "remotion";
import { Camera, INK, Pen, Timeline, WhiteBoard, WhiteboardCaptions, buildBoard, circle, ghostMarks, line, text } from "../../kit/whiteboard";
import { captionsOf } from "../../slate/captions";

export default function S01() {
  const board = useMemo(() => buildBoard(() => {
    const tl = new Timeline();
    const K = new Pen("k", INK.black);
    const O = new Pen("o", INK.orange, { park: [2350, 1150] });
    tl.draw(K, text("光为什么会弯", 960, 420, { h: 110, align: "center" }), 0.3, { by: 2.4 });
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

- 所有内容都在 `buildBoard` 里排好，并放进 `useMemo(…, [])`。`buildBoard` 会重置笔画种子。不要在渲染时修改时间表。
- 时间单位一律是秒，从这一镜开头算起。几个镜头共用一张时间表时，用 `WhiteBoard` 的 `offset` 指定从第几秒开始，这样能做到「下一镜开头 = 上一镜结尾，墨迹接得上」。
- 世界坐标：缩放为 1 时，1 单位 = 1080p 画面的 1 像素。竖屏同样按短边 1080 计。

## 风格规则 → 组件对应

| 风格规则（SKILL.md） | 实现 |
|---|---|
| 暖白渐变白板、2～3% 擦痕、正片叠底墨水、干笔颗粒随缩放淡出、0.35 倍窗光带、缩放 < 0.5 时出现铝框/笔槽/墙 | `<WhiteBoard board />` 自动完成。白板大小用 `buildBoard` 返回的 `W`/`H` 调整，默认 8000×4500 |
| 旧痕 5～10%，一屏 5～8 个，残迹词与题材无关 | `ghostMarks([x,y,w,h], n=46, seed=99, words?)`，放进返回值的 `ghosts`；`words` 自己编 |
| 最多三支笔，含义固定 | `new Pen(id, color, { park? })`，颜色取自 `INK`；三色组在 `INK_SETS`（classic / nature / night） |
| 单色变体里唯一的强调元素 | 用深色笔画，只给该笔画传 `color` |
| 每笔手速慢-快-慢 | `handSpeed(u)`，由时间表自动套用 |
| 词说到哪字写到哪 | `tl.draw(pen, shapes, t, { by })`，`by` 设为旁白说出该词的时刻（`wordsOf`）。**写字一律给 `by`** |
| 无时限时 1500 单位/秒、写字 ×0.8、每笔最短 0.09/0.05/0.02 秒 | `tl.draw` 不给 `by` 时的默认行为 |
| 抬笔最多占 35%；间隔 > 0.75 秒时 0.38 秒飞去停靠、提前 0.42 秒飞回 | `penPose` 自动处理；停靠点用 `park` 设置（屏幕坐标，按 1920×1080 写，默认 `[2250, 1300]`），几支笔要错开 |
| 一支笔过载会越拖越晚 | 同一支笔会顺延到空闲后才画；重叠的任务新建另一支 `Pen` |
| 直线中段弯 1.2%，尺子 0～0.3% | `line(x0,y0,x1,y1,{ bow })`，默认 0.012，尺子用 0～0.003 |
| 手抖 ±2.6、波长 220；笔宽 6～11，默认 9；墨水 0.94 | `StrokeOpts` 的 `jitter`、`wav`、`w`、`alpha` |
| 圆从左上起笔、多转 22% | `circle(cx,cy,r,{ a0=-2.2, lap=0.22, ry, dir })` |
| 圈出答案画两圈 | 两次 `circle`，`a0` 错开，用强调笔 |
| 四笔矩形，拐角出头 6 | `rect(x,y,w,h,{ over=6 })`；一笔圆角框用 `roundRect` |
| 箭头杆一笔加两笔头，头长 34，可弯 | `arrow(x0,y0,x1,y1,{ curve, head=34 })` |
| 虚线 40/26，每段一笔 | `dashed(pts,{ dash, gap })` |
| 排线涂色：宽 6、不透明度 0.55、间距 26 | `hatch(polygon,{ angle, spacing })` |
| 下划线过冲 12～14 带小勾 | 笔画参数 `over: 12～14` |
| 折线 / 平滑曲线 / 弧 | `poly`、`curve`、`arc` |
| 墨迹只在屏幕框内显示 | `StrokeOpts.clip: [x,y,w,h,r]` |
| 英文按笔顺手写、±2°/±3.5% 抖动；中文思源黑体三行扫笔、字号 ×1.3、字重 300 | `text(str, x, y, { h, w, align, spacing, slant, weight })`，x、y 是基线上的点；返回值带 `.width`、`.x0`；只量宽度用 `textWidth` |
| 标题字高 120～200，标签 30～70，笔宽为字高 13% 且不小于 5 | `text` 的 `h`；`w` 默认 max(5, h×0.13) |
| 镜头：位置、对数缩放、1/z 加权、滚转 ≤ 0.01 | `new Camera([[秒, x, y, 缩放, 滚转?, 缓动?], …])`，x、y 是画面中心对准的世界点 |
| 缓动 | 写在**到达**的那个键上：`io` 五次平滑（默认）、`i` 渐入、`o` 渐出、`l` 匀速、`s` 平滑、`h` 停住到下一键再走（甩镜用） |
| 笔领着镜头走 | `rideKeys(strokes, t0, t1, z, { step=0.25, dx, dy })`，展开进 `Camera` 的键表 |
| 板擦匀速擦、宽 150、强度 90%、只擦之前的墨、前后 0.45 秒飞进飞出 | `tl.erase(path, t, dur, { width=150, strength=0.9 })`；盖住一个框用 `zigzag(x,y,w,h,n)` 生成路径；板擦标签用 `WhiteBoard` 的 `eraserLabel` |
| 磁铁落下 0.3 秒、滑动时抬起 25%、下沉 0.8 秒（倾斜 0.5、下降 40、淡出） | 在 `objects={(v) => …}` 里放 `<PinMagnet v x y lift rot size=150 color opacity id />` 或 `<DiscMagnet v x y lift r=46 color opacity id />`；用 `magnetAt(keys, t)`、`dropKeys(t0, x, y)`、`sinkAt(t, t0, 0.8)` 计算姿态。同一画面有多个磁铁时，`id` 各不相同 |
| 马克笔、板擦实物 | `Marker`、`EraserProp` 由 `WhiteBoard` 自动绘制。不要手动放；只有特殊需要时才用 `hidePens` |
| 额外叠加（世界→屏幕） | `overlay={(v) => …}`，可用 `v.t`、`v.s(x,y)`、`v.px`、`v.W`、`v.H` |
| 字幕：底部 12%、米白 90%、思源黑体 500 / 44 px、左下强调短划、放不下先缩到 34 px 再折两行、停留 ≥ max(1.8, 说话时长 + 0.6) | `<WhiteboardCaptions captions={captionsOf("NN")} accent? ink? />`；安全区常量为 `CAPTION_SAFE = 0.12` |
| 色值常量 | `theme.ts` 中的 `INK`、`INK_SETS`、`BOARD`（白板、墙、旧痕、字幕底）、`FONT.cjk`；随机数用 `mulberry(seed)`、`hash`、`vnoise` |

## 跨镜转场

- 画风是一镜到底，kit.json `transitions.default` = `cut`：平台默认硬切，相邻镜头靠**同一块白板**接续（共用 `buildBoard` 结果、`Camera` 键表首尾相接、`offset` 接上时间），切点上画面不变。
- 实在要换到白板另一处、镜头接不上时，分镜可写 `transition: "panLine"`：平台在 Root 的 `TransitionSeries` 里插入甩镜（上一镜向左滑出、下一镜从右滑入，两镜都不透明，15 帧）。没有别的转场。
- 转场期间上一镜**停在最后一帧**、下一镜从第 0 帧开始播：镜头组件不要在结尾淡出、在开头淡入；下一镜开头约 0.4 秒会被甩镜盖住，这段里不写关键字。
- `WhiteboardCaptions` 在最后一句说完 0.6 秒后自己消失。

## 不要用

- 不要在镜头里自己写 `TransitionSeries` 或任何淡入淡出（`fade`、`wipe`、对整块文字做 `interpolate` 透明度或位移）。文字只能经 `tl.draw` 逐笔写出。跨镜转场只由平台按分镜 `transition` 插入。
- 不要用 `<Img>`、`<Video>` 等贴图片、照片、图标，也不要用带填充色块的 `div` 或卡片。
- 不要用 CSS 的 `blur`、`drop-shadow` 辉光或暗角遮罩来做光效。窗光由 `WhiteBoard` 统一处理。
- 不要手动绘制 `Marker`、`EraserProp`。
- 不要用 `<Sequence>` 硬切同一块白板。共用白板时用 `offset` 接续。

## 示范镜头

- 标准写法见组件库文档第 1 节（上方的 S01 示例）。
- 旧示范片的故事、角色和专用道具摆放（手机里的地图、卫星）已排除，不作为模板。

## 字形许可

`glyphs.ts` 的单线字形来自 EMS Tech，采用 SIL Open Font License 1.1。它是 Architects Daughter 的单线版：Kimberly Geswein 设计，Sheldon B. Michaels 单线化，Windell H. Oskay 转换。
