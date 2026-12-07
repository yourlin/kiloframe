---
name: one-line-kit
description: 「一笔画」组件库接口：一条路径（段表）、墨线、纸、镜头跟笔、笔影手影、写出来的字幕和片名。
---

# 一笔画组件库（one-line）

统一从 `../../kit/one-line` 导入。素材在 `public/one-line/`（mottle.png、fiber.png、tooth.png），舞台自动引用，不用自己写 `staticFile`。

## 1. 标准写法

```tsx
import React from "react";
import { CamKey, OneLineCaptions, OneLineStage, OneLineTitle, Seg, smooth, circle, useOneLine } from "../../kit/one-line";
import { captionsOf } from "../../slate/captions";

// 段表和镜头关键帧必须写在模块顶层（常量），路径只建一次
const SEGS: Seg[] = [
  { id: "seed", voice: "child", t: [0.6, 2.4], parts: [{ d: circle(0, 0, 18, 180) }], slowK: 3 },
  { id: "stem", voice: "adult", t: [2.4, 4.8], parts: [{ d: smooth([[18, 0], [30, -80], [10, -200]]) }], holds: [{ f: 0.999, t: 4.0, dur: 0.8, blot: false }] },
];
const CAM: CamKey[] = [
  { t: 0, x: 0, y: 0, z: 3.0, f: 0 },        // 微距对着笔要落下的地方
  { t: 2.6, x: 10, y: -80, z: 2.0, f: 0.7 }, // 跟笔
  { t: 6, x: 10, y: -100, z: 1.2, f: 0 },    // 拉远看整幅
];

export default function Shot01() {
  const ol = useOneLine(SEGS, CAM);          // 这一帧的路径、镜头、笔尖
  return (
    <>
      <OneLineStage ol={ol} />                {/* 纸 + 墨线 + 墨点 + 纸齿 + 暗角 + 笔影 */}
      <OneLineTitle text="一粒种子" from={3.2} to={5.4} x={0.94} y={0.16} />
      <OneLineCaptions captions={captionsOf("01")} />
    </>
  );
}
```

图层顺序固定：`OneLineStage`（它的 children 放手影等纸上方的东西）→ `OneLineTitle` → `OneLineCaptions`（最上）。

## 2. 路径：`Seg`（geom.ts）

坐标是**纸面单位**，y 向下；整片（或一镜）就是一个 `Seg[]`，按顺序连成一根线，段与段之间自动补一条切线连续的连接线（所以每段起点最好就落在上一段终点附近，或者落在最终大图里本来就该有线的地方）。

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | `string` | 段名 |
| `voice` | `VoiceName \| Voice` | 笔性，见第 3 节；默认 `"adult"` |
| `t` | `[number, number]` | 这段画的时间窗（秒，镜头时间轴 = 帧/fps + offset） |
| `parts` | `{ d: string; tf?: PartTf }[]` | SVG path 字符串（每个 d 只用一个 `M`），可带局部变换 `tf = {x, y, s, r(度), fx: -1 镜像}`；同段多个 part 之间也自动补连接线 |
| `marks` | `Mark[]` | 卡点：`{f, t}`（段内弧长比例 f 时到 t 秒）或 `{at:[x,y], n, r, t}`（第 n 次经过 at 附近时到 t 秒） |
| `holds` | `Hold[]` | 停笔：`{f, t, dur, blot?}`，在 f 处从 t 秒停 dur 秒；默认洇出泪滴墨点，`blot:false` 只停不洇 |
| `slowK` | `number` | 拐弯减速，默认 2.2；细节多的段 2.6～3.2，直线多的段 1～1.8 |
| `accent` | `{ f?: number }` | 这段从 f 处起 34 单位内渐变成强调色，下一段开头 30 单位内回到墨色。**全片只用一次** |

时间分配：段内每点的时间权重 = 弧长 × (1 + slowK·min(3.2·转角, 3))，再平滑（±14 点三角窗），所以急弯慢、直线快，速度不跳变。速度建议：走线 300～700 单位/秒，小细节 50～150 单位/秒；用 `段长 / (t1 - t0)` 估。

辅助函数：`buildPath(segs)`（一般不用直接调）、`headAt(P, t)` 笔尖下标、`posAt(P, h)` 纸面坐标、`segTime(P, id)`、`sampleD(d, tf)`。

## 3. 笔性 `VOICES`（theme.ts）

| 名字 | w（基宽，单位） | a（浓度） | 其他 |
|---|---|---|---|
| `child` | 2.4 | 0.82 | |
| `teen` | 2.5 | 0.88 | |
| `adult` | 2.9 | 0.96 | |
| `love` | 2.8 | 0.96 | |
| `old` | 2.7 | 0.93 | `tremble: 1, dry: 1`：颤抖和飞白沿段渐重，最后 20% 又收清楚 |
| `kid` | 2.0 | 0.76 | `wobble: 1`：低频歪扭（孩子的手） |

自定义：`voice: { w: 2.2, a: 0.9, tremble: 0.5 }`。相邻段的 w、a 在 ±60 单位内平滑过渡。线宽 = w × 笔压 (0.66 + 0.8·e^(−v/300)) × (1 ± 8% 噪声)，快细慢粗；速度 < 45 单位/秒的地方自动积墨。

## 4. 镜头：`CamKey`（camera.ts）

