---
name: silent-film-kit
description: 「1920s 默片」Remotion 组件库的组件清单和接口。影院外壳 SilentFilm、印片 FilmPrint、字幕卡 Intertitle、光圈、遮罩、墨线形体 InkForm、人物 Figure、布景件、常驻字幕条。写镜头前读完。
---

# 1920s 默片组件库（silent-film）

做片时在 `src/kit/silent-film/`，镜头里 `import { … } from "../../kit/silent-film";`。全部组件都只由 `useCurrentFrame()` 决定画面，横屏竖屏都能用（片窗尺寸由 `useGate()` 按输出尺寸算）。

## 1. 一个镜头的标准写法

```tsx
import React from "react";
import {
  SilentFilm, FilmScene, Sky, House, Street, Sidewalk, Figure, ContactShadow,
  LOOKS, POSES, poseAt, walkPose, useShotTime, numAt, SilentCaptions, sentenceCaptions,
} from "../../kit/silent-film";
import { captionsOf } from "../../slate/captions";

const HERO = { coat: 0.22, trousers: 0.25, hat: "boater", hatV: 0.9 } as const;

const Shot: React.FC = () => {
  const T = useShotTime({ sample: 16 });          // T.t：按 16 帧/秒手摇采样的秒数，所有动作都用它
  const x = numAt([[0, 300], [4, 900]], T.t);      // 关键帧数值，段间 smoothstep
  return (
    <>
      <SilentFilm look={LOOKS.narrate}>           {/* 影院幕布 + 4:3 片窗 + 印片老化 */}
        <FilmScene>                                {/* 胶片坐标 1440×1080 的 SVG 画布 */}
          <Sky horizon={700} />
          <House x={200} ground={900} w={700} h={600} shop="TAILOR" />
          <Sidewalk y={880} />
          <Street y0={930} />
          <ContactShadow x={x} y={934} rx={80} />
          <Figure x={x} ground={930} u={70} side={1} pose={walkPose(T.t * 1.6)} costume={HERO} />
        </FilmScene>
      </SilentFilm>
      <SilentCaptions captions={sentenceCaptions(captionsOf("01"))} />  {/* 有旁白时 */}
    </>
  );
};
export default Shot;
```

**图层顺序固定**：`SilentFilm`（里面放 `FilmScene` 或 `Intertitle`）→ `SilentCaptions`（最上层，只在有旁白时放）。

**坐标**：片窗里的一切都画在**胶片坐标** 1440×1080（`FILM.W/H`）里，不用管输出尺寸。`SilentFilm` 把它缩放进片窗（1920×1080 时片窗 x=240、宽 1440；竖屏时宽 92%）。

## 2. 组件清单

