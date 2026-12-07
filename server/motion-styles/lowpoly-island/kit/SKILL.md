# 低多边形等距组件库（lowpoly-island）

做片时在 `src/kit/lowpoly-island/`，镜头里 `import { … } from "../../kit/lowpoly-island";`。示范镜头见 `input/styles/film-lowpoly-island/demo/D1~D3/index.tsx`。

本库的画面只由 `useCurrentFrame()` 决定：所有出场、天色、海浪、光束都是“时间 t（秒）→ 状态”的函数，可以任意跳帧。3D 只在 `IslandStage` 的一个 `<ThreeCanvas>` 里，不用 `useFrame`。

## 1. 镜头标准写法

```tsx
import React from "react";
import { useVideoConfig } from "remotion";
import {
  BEAT, camKeys, growOrder, House, isoCam, IslandCaptions, IslandShot, IslandStage, IslandTitle,
  placeAt, schedule, skyKeys, sunSide, Tree, useIslandTime, village, withTimes,
} from "../../kit/lowpoly-island";
import { captionsOf } from "../../slate/captions";

const V = village(0);                                         // 现成的村庄布局（只有位置）
const order = growOrder(V.cells, [3, -1]);                    // 从 (3,-1) 那块向外长
const CELLS = withTimes(order, schedule([[0.6, BEAT, 4], [3.1, BEAT / 2, 30]]));  // 排到拍子上，一格一件

const Shot: React.FC = () => {
  const T = useIslandTime();                                  // T.t 秒、T.f 帧、T.dur 镜头秒数
  const { width: W, height: H } = useVideoConfig();
  const cam = camKeys(T.t, [                                  // 关键帧镜头（fh 对数插值 = 纯正交缩放）
    [0, placeAt(isoCam({ az: 40, el: 30, fh: 9 }), [0, 0.6, 0], 0.3, -0.2, W, H)],
    [T.dur, placeAt(isoCam({ az: 70, el: 32, fh: 14 }), [0, 0.6, 0], 0.3, -0.2, W, H)],
  ]);
  const sky = sunSide(skyKeys(T.t, [[0, "morning"], [T.dur, "day"]]), cam.az);   // 太阳放到相机侧面
  return (
    <IslandShot>
      <IslandStage cam={cam} sky={sky} cells={CELLS}>           {/* 天空、海、地块、灯光；道具放 children */}
        <House pos={V.houses[0].pos} rotY={V.houses[0].rotY} floors={2} idx={0} at={4.2} chimney />
        <Tree pos={V.trees[0].pos} kind="pine" at={3.4} />
      </IslandStage>
      <IslandTitle text="标题" sub="副标题" at={0.4} out={2.6} />
      <IslandCaptions items={captionsOf("01")} sky={sky} />  {/* 永远最上层 */}
    </IslandShot>
  );
};
export default Shot;
```

图层顺序固定：`IslandStage`（画布 + 调色 + 移轴 + 暗角）→ `IslandTitle` / `IslandCard` → `IslandCaptions`。

## 2. 时间和曲线（motion.ts）

| 名字 | 类型 | 说明 |
|---|---|---|
| `useIslandTime()` | `() => {f, t, fps, dur, s(sec), p(a, b, ease?)}` | 镜头时间：t 秒，s 秒→帧，p 第 a~b 秒 0→1 |
| `riseY(s, depth, k?)` | `(number, number, number?) => number \| null` | 升起：s = t − 到位时刻。到位前 0.5 s 三次曲线冲上，之后 `sin(13s)·e^(−7s)·0.18·k` 过冲；s < −0.5 返回 null |
| `dropY(s, h0 = 2.4, dur = 0.22)` | `=> {y, sy} \| null` | 落下：0.22 s 缓入落下，`|sin(15s)|·e^(−9s)·0.22` 弹跳，Y 挤压 `1 − 0.16·e^(−12s)·cos(26s)` |
| `popS(s)` | `(number) => number` | 弹出缩放 `1 − e^(−9s)·cos(17s)`，约 25% 过冲 |
| `ping(t, at, k = 1.4)` | `=> number` | 一次闪亮的衰减 `e^(−k(t−at))`（钟声、光束扫过） |
| `keys(t, [[秒, 值]…], ease?)` | `=> number` | 数值关键帧 |
| `seg / ss / lerp / clamp01 / hash / EASE` | | 线性进度、平滑阶跃、插值、夹紧、带种子随机、缓动 |
| `BPM / BEAT / BAR / S16` | `number` | 96 BPM：一拍 0.625 s，一小节 2.5 s，十六分音符 0.156 s |

## 3. 六边形网格（hex.ts、village.ts）

