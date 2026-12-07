# Risograph 孔版印刷 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/risograph/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图（`demo/D1/` 带 `rider.ts`/`shots.ts`/`world.ts` 拆出的角色和世界数据，是拆分长镜头的范例写法，不是通用结构）。

## 单位和一镜的标准写法

所有尺寸单位都是画版像素（= 视频像素）；带"1080p"的数字在别的分辨率下乘 `u`（画面短边 / 1080，`draw` 回调里直接给）。

- 一镜只放一个 `<RisoPrint draw={...} sheet={...} />`，它就是整幅画面（内部是 `ThreeCanvas`）。**不要在上面再叠 HTML 文字**：字必须印在版上（用 `text`/`wipeTitle`/`captions`），才会跟着错位和起颗粒。
- `draw({ t, frame, fps, W, H, u }) => PrintOpts | void` 每帧调用一次，**只能用 t 算画面**，不要在外面存状态、不要累加；画之前画版已清成纸白，变换已复位。
- **不放任何声音组件。**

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

## 风格规则 → 组件

### 专色叠印

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 两三种专色，叠印出第三种颜色 | `<RisoPrint inks={...}>`（默认 `INK_SETS.classic` = 蓝/黄/荧光粉），颜色一律写浓度 `[版1, 版2, 版3]` 0..1 |
| 平面色块无描边，叠处混色 | `over(fn)`：fn 里的绘制只往对应版加墨（`lighter`）；不包 `over` 的普通绘制 = **挖空**（在其他版上留纸白） |
| 角色层挖空描边 | `layer(fn, halo=5)`：fn 画完先压一圈纸白挖空描边再盖上 |
| 双版叠打标题 | `doubleHit(s, x, y, { size, a, b, off })`：两版各印一次，错开 `off` px，叠处混色 |
| 阶梯网点色带（代替渐变） | `bands(y0, y1, cols, x0?, w?)`：从 y1 往上一层层铺 |
| 大面积网点 | `dotField(x0, y0, w, h, period, cov(x,y), c, angle?)` |

### 各版错开、套色不准

| 风格规则 | 实现 |
|---|---|
| 各版错开几像素，边缘露纸或带色边 | `registration(t, { shot, kicks?, drift?, scale })`：`shot` 决定本镜固定错位（±1~3px）；`kicks:[秒,幅度px][]` 跳版（约 0.25s 衰减）；`drift:{from,snap,dv?}` 慢慢漂移再"咔"地套准 |
| 每到转折处，画面新加一块色版 | `plates(t, W, arrivals)`：`arrivals:{plate,at,dur?,sweep?}[]`，at 起滚筒从左往右扫刷入，推进边缘带一道偏浓墨带；没列出的版全程开着 |
| 网点颗粒、每张纸不同 | `<RisoPrint sheet={...}>` 每镜给不同的数（纸纹/墨色条纹/漏白点随机种子）；`PrintOpts` 里的 `grain`（墨粒强度）、`boil`（每印一张重掷的墨粒比例）、`seed`（印张号） |
| 水面倒影（专色版印品常见构图） | `PrintOpts.water: { y, b, amp, t, sep, refl }` |

### 分版绘制基本形

| 风格规则 | 实现 |
|---|---|
| 平涂形状 | `rect`/`rrect`/`circle`/`ellipse`/`poly`/`blob(pts)`（过各边中点的平滑闭合形）/`line`/`curve(pts,w)`（平滑开放线）/`ring` |
| 四肢、关节 | `limb(a,b,w,c,stripes?)`（胶囊段，`stripes` 画横条纹）、`ik(a,target,l1,l2,bend)`（两骨 IK） |
| 推拉镜头 | `cam(z, px, py, dx?, dy?)`：以 (px,py) 为中心推拉 z 倍，画完自动复位变换 |
| 逐版演示（旧印张、单版展示） | `S.mask = [1,0,0]` 之后 `ink()` 只剩版1，用完改回 `[1,1,1]` |

### 布景

| 风格规则 | 实现 |
|---|---|
| 街景、远岸小镇、天际线 | `lamp`（弯头路灯，灯光是叠印圆）、`skyline`（方块天际线，有视差）、`townPath`（小镇剪影路径，只建路径自己 fill） |
| 自然元素 | `blossom`（开花树：实地树冠+紫斑+纸白小花）、`petals`（飘落花瓣/纸屑，叠印） |
| "原来是一张印品"的揭示 | `paperSheet(x,y,w,h,rot,fn?,ww?,hh?)`：一张纸带纸白边框，内容缩进去画，适合拉远揭示 |
| 片尾套准标记 | `crosshair(x,y,s?,c?)` |

### 文字

| 风格规则 | 实现 |
|---|---|
| 字必须印在版上 | `text(s,x,y,font,c,align?,base?,track?)`（固定 Noto Sans CJK SC）、`font(weight,px)`、`measure()` |
| 标题滚筒刷出 | `wipeTitle(s,x,y,{t,at,out?,size,weight?,c?,track?,align?,dur?})`：从左往右揭开，`out` 秒直接撤 |
| 字幕 | `captions(t, caps, { c?, size?, y?, maxW? })`：纸白挖空条常驻全镜只换字，`caps` 格式和 `captionsOf()` 一样 |

## 时间和缓动

`clamp lerp seg ss eio eo ei back hash mulberry printSeed`；`onTwos(t)` 把时间量化到 12 fps——**角色表演用它，镜头运动（`cam`、`registration`）不要用**。

## 不要用 / 常见坑

- 不要在 `<RisoPrint>` 上叠 HTML 文字层，所有文字必须走 `text`/`wipeTitle`/`captions` 印在版上。
- `draw` 回调里不要保存跨帧状态，一切只用 `t` 现算；外部数据（世界/角色姿态）如果要跨文件复用，参考 `demo/D1/{rider.ts,shots.ts,world.ts}` 的拆法，但仍是每帧用 `t` 查值，不是累加状态。
- 没有 `over()` 包裹的绘制会在其它版上挖空，叠印效果必须显式包 `over(fn)`。
- 不放声音组件。
