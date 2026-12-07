---
name: remotion-backrooms
description: 「后室 / 新怪谈」Remotion 组件库接口：useTape 编译镜头脚本（空间布局、手持镜头、磁带事件、OSD），TapeShot 画出 4:3 家用摄像机画面（3D 办公空间 + 景深 + 泛光 + VHS），Captions608 闭路字幕。写镜头前读完。
---

# 后室 / 新怪谈 组件库（backrooms）

做片时在 `src/kit/backrooms/`，镜头里 `import { … } from "../../kit/backrooms";`。示范镜头在 `demo/D1～D3/index.tsx`。

本库遵守 Remotion 规范：画面只由 `useCurrentFrame()` 决定（随机数都带种子），3D 只在 `TapeCanvas` 的一个 `<ThreeCanvas>` 里，不用 `useFrame`、CSS 动画、`Math.random`。

## 1. 一个镜头的标准写法

```tsx
import React from "react";
import { CamScript, LayoutOpts, NoticeText, TapeShot, Captions608, useTape } from "../../kit/backrooms";
import { captionsOf } from "../../slate/captions";

// 布局、镜头脚本、告示内容写成组件外的常量（每帧不重建）
const RULES: NoticeText = { header: "访客须知", form: "表 V-03（第 2 版）", title: ["闭馆后", "参观守则"], sub: "请在进入展厅前读完。",
  rules: ["展厅里的灯整夜不关。", "请勿与展品对视超过三秒。", "第三展厅不存在。"], footer: ["祝您参观愉快。", "馆方"] };
const LAYOUT: LayoutOpts = { seed: 7, notices: [{ id: "n1", side: "west", at: -3, text: RULES, board: true }] };
const PI = Math.PI;
const CAM: CamScript = {
  pos: [[0, [0.1, 0]], [2, [0.1, 0]], [6, [0.1, -5]]],          // [秒, [x, z]]，-z 往北
  yaw: [[0, 0], [6, 0]],                                          // 0 朝北，+π/2 朝西，−π/2 朝东
  pitch: [[0, -0.05], [6, -0.05]],
  focus: [[0, 0.4], [0.6, 3], [1.0, 2.2], [6, 2.2]],              // 找焦：虚 → 实
};

const S01: React.FC = () => {
  const tape = useTape({
    venue: "office", layout: LAYOUT, cam: CAM,
    events: { rollIn: 0.2, flicks: [4.0, 4.5, 5.0] },
    osd: { clock: "PM 11:58", date: "SEP.27.1996", battery: 3 },
  });
  return (
    <TapeShot tape={tape}>
      <Captions608 frame={tape.frame} captions={captionsOf("01").map((c) => ({ ...c, operator: false }))} />
    </TapeShot>
  );
};
export default S01;
```

**图层固定**：`TapeShot` 自己画黑底、磁带画布和 OSD；字幕作为 children 放进去（永远最上层）。不要在磁带画面上叠别的 HTML 文字——画面里的字要么是 OSD，要么印在 3D 空间里的告示上。

## 2. `useTape(script: TapeScript): Tape`

| 字段 | 类型 | 说明 |
|---|---|---|
| `venue` | `"office" \| "pool" \| "school" \| "hospital" \| Venue` | 场所材质，默认 `office`（芥末黄墙纸、芥末棕地毯）|
| `layout` | `LayoutOpts` | 空间布局（第 3 节）|
| `cam` | `CamScript` | 手持镜头脚本（第 4 节）|
| `events` | `TapeEvents` | 磁带事件（第 5 节）|
| `door` | `[秒, 0～1][]` | 侧走廊尽头的门打开程度，内部再套 smoothstep；原片 1.3 秒：`[[t, 0], [t + 1.3, 1]]` |
| `signal` | `[秒, 0～1][]` | 信号灯牌亮度，默认常亮 |
| `figure` | `{ x: number; z: number; on: [number, number]; wave?: number; tilt?: number }` | 远处的剪影：位置（米）、出现区间（秒）、抬手 0～1（默认 1，挥手一周 3.6 s）、歪头（弧度，默认 0.28）|
| `lightK` | `(L: Light, t: number) => number` | 每盏灯的额外倍数：返回 0 = 灭。`L.x`、`L.z` 是灯的位置 |
| `decay` | `number` | 衰败程度 0～1，默认 1（水渍、烟黄、翘边、黄板、缺板）|
| `osd` | 见下 | |
| `look` | `VhsLook` | `{ bloom?: number（默认 0.8）; exposure?: number（默认 1.0）; raw?: boolean; vhs?: {...} }` |