| 名字 | 类型 | 说明 |
|---|---|---|
| `HexCell` | `{q, r, type: "sand"\|"grass"\|"hill"\|"rock"\|"stone", h: number, at?: number, top?: string, side?: string}` | 一块地。h 顶面高（沙 .36–.42、草 .74–.9、丘 1.1–1.4、岩 1.95）；at 到位时刻（不给 = 一直在）；top/side 换颜色（雪地、红土） |
| `hex2w(q, r)` | `=> [x, z]` | axial → 世界：x = √3(q + r/2)，z = 1.5r（尖顶朝 z，外接圆半径 1） |
| `hdist(q, r)` | `=> number` | 第几圈 |
| `hexDisk(R)` | `=> {q, r, d, x, z, ang}[]` | 半径 R 内所有格 |
| `islandCells(radius = 3, {remove?, rocks?, seed?})` | `=> HexCell[]` | 标准小岛：中心岩 → 丘陵 → 草地 → 沙滩 |
| `growOrder(cells, first = [0,0], seed?, jitter = 2.2)` | `=> HexCell[]` | 从 first 起按距离 + 一点随机排序 |
| `schedule([[起点秒, 间隔秒, 件数], …])` | `=> number[]` | 排到拍子网格：一格一件，靠加密加速 |
| `withTimes(ordered, times, per = 1)` | `=> HexCell[]` | 按顺序套上到位时刻 |
| `onCell(cells, q, r, dx?, dz?)` | `=> [x, 顶面高, z]` | 某块地顶面中心（放道具用） |
| `village(seed = 0)` | `=> Village` | 现成村庄：`cells`、`houses[] {q,r,k,pos,rotY,floors,idx}`（第 2 圈 8 栋，k = 每 30° 一格的编号）、`trees[] {pos, kind, seed}`、`mill {pos, rotY}`、`dock {from, angle}`、`lamps[]`、`flowers[]`、`center`（中心岩顶） |

## 4. 天色（sky.ts）

| 名字 | 类型 | 说明 |
|---|---|---|
| `SkyState` | `{zen, hor, deep, shal, sun: RGB, sunI, hs, hg: RGB, hI, el, az, night}` | 天顶、地平线雾、深海、浅水、太阳色和强度、半球天光/地光和强度、太阳高度角/方位角（度）、夜值 0~1 |
| `SKY` | `Record<"dawn"\|"morning"\|"noon"\|"day"\|"afternoon"\|"golden"\|"dusk"\|"twilight"\|"night", SkyState>` | 天色预设（旧版关键帧原值） |
| `sky(name \| state, over?)` | `=> SkyState` | 取一个天色，可覆盖字段 |
| `skyKeys(t, [[秒, name \| state]…], ease?)` | `=> SkyState` | 日光延时，段间平滑阶跃 |
| `mixSky(a, b, u)` | `=> SkyState` | 两个天色插值 |
| `sunSide(s, camAz, side = 115)` | `=> SkyState` | 把太阳方位设成“相机方位 + side 度”（侧光）。关键镜头都用它 |
| `gradeOf(s)` | `=> {sat, contrast, vignette, glow}` | 夜值决定的后期（饱和 1.04→1.1、对比 .06→.12、暗角 .16→.32、辉光 ×1→×2.3） |
| `iconTopOf(s)` | `=> string` | 字幕图标顶面色 |

## 5. 相机（camera.ts）

| 名字 | 类型 | 说明 |
|---|---|---|
| `IsoCam` | `{target: [x,y,z], az: number, el: number, fh: number, hz?: [number, number]}` | 目标点、方位角、俯角（度）、视野（世界单位，画面短边）、雾带（默认 [.1, .52]，夜景低角度 [0, .34]） |
| `isoCam(partial)` | `=> IsoCam` | 默认 az 45、el 30、fh 14 |
| `placeAt(cam, p, sx, sy, W, H)` | `=> IsoCam` | 构图：让世界点 p 出现在画面 (sx, sy)（−1…1，右上为正），目标只在 p 的水平面上平移 |
| `camKeys(t, [[秒, IsoCam]…], ease = EASE.inOut)` | `=> IsoCam` | 关键帧镜头，fh 对数插值 |
| `mixCam(a, b, u)` | `=> IsoCam` | 插值 |
| `turntable(cam, degPerSec, t)` | `=> IsoCam` | 转台 |
| `projectIso(cam, p, W, H)` | `=> [px, py]` | 世界点 → 画面像素（HTML 标注对位用） |
| `frustumH / camBack / applyIso` | | 内部用：实际视野高、指向相机的向量、写进正交相机 |

## 6. 舞台（Stage.tsx、Tiles.tsx）

`<IslandStage cam sky cells? shallows? sea? lens?>{道具}</IslandStage>`

| 参数 | 类型 | 说明 |
|---|---|---|
| `cam` | `IsoCam` | 这一帧的镜头 |
| `sky` | `SkyState` | 这一帧的天色（灯光、雾、海色、星星、调色都从它来） |
| `cells` | `HexCell[]` | 地块：自动画升起、岸边浪花圈、水花（六边形水圈 + 14 颗水滴），并在海里画浅水晕（半径 2.5） |
| `shallows` | `[x, z, 半径, 强度][]` | 额外的浅水斑（总数 ≤ 96） |
| `sea` | `false \| {amp?, size?, segs?}` | 海：振幅倍数（夜里自动 ×1.35）、近处网格大小 220、段数 200 |
| `lens` | `{tilt?: number, vignette?: number, grade?: boolean}` | 移轴（像素 @1080，默认 3）、暗角覆盖、关调色 |