| 组件 / 函数 | 作用 |
|---|---|
| `SilentFilm` | 放映外壳：幕布、圆角片窗（22px、暗边）、印片。props：`look: Look`、`curtain?: number`（0 合上～1 全开）、`iris?: {x,y,r,feather?}`（胶片坐标）、`colour?: ReactNode`（唯一的颜色层）、`spill?: number`（银幕溢光，亮画面 0.5～0.6、黑字卡 0.3） |
| `FilmPrint` | 印片层本体（SilentFilm 已经包好，一般不直接用） |
| `Look` / `LOOKS` | 印片参数和预设：`pre` `title` `narrate` `card` `chase` `calm` `tender` `iris` `end` |
| `TINTS` | 整段染色色值：`amber`（日间室内）`night`（夜）`rose`（浪漫）`green` |
| `curtainAt(t, start, end, dur=1.1)` | 幕布进度：start 秒开始拉开、end 秒开始合上（不要就给 null） |
| `irisOpen(t, start, dur, x, y)` | 光圈打开：6px → 全开，smoothstep |
| `irisClose(t, start, x, y, {close=1.7, hold=190, holdDur=1.1, shut=0.5})` | 光圈收到半开停住（看观众、眨眼），再合上 |
| `Intertitle` | 字幕卡：`lines: CardLine[]`、`level: 0/1/2`（喊叫 / 叙述 / 温柔）、`shake?`（秒，喊叫用 0.35）、`gap?`（行距 1.28）、`dy?`、`from?`（字卡开始的帧，抖动从这里算） |
| `CardLine` | `{text, size, weight?, italic?, spacing?, color?, rule?}`，size 是胶片像素 |
| `DecoBorder` | 装饰艺术边框（单独用：画框、片尾、标题牌）。`x y w h level color seed` |
| `MaskShot` | 遮罩镜头：`kind: "keyhole" \| "binoculars"`、`x y size`，放在 FilmScene 最后 |
| `FilmScene` | 胶片坐标 SVG 画布：`bg?`（底色灰值 0.93）、`mottle?`（纸面斑驳 0.08） |
| `Camera` | 推拉平移：`x y`（画面中心对准的胶片坐标）、`zoom` |
| `Parallax` | 跟拍视差层：`pan`（镜头走过的胶片像素）、`speed`（背景 0.8、远景 0.35、前景 1.35） |
| `InkForm` | 墨线淡彩形体：`pts` 闭合点列、`v` 灰值、`line` 线宽（3.2）、`hatch` `cross` `gap`（不给时按灰值自动）、`shade`（背光月牙偏移 px）、`cyl`（圆柱明暗轴角）、`color`（保留色相时）、`seed` `dry` `opacity` |
| `InkStroke` | 开放墨线：`pts w taper seed dry opacity color` |
| `catmull` `ellipsePts` `rectPts` `xform` `shift` `sparkPts` | 点列工具（返回 `Pt[]`） |
| `Figure` | 人物：`x ground`（脚的位置）、`u`（一个头高的像素）、`side: 1/-1/0`、`pose: Pose`、`costume: Costume`、`hold?: (j) => ReactNode`（拿在手里的道具）、`seed` |
| `figureJoints(...)` | 解出关节坐标（手、头、脚…），放道具、让光圈追脸时用 |
| `Pose` / `P0` / `POSES` / `mixPose` / `poseAt` | 姿势：`POSES.stand crouch lift place reach handsOnKnees kneel take shrug wink point` |
| `walkPose(ph)` / `runPose(ph)` / `runBob(ph)` | 走、跑（ph 每步 +0.5）；跑步起伏（头高单位，加到 pose.lift） |
| `Costume` | `child skin hair shirt vest coat trousers apron skirt{v,len} shoes hat hatV moustache rolled longHair`；`hat`: `none cap flatcap boater helmet cloche topper beret` |
| `ContactShadow` | 脚下接地阴影 |
| `Sky` `Hills` `Street` `Sidewalk` `House` `Window` `Awning` `LampPost` `Crate` `Ball` `Tree` `Table` | 布景件（见第 5 节） |
| `SilentCaptions` / `sentenceCaptions` / `captionPages` | 常驻字幕条（配旁白时）；分句工具 |
| `useShotTime({sample, speed})` | `{t, real, frame, fps, dur, film, boil}`：t 手摇采样秒数 |
| `crankTime` `numAt` `prog` `ss` `EASE` `hash` `vnoise` `clamp` `lerp` | 帧动画工具 |
| `SF` `V` `TONE` `grey` `LIGHT` `FONT` `FILM` `useGate` `gateFor` | 颜色、灰值、字体、片窗几何 |

## 3. 印片 Look

```ts
type Look = {
  strength: number;   // 总损伤 0～1（闪烁、晃动、划痕、灰尘、烧灼、颗粒都按它缩放）
  sepia: number;      // 0 银色 … 1 棕褐（常用 0.10～0.36）
  crank?: number;     // 放映速度感，>1 闪烁更快更强（追逐 1.35）
  sample?: number; speed?: number;   // 只是记录这段该用的手摇参数，传给 useShotTime
  grain? flicker? weave? scratches? burn? vignette? halation? dust? hair? blotch?: number; // 各项倍数，默认 1
  black?: number; white?: number; contrast?: number;   // 0.055 / 0.93 / 1.25
  exposure?: number;  // 开场灯亮前 < 1
  jump?: number;      // 跳片（px）
  tint?: { color: string; amount: number };  // 整段染色
  levels?: number;    // 淡彩色阶，默认 5；字卡 0
  seed?: number;      // 每镜换一个，划痕位置就不同
};
```

用法：`look={{ ...LOOKS.chase, seed: 4 }}`；`useShotTime({ sample: LOOKS.chase.sample, speed: LOOKS.chase.speed })`。

