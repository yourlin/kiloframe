---
name: risograph-kit
description: Risograph 孔版印刷组件库（Remotion 版）的接口清单：RisoPrint 印刷画布、分版绘制函数、套色错位和上版、布景零件、标题和字幕。
---

# Risograph 组件库接口（`src/kit/risograph/`）

镜头里统一 `import { … } from "../../kit/risograph";`。所有尺寸单位都是画版像素（= 视频像素）；带"1080p"的数字在别的分辨率下乘 `u`（画面短边 / 1080，`draw` 回调里直接给）。

## 1. 一镜的标准写法

```tsx
import React from "react";
import { RisoPrint, DrawCtx, registration, plates, clear, rect, circle, over, bands, layer, captions, wipeTitle } from "../../kit/risograph";

const draw = ({ t, W, H, u }: DrawCtx) => {
  bands(0, H * 0.6, [[0, 0.7, 0], [0, 0.45, 0], [0, 0.26, 0], [0, 0.12, 0]]); // 版2 阶梯天空
  rect(0, H * 0.6, W, H * 0.4, [1, 0, 0]);                                     // 版1 实地地面
  over(() => circle(W * 0.7, H * 0.45, 260 * u, [0, 0, 1]));                    // 版3 圆叠印：压在地面上的部分变紫
  layer(() => { /* 主角：带纸白挖空描边 */ }, 5 * u);
  wipeTitle("标题", W / 2, H * 0.22, { t, at: 0.4, out: 3.5, size: 150 * u });
  captions(t, [{ text: "字幕一句", from: 0.5, to: 3 }]);                         // 字幕永远最后画
  return {
    off: registration(t, { shot: 3, kicks: [[0.4, 9]], scale: u }),            // 本镜固定错位 + 跳版
    ...plates(t, W, [{ plate: 2, at: 2.0 }]),                                   // 版3 在 2.0 s 滚筒刷入
  };
};
const Shot: React.FC = () => <RisoPrint draw={draw} sheet={3} />;
export default Shot;
```

- `draw` 每帧调用一次，**只能用 t 算画面**（不要在外面存状态、不要累加）。画之前画版已经清成纸白，变换已复位。
- 一镜只放一个 `<RisoPrint>`，它就是整幅画面（内部是一个 `ThreeCanvas`）。不要在上面再叠 HTML 文字：字要印在版上，才会跟着错位和起颗粒。

## 2. `<RisoPrint>`

| 参数 | 类型 | 说明 |
|---|---|---|
| `draw` | `(c: DrawCtx) => PrintOpts \| void` | 作画回调。`DrawCtx = { t, frame, fps, W, H, u }` |
| `inks` | `[RGB, RGB, RGB]` | 三版油墨（0..255）。默认 `INK_SETS.classic` = 蓝 `#0078BF` / 黄 `#FFE800` / 荧光粉 `#FF48B0` |
| `paper` | `RGB` | 纸色，默认 `PAPER` = `#F6F1E6` |
| `sheet` | `number` | 本镜纸张号：纸纹、墨色条纹、漏白点的随机种子。每镜给不同的数 |

`draw` 的返回值 `PrintOpts`（都可选）：

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `off` | `[number,number][]` | 0 | 三版错位 px，用 `registration()` 算 |
| `gate` / `sweep` | `[n,n,n]` | 全开 | 上版开关、刷墨推进到的 x，用 `plates()` 算 |
| `rot` | `[n,n,n]` | `[0, .0005, -.0004]` | 每版微旋转 rad |
| `period` | `number` | 7 | 网点周期（1080p px，自动乘 u） |
| `angles` | `[n,n,n]` | 15° / 0° / 75° | 网角（rad） |
| `grain` | `number` | 0.55 | 墨粒强度 |
| `boil` | `number` | 0.35 | 每印一张重掷的墨粒比例 |
| `seed` | `number` | `floor(t·12)` | 印张号（墨粒 12 fps 沸腾） |
| `sheet` | `number` | `sheet·3.7` | 同一镜里换纸（例如镜内硬切时） |
| `water` | `Water \| null` | null | 水面倒影：`{ y, b, amp, t, sep, refl }`，y/b 是水面上下边界 px，amp 摆幅（6），sep 倒影分版错位（0.3，停顿时到 1.7），refl 强度（0.6） |

## 3. 分版绘制（`plate.ts`）

颜色一律写浓度 `[版1, 版2, 版3]`，0..1。

