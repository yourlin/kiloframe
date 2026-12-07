# 后室 / 新怪谈 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/backrooms/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图。

## 每镜怎么拼

- 每镜一个组件，`useTape(script)` 一次性编译出整段镜头（空间布局、手持镜头、磁带事件、OSD），`TapeShot` 画出 4:3 家用摄像机画面（内部一个 `<ThreeCanvas>` 做 3D 办公空间 + 景深 + 泛光 + VHS 叠加）。
- 图层顺序固定：`TapeShot`（自己画黑底、磁带画布、OSD）→ `Captions608`（作为 children 放进去，永远最上层）。不要在磁带画面上叠别的 HTML 文字。
- 画面只由 `useCurrentFrame()` 决定，3D 只在 `TapeCanvas` 内的一个 `<ThreeCanvas>` 里，不用 `useFrame`、CSS 动画、`Math.random`（随机数都要带种子）。
- 空间坐标用米：x 东、z 南（−z = 北 = 主走廊方向），起点 (0.05, 0)。`LayoutOpts.seed` 换一个种子就换一片格子间；`side` 开侧走廊通向一扇门 + 信号灯牌；`notices` 把告示贴在西/东墙或门后房间。
- 手持镜头 `CamScript` 的 `pos`/`yaw`/`pitch`/`fov`/`focus`/`aper`/`height`/`fear`/`hold` 都是 `[秒, 值][]` 关键帧，单调三次插值，不过冲；走路 1.2～1.5 m/s，步态按路程自动生成。
- `osd` 管时钟/日期/电量/磁带计数/字幕机片名；`events` 管开机滚入（`rollIn`，只在第一镜）、灯闪（`flicks`）、跟踪撕裂（`tears`）、关机（`recOff`，只在最后一镜）。
- 字幕用 `Captions608`（white 字、黑底块，像 CC608 闭路字幕），`captionsOf` 从 `../../slate/captions` 引入；`fromSentences(caps, [索引...])` 把指定句子标成 `operator: true`（摄像的人说话，斜体）。

```tsx
import React from "react";
import { CamScript, LayoutOpts, NoticeText, TapeShot, Captions608, useTape } from "../../kit/backrooms";
import { captionsOf } from "../../slate/captions";

const RULES: NoticeText = { header: "访客须知", form: "表 V-03（第 2 版）", title: ["闭馆后", "参观守则"],
  sub: "请在进入展厅前读完。", rules: ["展厅里的灯整夜不关。", "请勿与展品对视超过三秒。", "第三展厅不存在。"], footer: ["祝您参观愉快。", "馆方"] };
const LAYOUT: LayoutOpts = { seed: 7, notices: [{ id: "n1", side: "west", at: -3, text: RULES, board: true }] };
const CAM: CamScript = {
  pos: [[0, [0.1, 0]], [2, [0.1, 0]], [6, [0.1, -5]]],
  yaw: [[0, 0], [6, 0]], pitch: [[0, -0.05], [6, -0.05]], focus: [[0, 0.4], [0.6, 3], [1.0, 2.2], [6, 2.2]],
};

const S01: React.FC = () => {
  const tape = useTape({ venue: "office", layout: LAYOUT, cam: CAM, events: { rollIn: 0.2, flicks: [4.0, 4.5, 5.0] },
    osd: { clock: "PM 11:58", date: "SEP.27.1996", battery: 3 } });
  return (
    <TapeShot tape={tape}>
      <Captions608 frame={tape.frame} captions={captionsOf("01").map((c) => ({ ...c, operator: false }))} />
    </TapeShot>
  );
};
export default S01;
```

## 风格要点 → 组件

| 风格规则 | 实现 |
|---|---|
| 90 年代家用摄像机录像质感 | `TapeShot` 的 `look`（`bloom`/`exposure`/`vhs`），VHS 伪影、泛光、景深全在这层 |
| 第一人称手持，一镜到底 | `CamScript` 的 `pos`/`yaw`/`pitch` 关键帧，走路/转身速度按 SKILL.md 给的真实量级 |
| 磁带撕裂是唯一的剪辑方式 | `TapeEvents.tears`：雪花带滚过、横向错行、OSD 错一下 |
| 自动对焦来回寻找 | `CamScript.focus` 做"虚 → 实 → 滑 → 实"的找焦关键帧序列 |
| 屏显时间和电量是线索 | `osd.clock`/`osd.date`/`osd.battery`（≤1 自动闪）/`osd.counter` |
| 灯光忽明忽暗、有东西经过挡光 | `lightK` 工具：`killLight(x, z, from)`、`overheadPass(t0, t1, zFrom, zTo)`、`allLights(...)` 相乘 |
| 远处出现又消失的剪影 | `TapeScript.figure`（位置、出现区间、挥手、歪头），常放在 `deadZone` 里 |
| 衰败感（水渍、翘边、黄板） | `TapeScript.decay`（0～1，默认 1） |

## 看告示的机位（抄 kit/SKILL.md 第 3 节即可，不要自己试错）

告示在西墙 z=Z 时，站 `[-0.95, Z]`、`yaw: π/2`、`height: -0.1`、`focus: 0.58` 让纸几乎占满画面高度；要看整块软木板站 `[-0.6, Z]`、`focus: 0.95`。东墙对称（`yaw: -π/2`，x 取 1.25）。

## 不要用 / 常见坑

- 不要在镜头里自己加别的 HTML 字幕层；字幕只用 `Captions608`，画面里的字要么是 OSD、要么印在 3D 空间的告示上。
- 不要用 `Math.random`；本库的随机都已经按种子（`seed`）生成，场景里要加新随机效果也必须带种子。
- `rollIn` 只写在第一镜，`recOff` 只写在最后一镜——中间镜头不要重复触发开关机效果。
- 一个镜头只放一个 `TapeShot`；`LayoutOpts.length` 不要超过 200、`fill` 不要超过 0.35（SKILL.md 第 8 节的性能上限）。
- 对焦距离和景深强度是耦合的（`aper × |1/focus − 1/距离| × 6` 像素），想让某处清晰就要让 `focus` 真对上那个距离，不是靠调小 `aper` 糊弄过去。