`osd`：`clock?: string | [秒, string][]`（阶梯，例 `"PM 11:58"`）、`date?: string`（例 `"SEP.27.1996"`）、`battery?: number | [秒, number][]`（0～3 格，≤1 自动闪）、`batteryBlink?: boolean`、`counter?: string | [秒, string][]`（左下磁带计数）、`title?: { lines: string[]; from: number; to: number; cps?: number }`（字幕机片名，逐字 `cps` 字/秒，默认 16；中文建议 8）。点阵字有大写字母、数字和 `: . - / ( ) % ! ? , + # ×`，中文自动栅格化成 12×12 点阵。

返回的 `tape.frame`（`TapeFrame`）是磁带画面在屏幕上的位置 `rect` 和字幕锚点，传给 `Captions608`。

## 3. 空间布局 `LayoutOpts`

坐标：米；x 东、z 南（-z = 北 = 主走廊方向）；起点 (0.05, 0)，吊顶 2.7 m。主走廊 x ∈ [−1.6, 1.8]（中线 0.1），从 z = 3.2 往北 `length` 米，两侧墙段随机断开，透过缺口看到程序化的无尽格子间。灯每 2.4 m 一盏，排在 x = 0.1 + 2.4i、z = 1.8 + 2.4j。

| 字段 | 类型 | 说明 |
|---|---|---|
| `seed` | `number` | 换种子 = 换一片格子间 |
| `length` | `number` | 主走廊长度，默认 140 |
| `side` | `{ z: number; dir?: "east" \| "west"; length?: number; sign?: string; signal?: "red" \| "green" \| "amber"; room?: boolean }` | 在主走廊 z 处拐出的侧走廊（z 自动对齐到灯排，例 −22.2），尽头一扇门 + 信号灯牌（`sign` 例 `"EXIT"`、`"出口"`），门后一间 3.2 m 深的小房间。门前两盏灯灭着，信号色在暗处发光 |
| `deadZone` | `{ near: number; far: number }` | 主走廊里一段灭灯区（例 near −44、far −70），far 之后只剩微光：剪影放在这里 |
| `fill` | `number` | 格子间墙段密度，默认 0.21 |
| `notices` | `NoticeSpec[]` | 墙上的告示 |
| `backWall` | `boolean` | 起点身后（z = 3.2）的墙，默认有 |

`NoticeSpec`：`{ id: string; side: "west" | "east" | "room"; at: number; y?: number; board?: boolean; tilt?: number; text: NoticeText; age?: number }`。`west` 贴在 x = −1.52 的墙面（朝东），`east` 贴在 x = 1.72（朝西），`at` 是 z；`room` 贴在门后房间正对门的墙上，`at` 是相对门中线的偏移。告示处的墙自动补成实墙。纸 0.34 × 0.46 m，中心离地 `y`（默认 1.42）。`board: true` 钉在 0.86 × 0.66 m 的软木板上（带一张旧便条和红图钉），否则四角胶带贴墙。

`NoticeText`：`{ header?: string; form?: string; title: string[]; sub?: string; rules: string[]; startNo?: number; big?: boolean; footer?: string[] }`。标题 ≤ 2 行、每行 ≤ 7 字；条目 4～6 条、每条 ≤ 26 字；`big` = 只有 1～2 条时用大字号；`startNo` 续页编号（例 6）。

**看告示的机位**（镜头和纸面平行）：告示在西墙 z = Z，人站 `[-0.95, Z]`、`yaw: π/2`、`height: −0.1`、`pitch: −0.03`、`focus: 0.58` → 纸几乎占满画面高度（上下边略裁）、宽约一半，左右露出墙纸（推荐，保住"贴在墙上的纸"的感觉；要看全纸和胶带就退到 `[-0.8, Z]`、`focus: 0.72`）；站 `[-1.07, Z + 0.12]`、`focus: 0.46` → 只有纸的上半部分（页眉、标题、前 4 条），纸偏在画面右侧。站 `[-0.6, Z]`、`focus: 0.95` → 整块软木板。站在走廊中线 `[0.05, Z]`、`focus: 1.7` → 板在墙上占画面一半。东墙对称（`yaw: −π/2`，x 取 1.25）。

## 4. 手持镜头 `CamScript`