画布里的组件可以用 `useIsland()` 取 `{t, cam, sky, night, amp, px, back, glow}`。`HexTile` / `HexTiles` 单独用也行。

## 7. 道具（props.tsx）

所有道具：`at` = 落定 / 长出的时刻（秒）；不给 = 第 0 帧就在。`pos` 用地块顶面坐标（`onCell` 或 `village()` 给的）。

| 组件 | 参数 | 出场 |
|---|---|---|
| `House` | `{pos: V3, rotY?, floors? = 2, wall?, roof?, idx? = 0, at?, step? = S16, lit? = 0, flash? = 0, chimney?, light?}` | 每层、屋顶各晚 step 落下（dropY）；烟囱随屋顶弹出；lit 窗户亮度、flash 一次闪亮；light 加一盏暖色点光 |
| `houseTop(floors)` | `=> number` | 屋顶高度（放烟） |
| `Tree` | `{pos, kind?: "pine" \| "round" \| "palm", at?, scale?, seed?}` | 弹出 |
| `Mill` | `{pos, rotY?, at?, spin? = 1.6 rad/s, spinFrom?}` | 塔身落下 → 锥顶落下 → 风叶弹出，之后转起来 |
| `Boat` | `{x, z, yaw?, at?, lamp?, hull?}` | 随浪起伏摇摆；at 从上方落进水里（配 `Splash`）；lamp 船灯 |
| `Lighthouse` | `{pos, at?, ignite?, plinth? = true}` | 四节每拍落一节，第 3.5 拍落灯室；ignite 点亮（亮度先冲到 3.2 倍再回落） |
| `LIGHTHOUSE_LAMP_Y` | `number` | 灯室离塔底高度（光束起点 = pos.y + 0.14 + 它） |
| `Beam` | `{origin: V3, phi: number, amt? = 1, len? = 70, color?}` | 灯塔光束：朝相机的高斯光带 + 2.4 倍宽 0.32 强度光晕，向下倾 7°；同时照亮海面（亮带 + 每个三角面片的闪点）。一个镜头只放一条 |
| `Buoy` | `{x, z, scale?, bells?: number[], blink?}` | 随浪摇；敲钟时灯亮一下，平时慢闪 |
| `Gulls` | `{center?, n? = 3, radius? = 5.5, height? = 3.6, scale? = 1.3}` | 绕圈、起伏、扇翅 |
| `Dock` / `dockEnd(from, angle, n)` | `{from: [x, z], angle: rad, n? = 4, at?, step?}` | 木板一块块落下（h0 1.6） |
| `LampPost` | `{pos, at?, lit?}` | 弹出，lit 亮灯（带辉光） |
| `Flowers` / `scatter(top, n, seed)` | `{spots: V3[], at?, seed?}` | 小花一起弹出 |
| `Plinth` | `{pos, at?}` | 中心岩顶的八棱石台 |
| `Smoke` | `{from: V3, on? = 1, seed?}` | 6 团烟循环上升 |
| `Splash` | `{x, z, at, n? = 16, size?}` | 东西落水的水花 |
| `Glow` | `{pos, size: 像素, color?, opacity?, onTop?}` | 朝相机的柔和光点（代替 bloom），夜里自动加强 |

材质（materials.ts）：`flat(hex, opts?)` 共享平面着色材质（不要改它的属性）；`newFlat(hex, opts?)` 自己的一份（要单独控制亮度的发光件）；`jit(hex, a)` 明度抖动；`injectHaze(shader)` 给自定义材质加“远处融进天空”。镜头自己加的 three 物体都要用这几个，否则远处不会雾化。

## 8. 2D 层（Overlay.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `IslandShot` | `{children, bg?}` | 外壳：底色、字体 |
| `IslandTitle` | `{text, sub?, at? = 0, out?, y?, rise? = true, scale? = 1}` | 宽字距白字，逐字从水线下升起（55 ms 错开，0.28 s 缓出 + 过冲），水线 0.8 s 展开，副标题 1.3 s 后淡入；out 起 0.45 s 淡出 |
| `IslandCaptions` | `{items: {text, from, to}[], sky?, iconTop?}` | 字幕：无底框，暖白字 + 深蓝投影，左边小地块图标（顶面随天色）。图标常驻，只换字 |
| `IslandCard` | `{title, sub?, label?, lines?, at?, titleY?, lowerY?}` | 字卡：画面压暗（上 15%、下 55%），标题在上、小字在下，中间留缝露出世界 |
| `HexIcon` | `{size, top, style?}` | 平面着色的小地块图标 |