## 4. 字幕卡

```tsx
<SilentFilm look={LOOKS.card} spill={0.3}>
  <Intertitle level={1} lines={[{ text: "可是，", size: 80 }, { text: "机器另有打算。", size: 80 }]} />
</SilentFilm>
```

- 片名：`{ size: 104～112, weight: 900 }` + 副标题 `{ size: 34～40, spacing: 2, color: "#cfc7b6" }`，`gap: 1.35`；
- 叙述 / 对白：`{ size: 76～80 }`（正体、400）；对白加引号；
- 喊叫：`level={0} shake={0.35}`，`{ size: 128～150, weight: 900 }`，`gap: 1.12`；
- 温柔：`level={2}`；片尾 "完" / "The End"：`level={2}`，`weight: 900, size: 104`；
- 中文一行不超过 12 个字（size 80 时一行约 1100px）；字卡留 2.5～3.75 秒。

## 5. 布景件（胶片坐标，`ground` / `yb` 都是地面 y）

| 件 | props |
|---|---|
| `Sky` | `v=0.93 horizon=640 clouds=2 seed` |
| `Hills` | `y=620 v=0.7 amp=60 seed x0 x1` |
| `Street` | `y0=760 y1=1080 v=0.6 cobbles=true x0 x1` |
| `Sidewalk` | `y=720 h=40 v=0.74` |
| `House` | `x ground w h v=0.78 roof="gable"/"flat" shop?（招牌字） awning windows=2 seed` |
| `Window` | `x y w h shutters lit` |
| `Awning` | `x y w drop=70 stripes=8` |
| `LampPost` | `x yb h=520 arm=-1/1` |
| `Crate` | `x y w h v` |
| `Ball` | `x y r v rot`（rot = 走过的距离 / 半径，滚动的东西一定这样算）`marks` |
| `Tree` | `x yb h=420 v=0.42` |
| `Table` | `x y（桌面） w h=200 v=0.5` |

别的道具用 `InkForm` 自己画：先用 `rectPts` / `ellipsePts` / `catmull` 拼点列，灰值按 `TONE`。

## 6. 人物

```tsx
const pose = poseAt([[0, POSES.stand], [0.8, POSES.crouch], [1.4, POSES.lift], [3, POSES.lift]], T.t);
const J = figureJoints({ x: 500, ground: 960, u: 90, side: 1, pose });
<Figure x={500} ground={960} u={90} side={1} pose={pose} costume={BAKER}
  hold={(j) => <Ball x={(j.hand[0][0] + j.hand[1][0]) / 2} y={(j.hand[0][1] + j.hand[1][1]) / 2 - 30} r={30} />} />
```

- `u`：全景 85～110（人占片窗高 60%～75%），远景 40～60。成人 7.5 头高，`child: true` 约 5 头；
- 侧面（`side ±1`）时手臂举高用 `lift`（斜前上方），不要让手臂挡住脸；欢呼、眨眼等要露脸的动作转成正面 `side={0}`；
- 姿势全部用 `poseAt` 关键帧列表；两帧愣神（double take）用两个**同一时间**的关键帧硬切；
- 道具用 `hold` 回调放在两手之间（画在近侧手臂之下）；放下的东西从 `figureJoints` 算出放手位置，桌子、地面摆在它正下方；
- 走路 `walkPose(T.t * 1.6)`、跑 `runPose(T.t * 2.4)` 并给 `pose.lift = runBob(ph)`；人物在地上的位移要和步频匹配（走 ≈ 1.6 u/步）。

## 7. 唯一的颜色

`colour` 层是一层保留色相的 SVG（胶片坐标），盖在印好的画面上，仍有闪烁、晃动、颗粒和暗角。主画面里画灰值版本，`colour` 里在**同一位置、同一套 Camera/Parallax** 下画 `InkForm color="#b8322a"` 的彩色版本（见示范 D3）。一部片子最多一种颜色。

## 8. 常驻字幕条

`SilentCaptions` 在横屏时压在片窗下沿（中心 y = 输出高 − 112×缩放），竖屏时在片窗下方的台口上。开字幕的镜头，横屏把地面线和主体放在胶片坐标 y ≤ 860，或者整幅用 `<Camera y={650}>` 上移 110。