| 字段 | 单位 | 说明 |
|---|---|---|
| `pos` | `[秒, [x, z]][]` | 位置，单调三次插值（不过冲）。走路 1.2～1.5 m/s；步态按走过的路程自动生成 |
| `yaw` | `[秒, 弧度][]` | 0 朝北、+π/2 朝西、−π/2 朝东、π 朝南。转身 90° 用 1.2～1.8 s |
| `pitch` | `[秒, 弧度][]` | 平视 −0.05；看鞋 −1.2（0.3 s 低下去，鞋自动入画）；看吊顶 +0.5 |
| `fov` | `[秒, 度][]` | 水平视场，默认 52；推变焦到 27 用 1.2 s |
| `focus` | `[秒, 米][]` | 对焦距离。找焦：虚（往近拉，例 0.35）→ 实（目标距离）→ 滑（例 70）→ 实 |
| `aper` | `[秒, 数][]` | 景深强度，默认 3；变焦到 27° 时 14 |
| `height` | `[秒, 米][]` | 高度偏移（眼高 1.56），蹲低读告示 −0.09～−0.16 |
| `fear` | `[秒, 0～1][]` | 手抖幅度，默认 0.15；看见东西时 0.85～0.9 |
| `hold` | `[起, 止][]` | 屏住呼吸：所有晃动冻结 |

**焦点要虚得下去**：景深模糊 = `aper × |1/focus − 1/距离| × 6` 像素（720 宽），最多 14。对焦在 0.35 m 时 1.6 m 外的墙已经全虚；对焦 3 m 时 0.46 m 处的纸也全虚。

## 5. 磁带事件 `TapeEvents`

| 字段 | 说明 |
|---|---|
| `rollIn?: number` | 开机滚入时刻：之前全黑，0.5 s 滚入，白平衡偏蓝 → 偏黄 1.8 s。只在片子的第一镜写 |
| `recOff?: number` | REC 熄灭：画面冻结、撕一下、0.22 s 后全黑。只在最后一镜写 |
| `flicks?: number[]` | 灯闪时刻：每个约 0.1 s 全黑，自动曝光滞后 0.45 s 提亮、噪点涌起。三次间隔 0.5 s |
| `tears?: [number, number][]` | 跟踪撕裂区间（原片 0.65 s）：雪花带滚过、横向错行、OSD 错一下 |
| `awbShift?: [number, number][]` | 白平衡偏红一点（信号灯照过来时） |
| `gain?: number` | 底噪（AGC），默认 0.045 |

## 6. 字幕 `Captions608`

`<Captions608 frame={tape.frame} captions={Cap[]} size?={42} hold?={true} />`；`Cap = { text: string; from: number; to: number; operator?: boolean }`（秒，镜头内）。白字、每行一条实心黑底块，每行 ≤ 16 个汉字，自动折行（`wrap608`）。`operator: true` 斜体（摄像的人说的话）。广播加 `[广播]` 前缀，环境声写成 `[日光灯嗡嗡作响]`、`[静默]` 这样的方括号。一句结束后保留到下一句（框不闪空）。`fromSentences(captionsOf("01"), [1, 3])` 把第 1、3 句标成操作者。横屏在 4:3 画幅内、OSD 时钟上方；竖屏自动放到画面下方的黑底里。

`lightK` 小工具（从 index 导出）：`killLight(x, z, from)`（from 秒起那一盏灭掉）、`overheadPass(t0, t1, zFrom, zTo, x?)`（有东西从头顶经过，灯一盏盏被挡住）、`allLights(f1, f2, …)`（相乘）。例：`lightK: allLights(killLight(0.1, -27, 6.1), overheadPass(2, 3.4, -26, -13))`。

## 7. 底层（一般用不到）

`buildLayout(opts)`、`buildWorld(layout, venue)`、`makeCamera(script)`、`tapeAt(t, events)`、`<TapeCanvas>`、`<OSD>`、`tapeFrame(W, H)`、`steps(keys, t)`、贴图函数 `noticeTex`、`signTex` 等，都从 index 导出。`VENUES`、`SIGNALS`、`BR` 是配色和尺寸常量。

## 8. 性能

每帧：空间 720×540 一遍 + 景深 32 点 + 5 级泛光 + VHS（全分辨率），在渲染池显卡上很快。布局的 `length` 不要超过 200，`fill` 不要超过 0.35。一个镜头里只放一个 `TapeShot`。