| 函数 | 说明 |
|---|---|
| `g` | 当前画版的 `CanvasRenderingContext2D`，可直接 `g.beginPath()…`；颜色用 `inkA([b,y,p])` 转成字符串 |
| `clear(c?)` | 整版铺一种浓度并复位变换 |
| `over(fn)` | **叠印**：fn 里的绘制只往对应版加墨（`lighter`）。不包 over 的普通绘制 = **挖空** |
| `layer(fn, halo = 5)` | 角色层：fn 画完后先压一圈纸白挖空描边（halo px，12 个印）再盖上 |
| `cam(z, px, py, dx?, dy?)` | 以 (px,py) 为中心推拉 z 倍；画完 `g.setTransform(1,0,0,1,0,0)` 复位 |
| `rect / rrect / circle / ellipse / poly / blob / line / curve / ring` | 基本形。`blob(pts)` 是穿过各边中点的平滑闭合形，`curve(pts, w)` 是平滑开放线 |
| `limb(a, b, w, c, stripes?)` | 胶囊段（四肢）；`stripes = [A, B, 条宽, 偏移]` 画横条纹 |
| `ik(a, target, l1, l2, bend)` | 两骨 IK，返回 `[关节, 末端]` |
| `bands(y0, y1, cols, x0?, w?)` | 阶梯网点色带：从 y1 往上一层层铺 `cols` |
| `text(s, x, y, font, c, align?, base?, track?)` / `measure()` / `font(weight, px)` | 印在版上的字，字体固定 Noto Sans CJK SC |
| `S.mask` | 全局版遮罩：`S.mask = [1,0,0]` 时之后的 `ink()` 只剩版1（"逐版演示"、旧印张），用完改回 `[1,1,1]` |
| `W`, `H` | 画版宽高 |

## 4. 套色和上版（`registration.ts`）

- `registration(t, { shot, kicks?, drift?, scale? }) → Offsets`：`shot` 决定这一镜固定的那套错位（±1–3 px）；`kicks: [秒, 幅度px][]` 跳版，`e = exp(-11x)·cos(34x)`，约 0.25 s 衰减完，版1 只跳一半；`drift: { from, snap, dv? }` 从 from 慢慢漂开（smoothstep），snap 秒"咔"地套准（`exp(-16x)·cos(40x)` 回弹）；默认漂移量 `[[-6,5],[24,-13],[-22,15]]` px。`scale` 传 u。
- `plates(t, W, arrivals) → { gate, sweep }`：`arrivals: { plate: 0|1|2, at, dur = 0.55, sweep = true }[]`。at 之前这块版不印；at 起滚筒从左往右扫（easeInOutCubic），推进边缘有一道 22 px 宽、偏浓 45% 的墨带。没列出的版全程开着。

## 5. 布景零件（`scenery.ts`）

| 函数 | 说明 |
|---|---|
| `lamp(x, yb, h, on?, c?, s?)` | 弯头路灯；灯光是版2 70% 的叠印圆 |
| `skyline(horizon, cx, c, { step, hmin, hvar, par, seed })` | 方块天际线（视差 par，默认 .35） |
| `townPath(horizon, cx?, { par, seed, hmin, hmax })` | 远岸小镇剪影路径（坡顶、圆顶、尖塔、烟囱），只建路径，自己 `g.fill()`；可以在太阳里 `over()` 再填一次变紫 |
| `blossom(x, yb, sc, seed, crown?, trunk?)` | 开花的树：版3 实地树冠 + 紫斑 + 纸白小花 |
| `petals(t, { n, cx, c, seed, y0, h })` | 飘落的花瓣 / 纸屑（叠印） |
| `crosshair(x, y, s?, c?)` | 套准十字（片尾卡四角） |
| `paperSheet(x, y, w, h, rot, fn?, ww?, hh?)` | 一张纸：纸白 + 细边 + 缩进去的内容（拉远揭示"原来是一张印品"、纸堆） |
| `dotField(x0, y0, w, h, period, cov(x,y), c, angle?)` | 画得出来的大网点（推进到网点里、人群原来是点、数据点阵） |

## 6. 字（`type.ts`）

- `wipeTitle(s, x, y, { t, at, out?, size, weight = 900, c = [1,0,0], track, align, dur = 0.45 })`：滚筒刷出的标题，从左往右揭开（easeOutCubic），out 秒直接撤。
- `doubleHit(s, x, y, { size, a = [.85,0,0], b = [0,0,1], off = 10 })`：双版叠打，两版各印一次错开 off px，叠处是混色。
- `captions(t, caps, { c?, size?, y?, maxW? })`：字幕。纸白挖空条（6 px 圆角）常驻全镜、宽度取最长一句，只换字；字在版1、Noto Sans CJK SC 500、横屏 42 px（3.9% H），条中心在 92.6% H；竖屏字号 5% W、条在 78% H。`caps` 的格式和 `captionsOf()` 一样（`{ text, from, to }`，秒）。

## 7. 工具（`ease.ts`、`theme.ts`）

`clamp lerp seg ss eio eo ei back hash mulberry onTwos printSeed`；`INK`（8 种专色）、`INK_SETS`（classic / tealOrange / federal）、`PAPER`、`PRINT`（全部默认数字）。`onTwos(t)` 把时间量化到 12 fps：**角色表演用它，镜头运动不要用**。
