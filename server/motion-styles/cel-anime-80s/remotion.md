# 80 年代赛璐璐动画 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册（上一级目录）第 4 节（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/cel-anime-80s/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法：`old.ts` 里是旧示范片按 116 BPM、1920×1080 写的镜头函数（磁带插入、眼睛大特写、片名卡、夜雨侧拍、胸像光带、高架桥俯瞰），只学怎么一层层画、怎么组合组件，新片不要照搬故事、角色和片名。

## 每镜怎么拼

- 画面全部画在 Canvas 2D 上（不是 DOM），镜头写一个 `draw(S: CelScene)` 函数交给 `CelFrame`：`<CelFrame draw={draw} t0? dur? post? captions={captionsOf("NN")} />`。
- `draw` 控制在 40～60 行：背景优先用现成的 `nightStreet`、`bokeh`、`neonStreaks`、`titleBackdrop`，片名用 `chromeTitle`，只手画这一镜独有的赛璐璐（人物、道具）。
- 图层顺序（每帧从黑开始）：背景画（渐变、喷绘、预画大背景）→ 远景特效（远雨、拖影）→ `celLayer`（赛璐璐）→ 灯和光斑（`lamp`、`flare`）→ 近景（近雨、飞过的柱子）→（可选）后期覆盖返回值。
- 发光层 `e` 只画发光体（霓虹、窗灯、车灯、片名轮廓、光斑），画面层 `g` 只做很弱的高阈值辉光，避免白色物体发粉。
- 字幕用 `captions` 传 `captionsOf("NN")`，画进录像带层（吃扫描线和光栅、不吃调色）；第二说话人加 `who: "radio"`。
- 多镜一个组件时每镜一个 `<Sequence layout="none">` 包一个 `CelFrame`，写 `dur`（秒），`S.u` 才是这一镜的进度。

```tsx
import React from "react";
import {
  CelFrame, CelScene, celLayer, cel, poly, vgrad, airbrush, lamp, rain, lightBands, PAL, f12, q12, powerOn,
} from "../../kit/cel-anime-80s";
import { captionsOf } from "../../slate/captions";

const draw = (S: CelScene) => {
  const { g, e, t, lt, u, W, H } = S;
  vgrad(g, 0, 0, W, H * .66, [[0, "#0a0924"], [.55, "#261452"], [1, "#6b2a70"]]);
  airbrush(g, W * .7, H * .6, 500, 160, "#ff3fa4", .25);
  lamp(g, e, W * .2, H * .4, 16, "#35e7ff");
  celLayer(S, (c) => {
    c.translate(W * .5, H * .62 + Math.sin(q12(t) * 3) * 4);
    cel(c, poly([[-120, 0], [120, 0], [90, -160], [-90, -160]]), { ...PAL.night.white, so: [0, -14], ho: [0, 5], rim: { c: "#ff6ad0", d: [3, 4] }, lw: 2.5 });
    lightBands(c, lt);
  });
  rain(g, e, f12(t), { n: 160, ang: -.55, len: [30, 70], a: .22, w: .8, seed: 1 });
};

export default function S01() {
  return <CelFrame draw={draw} post={(S) => ({ power: powerOn(S.lt) })} captions={captionsOf("01")} />;
}
```

## 风格规则 → 组件

### 画风本体

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 喷绘渐变背景 vs 平涂角色 | `vgrad` + `airbrush` 画背景；`celLayer` 回调里 `cel()` 画角色（不叠喷绘） |
| 硬边阴影，彩色描线不用纯黑 | `cel(g, pts, {so, ho, rim, lw})`：`so` 自动硬边阴影、`ho` 自动高光、`rim` 霓虹轮廓光、`lineOf(fill)` 取彩色描线色 |
| 背光透出的灯光和镜头光晕 | `lamp`、`flare`（亮核 + 光条 + 星芒 + 六边形鬼影） |
| 录像带色彩溢出与扫描线 | `CelFrame` 的 `post` 默认参数：`bleed` 色度渗色、`rshift` 红移、`scan` 扫描线、`grille` RGB 光栅、`glow` 荧光辉光 |
| 显像管开机 | `powerOn(S.lt)` → `post.power`，一个亮点横向拉线再纵向展开 |
| 磁带跟踪噪声（转场/冲击） | `tracking(t, at)` → `post.track` |

### 人物与色指定

| 风格规则 | 实现 |
|---|---|
| 80 年代人设头像、表情、嘴型 | `head80(g, P, o)`，局部坐标颅骨球心 (0,0)、半径 80；`EXPR` 预设 |
| 白手套捏握手 | `hand(g, C, 'back'|'front', {dir, squeeze})`，`C = HER(PAL.night)` / `HIS` |
| 日光 / 夜景 / 黎明 / 逆光 / 剪影色指定 | `PAL.day/night/dawn/backlit/sil`，夜景皮肤单独指定（不按乘色换算，否则发粉） |
| 飘带、飘动中心线 | `ribbon(spine, width)`、`flutter(x, y, ang, len, n, amp, waves, phase, droop)`，`phase = (f12(t)%4)/4*2π` 对应 4 张循环 |

### 背景与特效

| 风格规则 | 实现 |
|---|---|
| 可循环的夜街/天际线 | `streetPlate`、`skylinePlate`、`drawLoop`、`tallFar`/`tallNear`；一行写完整条夜街用 `nightStreet(S, {speed, horizon, rain, offset})` |
| 霓虹招牌逐字点亮 | `neonSign` / `neonText` / `neonRect`，色板 `NEON` |
| 雨、速度线、水花 | `rain`、`nearRain`、`splashes`、`speedLines` |
| 塑料/玻璃斜高光 | `shine(g, w, h, p, col)` |
| 片名卡 | `chromeTitle`（透过光、12 张/秒闪烁点亮、白光扫过、星芒）+ `titleBackdrop` |
| 冲击 / 逆光剪影 | `silhouette`、`impactBackdrop`、`whiteFlash` |

### 时间

| 风格规则 | 实现 |
|---|---|
| 角色 12 张/秒（手绘感） | `q12(t)`/`f12(t)` 量化到 12 张；`jitter12(t, amp)` 颠簸 |
| 节拍对齐 | `beatGrid(bpm)` 小节网格 `at(小节, 拍)` |

## 不要用 / 常见坑

- 不要给赛璐璐叠喷绘渐变——喷绘只用在背景画，角色层用 `cel()` 的硬边阴影/高光表达体积。
- 不要用纯黑描线，用 `lineOf(fill)` 取同色系彩色描线。
- 发光层 `e` 只画真正发光的东西（霓虹/灯/光斑/片名轮廓），不要把整个角色画进 `e`，否则辉光会糊成一片。
- 大背景（街景、天际线）要在加载时画一次、逐帧只平移，不要每帧现画（会很慢），照 `assets.ts` 的懒加载写法：模块级缓存 + 第一次调用时画。
- `LWK.k` 全局描线倍率在大特写里临时调小后，画完要记得改回 1，否则后续镜头描线跟着变细。