`{ t, x, y, z, r?, f }`：t 秒；(x, y) 构图中心（纸面单位）；z 缩放；r 转动（度，几度以内）；f 跟拍权重（0 = 纯构图，1 = 锁住笔尖）。关键帧之间 smoothstep 缓动，z 按对数插值。跟拍点 = 笔尖在 t−0.55～t+0.4 秒的高斯加权平均（延迟 + 预判）；笔尖超出画面中间 72%×66%（竖屏 64%×70%）时镜头被软推着走。

- 每纸面单位像素数 = 1.275 × z × (短边/1080)。整幅 800 单位高的画在 1080 高的横屏里要 z ≈ 0.66～0.75 才装得下；微距 z 4～4.5，跟笔 z 1.5～3。
- 线宽的缩放下限是 z = 1.53：拉远时线不会细成铅笔稿（屏幕上约 3～4 像素）。
- `fixedCam(x, y, z, W, H, r?)`：固定镜头，传给 `useOneLine(..., { cam })`。

## 5. `useOneLine(segs, camera, opts?)` → `ol`

| 选项 | 类型 | 说明 |
|---|---|---|
| `offset` | `number` | 镜头时间轴偏移（秒）。一条长线拆成几镜时，每镜用同一个段表、同一组关键帧，填自己在长线上的起点，前后镜就无缝接上 |
| `accent` | `RGB` | 强调色，默认 `ACCENT.red`；也有 `ACCENT.blue`、`ACCENT.gold` |
| `cam` | `Cam \| (t) => Cam` | 覆盖关键帧镜头 |
| `all` | `boolean` | 一次画出整条线（检查拉远揭示的整幅画） |
| `penDir` | `[x,y] \| (t)=>[x,y]` | 笔杆投影方向（屏幕上从笔尖指向手），默认右下 `[0.56, 0.83]`；交笔后换成左下 `[-0.42, 0.86]`，用 `turnDir(a, b, u)` 平滑转 |

`ol` 里有：`t`（秒）、`W`、`H`、`cam`、`M(x,y)`（纸面 → 屏幕）、`k`（像素/单位）、`tip`（笔尖屏幕坐标）、`head`、`P`（路径数据：`P.T[0]` 第一笔时刻、`P.T[P.N-1]` 最后一笔时刻）。

## 6. 组件

| 组件 | 参数 | 说明 |
|---|---|---|
| `OneLineStage` | `ol`；`pen?: boolean`（默认 true）；`lift?: number` 0～1 笔离纸的程度（默认落笔前 0.8 秒自动从高处落下）；`vignette?: number`（默认 0.13）；`children` | 整个画面：纸（云斑 1400 单位平铺、纤维 260/1100 单位、纸齿 90 单位只在近景出现）、墨线（晕边 22% + 主体 + 飞白笔毫 + 积墨）、停笔墨点、暗角、笔影（楔形 560k 长、15%）和接触墨点 |
| `HandShadow` | `x, y, size, angle, alpha, chub?` | 手的投影（屏幕像素），放进 `OneLineStage` 的 children。大人 `size ≈ 400·k/1.5`、孩子 `≈ 230·k/1.5`，`alpha` 0.12～0.13，孩子 `chub: 1` |
| `handBehindTip(ol, dir, dist, turn?)` | | 算出手影的 `x, y, angle`：在笔尖后方 dist 像素 |
| `OneLineTitle` | `text, sub?, from, to, x?, y?, align?, size?` | 片名，写在空白纸上：1.6 秒从左往右写出，副标 1.2 秒后淡入 0.6 秒，`to` 后 0.7 秒淡出。x、y 是画面比例，默认右上 (0.94, 0.15)；size 默认 84（1080 短边下像素）；墨色 60%，细体 |
| `OneLineCaptions` | `captions: {text, from, to}[]` | 字幕（秒，相对所在 Sequence；`captionsOf("01")` 直接传）。底部居中、无底框，墨色 84%，46 像素细体，纸色光晕；每句 0.2 秒 + 每字 17 毫秒（最多 0.85 秒）写出，停留 ≥ max(1.8 秒, 说话时长 + 0.6 秒)，下一句来了直接换字，最后一句 0.45 秒淡出 |

## 7. 画路径的小工具（shapes.ts）

| 函数 | 说明 |
|---|---|
| `smooth(pts)` | 过一串点的平滑曲线（含 M） |
| `smoothTail(pts)` | 同上但不带 M，接在别的路径字符串后面 |
| `circle(cx, cy, r, a0?, cw?)` | 从角度 a0（度，0 右 90 下，默认 180 左侧）起绕一整圈回到起点 |
| `lid(x0, x1, y, dip, n)` | 闭着的眼睑 ‿ 带 n 根短睫毛（最好认的眼睛） |
| `graphPath(values, {x0, width, y0, scale})` | 一组数变平滑曲线（值向上为正） |
| `heartbeat(x0, y0, width, beats, amp?)` | 心跳线 |
| `reverseC(d)` | 反转只含 M、C 的路径：原路"收线"回去（重描旧线不可见，只略加粗） |

## 8. 规范

- 段表和关键帧写在模块顶层；不要在组件里每帧新建数组（路径按数组身份缓存）。
- 一镜一个 `useOneLine`、一个 `OneLineStage`；不要叠两层舞台（会有两张纸）。
- 每个 path 只用一个 `M`：笔不离纸。要"跳"到别处，就让下一个 part 从远处开始，连接线会自动补上，并把这条连接线设计成画里本来该有的线。
