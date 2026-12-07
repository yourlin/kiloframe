# 低多边形等距 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。这里只讲：用组件库里的哪个组件实现哪条规则、每镜怎么拼、import 路径、哪些不要用、示范镜头在哪。

## 0. 动手前

- 先读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
- 组件库在 `kit/`，做片时在 `src/kit/lowpoly-island/`。镜头里：`import { … } from "../../kit/lowpoly-island";`
- **组件清单、参数和标准写法在 `kit/SKILL.md`，写镜头前读完。**
- 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法（片头、建造过程、日光延时），不要照搬内容和镜头。
- 本画风**没有图片素材**，`kit-public/` 为空：地块、房屋、树都是平面着色的几何体（`flat`/`newFlat` 材质），颜色全靠高度/类型枚举决定，不贴纹理图。
- 画面只由 `useIslandTime()` 的秒数决定、可任意跳帧；3D 只在 `IslandStage` 的一个 `<ThreeCanvas>` 里，**不用 `useFrame`**。

## 1. 每镜怎么拼

图层顺序固定：`IslandStage`（画布 + 调色 + 移轴 + 暗角）→ `IslandTitle`/`IslandCard` → `IslandCaptions`（永远最上层）。

```tsx
import React from "react";
import { useVideoConfig } from "remotion";
import {
  BEAT, camKeys, growOrder, House, isoCam, IslandCaptions, IslandShot, IslandStage, IslandTitle,
  placeAt, schedule, skyKeys, sunSide, Tree, useIslandTime, village, withTimes,
} from "../../kit/lowpoly-island";
import { captionsOf } from "../../slate/captions";

const V = village(0);
const order = growOrder(V.cells, [3, -1]);
const CELLS = withTimes(order, schedule([[0.6, BEAT, 4], [3.1, BEAT / 2, 30]]));

const Shot: React.FC = () => {
  const T = useIslandTime();
  const { width: W, height: H } = useVideoConfig();
  const cam = camKeys(T.t, [
    [0, placeAt(isoCam({ az: 40, el: 30, fh: 9 }), [0, 0.6, 0], 0.3, -0.2, W, H)],
    [T.dur, placeAt(isoCam({ az: 70, el: 32, fh: 14 }), [0, 0.6, 0], 0.3, -0.2, W, H)],
  ]);
  const sky = sunSide(skyKeys(T.t, [[0, "morning"], [T.dur, "day"]]), cam.az);
  return (
    <IslandShot>
      <IslandStage cam={cam} sky={sky} cells={CELLS}>
        <House pos={V.houses[0].pos} rotY={V.houses[0].rotY} floors={2} idx={0} at={4.2} chimney />
        <Tree pos={V.trees[0].pos} kind="pine" at={3.4} />
      </IslandStage>
      <IslandTitle text="标题" sub="副标题" at={0.4} out={2.6} />
      <IslandCaptions items={captionsOf("01")} sky={sky} />
    </IslandShot>
  );
};
export default Shot;
```

- `cam`/`sky` 每帧重算（`camKeys`/`skyKeys` 都是纯函数），不要用 `useState` 存。
- 关键镜头让太阳在相机侧面：`sunSide(sky, cam.az)`，默认 `+115°`。

## 2. 风格规则 → 组件

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 正交等距、投影不变 | `isoCam({az, el, fh})`（默认 az 45、el 30、fh 14）、`camKeys`（fh 对数插值=纯正交缩放）、`placeAt` 做构图、`turntable`、`mixCam` |
| 没有地平线，远处融进天空 | `IslandStage` 的雾带（`IsoCam.hz`，默认 `[.1, .52]`，夜景低角度 `[0, .34]`） |
| 六边形地块、村庄布局 | `hex2w`/`hdist`/`hexDisk`/`islandCells`/`village(seed)`；`HexCell.type: "sand"\|"grass"\|"hill"\|"rock"\|"stone"` 决定高度和颜色 |
| 一格一件、排在拍子上 | `growOrder(cells, first, seed?, jitter?)` 排顺序、`schedule([[起点秒,间隔秒,件数]…])` 排到 96 BPM 拍子网格、`withTimes(ordered, times)` 套上到位时刻 |
| 出场带弹跳 | `riseY(s, depth, k?)`（升起）、`dropY(s, h0?, dur?)`（落下+弹跳）、`popS(s)`（弹出缩放）；一次闪亮用 `ping(t, at, k?)` |
| 光就是时钟 | `SKY` 预设（`dawn`…`night`）、`skyKeys(t, [[秒,name]…])`（日光延时）、`mixSky`、`gradeOf(s)`（夜值决定后期） |
| 道具：房子/树/磨坊/船/灯塔/鸥群/码头/路灯/花 | `House`/`Tree`/`Mill`/`Boat`/`Lighthouse`/`Beam`/`Buoy`/`Gulls`/`Dock`/`LampPost`/`Flowers`/`Plinth`/`Smoke`/`Splash`/`Glow`，统一用 `at` 参数控制落定/长出的时刻 |
| 平面着色材质，远处雾化 | `flat(hex, opts?)`（共享，别改属性）、`newFlat(hex, opts?)`（自己一份，单独控制亮度/发光）、`jit(hex, a)`（明度抖动）、`injectHaze(shader)`（自造的 three 物体也要调用，否则远处不会雾化） |
| 字幕、片名、字卡 | `IslandShot`/`IslandTitle`/`IslandCaptions`/`IslandCard`/`HexIcon` |

## 3. 不要用

- 不要给地块/房屋贴纹理图；颜色一律用 `flat`/`newFlat` 的平面着色（`kit-public/` 为空）。
- 自己加的 three 物体一定要用 `flat`/`newFlat`/`jit`/`injectHaze`，否则远处不会雾化，会穿帮。
- 不要用透视相机或改变 `fh` 以外的方式"推近拉远"——本画风的身份是**投影从不变**。
- 不要用 `useFrame`；所有状态由秒数算出。

## 跨镜转场

本画风的 kit 没有自带转场演示组件，跨镜转场用平台通用转场。镜头组件不要自己做淡入淡出；`IslandCaptions` 在最后一句说完后自己消失。
