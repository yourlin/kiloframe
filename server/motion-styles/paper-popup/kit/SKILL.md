---
name: remotion-paper-popup
description: Remotion 版「纸片立体书」组件库：真实书桌上的立体书、绕底边弹起的剪纸件、可摆姿势的纸片角色、粒子、手写微距景深后期，以及字幕、气泡、章节吊牌等 2D 层。拼镜头前先读完本文。
---

# 纸片立体书组件库（paper-popup）

做片时在 `src/kit/paper-popup/`，镜头里 `import { … } from "../../kit/paper-popup"`。三个示范镜头在 Skill 的 `demo/D1～D3/index.tsx`，写新镜头前先看一遍（D1 海面 + 角色 + 粒子，D2 开书 + 弹出 + 吊牌，D3 拉片机关 + 昼夜）。

画面只由 `useCurrentFrame()` 决定：组件内部都按“镜头内秒数”算，不读时间、不累计状态。所有 3D 都在 `PopupStage` 的唯一一个 `ThreeCanvas` 里。

## 1. 标准写法

```tsx
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { PopupShot, PopupStage, PopupBook, SPREAD, Popper, PaperKid, SpeechBubble, PaperCaptions,
  ART, art, popDelay, camTrack, projectStage, LIGHTS, walkPose, seg } from "../../kit/paper-popup";

const cam = camTrack([                       // [秒, 位置 xyz, 目标 xyz, fov, 光圈, 对焦?]，单位米
  [0, -0.05, 0.08, 0.46, -0.06, 0.06, 0.1, 30, 2.2],
  [5, 0.02, 0.09, 0.44, 0.01, 0.05, 0.12, 30, 2.3],
]);

export default function Shot() {
  const f = useCurrentFrame(); const { fps, width, height } = useVideoConfig(); const t = f / fps;
  const c = cam(t);
  const w = seg(t, 1, 4); const { pose, bounce } = walkPose(w * 0.12, w > 0 && w < 1);
  return (
    <PopupShot>                                             {/* 深色底 + 字体 */}
      <PopupStage camera={c} lights={LIGHTS.day} room={{ mug: true }}>   {/* 唯一的画布：书桌、灯光、后期 */}
        <PopupBook open={1} spread={SPREAD.meadow()}>       {/* 书；children 在书页坐标里 */}
          <Popper item={art("hill-1", () => ART.hill(0.24, 0.075, "#b5e39a", "#93cc78", 11))} x={-0.1} z={0.02} rise={0.2 + popDelay(0.02)} />
          <PaperKid position={[-0.1 + w * 0.12, bounce, 0.15]} pose={pose} />
        </PopupBook>
      </PopupStage>
      <SpeechBubble at={projectStage(c, width, height, [0.02, 0.04, 0.15])} t0={4.2} t1={6} text="到啦！" cps={14} />
      <PaperCaptions captions={[{ text: "……", from: 0.3, to: 3 }]} />    {/* 永远最上层 */}
    </PopupShot>
  );
}
```

**图层顺序**：`PopupShot` → `PopupStage`（3D）→ 2D 层（`ChapterSign` / `SpeechBubble` / `ActionWord` / `Bang` / `TitleCard`）→ `PaperCaptions`。

## 2. 坐标和尺寸（米，真实微距尺度）

- **世界**：书放在原点，桌面 y = 0，书脊在 z = 0，读者一侧 z = +0.30；相机在世界坐标里。书页 0.44 × 0.30（`BOOK.W`、`BOOK.D`），页面比桌面高 `BOOK.PG` = 0.0175。
- **书页坐标**（`PopupBook` 的 children）：x ∈ [−0.22, 0.22] 左→右，z ∈ [0, 0.30] 书脊→读者，y 离页面的高度。角色、弹出件都放这里。
- **背景板坐标**（`PopupBook` 的 `backdrop`）：x 同上，y ∈ [0, 0.30] 沿立起的封板往上，z 小正数 = 在背景板前面（挂件 0.02～0.03）。
- 典型尺寸：角色 0.036 高；山丘 0.2～0.26 宽、0.05～0.085 高；树 0.05～0.16；房子 0.06～0.08；船 0.062；鲸鱼 0.10。近处的件别放在镜头路径上（会糊满画面）。

## 3. 组件和函数

### 舞台
| 名字 | 参数 | 说明 |
|---|---|---|
| `PopupShot` | `bg?` | 镜头外壳 |
| `PopupStage` | `camera: CamSpec`、`lights?: LightSpec`（默认 `LIGHTS.day`）、`room?: {wood?, lamp?, mug?, pencil?} \| false`、`post?: PostOpts` | 画布 + 书桌 + 灯 + 后期。`post`：`maxCoc`（景深最大半径 px，默认 14，0 关）、`bloom`（0.22）、`vignette`（0.35）、`warm`（0.3）、`grain`（0.02）、`fade`（0～1，整体淡入淡出） |
| `useStage()` | — | 画布里的自定义组件拿 `{cam, t, frame, fps}` |
| `LIGHTS` | `day` `dusk` `night` `room` `lampOn` | 典型灯光；`mixLights(a, b, k)` 按 k 混合。`LightSpec = {sun, sunColor, lamp, hemi, env, exposure}` |

### 相机
| 名字 | 说明 |
|---|---|
| `camTrack(keys: number[][])` | 关键帧 `[秒, px,py,pz, tx,ty,tz, fov, aperture, focus?]` → `(t) => CamSpec`，单调三次插值（不过冲） |
| `camCuts(shots: number[][][])` | 多组关键帧，按时间切换 = 硬切 |
| `SHOTS` | 常用机位起点：`desk` `front` `spread` `eye` `face`（8 个数：位置、目标、fov、光圈） |
| `projectStage(cam, w, h, [x,y,z])` | 书页坐标 → 屏幕像素（气泡、动作字的锚点） |
| `projectWorld`、`fitFov` | 世界坐标投影；竖屏自动加大视角（横向至少看到横屏的 62%） |

`CamSpec = { pos: [x,y,z], target: [x,y,z], fov: number, aperture: number, focus?: number }`。景深 CoC（px）= aperture × (1/focus − 1/z)，最大 `maxCoc`。

### 书
| 名字 | 参数 | 说明 |
|---|---|---|
| `PopupBook` | `open: 0～1`、`spread: Spread`、`next?: Spread`、`leaf?: 0～1`、`cover?: {title?: string[], tagline?, cloth?, drawIcon?}`、`backdrop?`、`position?`、`rotationY?`、`children` | `open` 0 合上 → 1 封面立成背景板（旧版 2.6 秒 `eio`）。翻页：`leaf` 0→1（2.3 秒 `eio`），纸页正面是旧地面、背面是新天空，`leaf ≥ 1` 后显示 `next` |
| `SPREAD` | `meadow()` `forest()` `sea()` `seaNight()` `sketch(note, word)` | 现成跨页 `{sky, ground}`（两张画布） |
| `PAGES` | `meadowSky` `meadowGround` `forestSky` `forestGround` `seaSky` `nightSky` `seaGround` `sketchSky(note)` `sketchGround(word)` `plain(col, seed)` | 单张书页画布（2048×1396，缓存） |
| `paintPage(key, (ctx, W, H) => …)` | 自己画一张书页（自动叠纸纹）；`gx(x)` `gz(z)` `sy(y)` 把米换成页面像素；`grad` `softClouds` `birds` `dots` `pathStroke` `stripes` `pen` 是画页面的小工具 |

### 纸件
| 名字 | 参数 | 说明 |
|---|---|---|
| `art(key, () => ART.xxx(...))` | — | 剪纸画一次就缓存，返回 `CutItem` |
| `Popper` | `item, x, z, y?, rise, fold?, dir?, sway?, phase?, ry?, pop?, backCol?, noShadow?, offset?: [dx,dy], children?` | 弹出件。`rise` 秒起立：`back(…,1.7)` 0.55 秒；`fold` 秒倒下：`ss` 0.4 秒。`dir` −1 向后倒 / +1 向前倒（默认 z > 0.15 → −1）。`sway` 摆幅（弧度，频率 1.6 rad/s）。`rise` 给负数 = 一开始就立着 |
| `popDelay(z, step = 1.2)` | — | 由后往前的延迟 (0.3 − z) × step 秒；想更快就把 step 减到 0.4～0.6 |
| `riseK(t, rise, fold, z)` | — | 弹起进度（自己做特殊件时用） |
| `CutCard` | `item, position, rotation?, scale?, backCol?, visible?` | 不弹起的静态纸卡 |
| `HangingCard` | `item, x, y, z?, drop, lift?, threads?: number[], len?, bob?` | 吊线挂件（放 `backdrop`）：从上方 0.25 m 弹簧落下（`spring(·,7,.35)`） |
| `StickProp` | `item, x, z, height: 0～1, travel?` | 插在木棍上、从山后升起的太阳 / 月亮 |
| `Hinged` | `item, position, angle` | 绕左边开合的门 |
| `SkySlats` | `front, backImg（画布）, flipAt, n?=4, stagger?=0.28, flipBackAt?` | 天空翻板：一排竖条依次翻面（每片 0.7 秒 `eio`） |
| `Thread` | `len?, position?` | 细线 |

`ART` 里的剪纸（都返回 `CutItem`，尺寸单位米，锚点默认底边中点）：`hill(w,h,col,shade,seed,{bumps,dots})`、`lolliTree(h,col,shade,seed)`、`pine(h,col,shade,seed)`、`bush(w,h,col,shade,seed,berryCol?)`、`flower(h,petal,seed)`、`mushHouse(h)`、`door(h)`、`windowGlow(r)`、`sunOnStick(r,stick)`、`cloud(w,seed)`、`sign(w,text)`、`fence(w,h)`、`waveStrip(w,h,col,dark,seed,n)`、`boat(w,'sail'|'hull')`、`moon(r)`、`star(r,col?)`、`island(w)`、`mushroom(h,col,seed)`、`log(w)`、`fern(h,seed)`、`sketchTree(h)`、`sketchHouse(h)`、`leafBit(col)`、`bang()`；自己画：`ART.cut(w, h, (ctx, W, H) => {...}, {border?, ay?})`，画法用 `crescent`（月牙暗部）、`blob`（抖动椭圆）、`sh(ctx, fill, lw)`（填色 + 墨线）、`INK`。像素密度 `ART.PPM` = 5200 px/m，主线 9 px、细节线 5 px。

### 角色
| 名字 | 参数 | 说明 |
|---|---|---|
| `PaperKid` | `position, pose?: KidPose, facing?: ±1, backView?, height?=0.036, squash?, roll?, shadow?, groundY?` | 小纸人（叶子帽、蓝衣、翅膀）。转身 = `facing` 在 0.2 秒里从 1 到 −1（左右翻面），不要转 rotation.y |
| `KidPose` | `{walk, stride, armL, armR, flap, eyes: open/happy/wide/closed/dizzy, mouth: smile/open/o/grin/worried/determined, look: [x,y], blink, lean}` | 姿势量化到 1/40，不变不重画 |
| `walkPose(dist, moving)` | → `{pose, bounce}` | 步相按走过的距离推进（脚不打滑），弹跳 \|sin\| × 1.2 mm |
| `hop(t, t0, t1, h)` | → `{y, squash}` | 抛物线跳 + 起跳落地压扁 |
| `blinkAt(t, offset?)` | — | 每 3.7 秒眨眼 |
| `PaperCrumple` | `position, mood?, blink?, mouthOpen?, roll?` | 皱纸团怪 |
| `PaperPlane` | `position, yaw?, roll?, pitch?, fold?: 0～1, mood?` | 立体纸飞机（四个三角铰接，fold 0 摊平 → 1 折好） |
| `PaperWhale` | `position, happy?, roll?, width?` | 纸鲸鱼；`whaleSpoutY(width)` 喷水孔高度 |
| `PaperBoat` | `position, roll?, width?, children` | 船帆在后、船身在前，children（坐船的角色）在中间 |

### 粒子
`PaperParticles`：`kind: 'confetti' | 'puff' | 'sparkle' | 'motes' | 'stars'`、`at: [x,y,z]`（书页坐标）、`t0`、`dur?`、`count?`、`scale?`、`seed?`、`colors?`。confetti 彩纸喷泉（重力 0.16）、puff 落地白烟（0.55 s）、sparkle 开书金色闪光（加色）、motes 台灯光里的浮尘、stars 撞击星星。

### 2D 层
| 名字 | 参数 | 说明 |
|---|---|---|
| `PaperCaptions` | `captions: {text, from, to, sub?}[]` | 旁白字幕：底部居中，奶白字 + 9 px 深棕描边 + 软阴影；字幕框常驻只换字 |
| `SpeechBubble` | `at: [sx,sy], t0, t1, text, sub?, cps?=30` | 气泡（中文 cps 用 12～16） |
| `ChapterSign` | `t0, t1, ribbon, title, sub?, y?` | 章节吊牌，`y` 是牌子中心占画面高的比例（默认横屏 0.14、竖屏 0.2） |
| `ActionWord` | `t0, text, at, colors?` | 动作评价字（1.2 秒） |
| `Bang` | `t0, at` | 红色“！” |
| `TitleCard` | `t0, title, sub?, tag?, y?, fadeOutAt?` | 片头 / 片尾标题，叠在书桌镜头上 |

### 缓动（motion）
`seg(t,a,b)` 线性 0～1、`ss` smoothstep、`eio` 三次缓入缓出、`eo` / `ei`、`back(t, s)` 过冲、`spring(t, k, z)` 弹簧、`env(t, a, b, fi, fo)` 包络、`lerp`、`clamp`、`mulberry(seed)` 带种子随机、`track` 单调三次插值。

## 4. 注意

- `art()` 的 key 全片唯一（同 key 同图）；剪纸在第一次用时生成（画布操作），别在每帧换参数。
- 镜像道具不要用负缩放（正反面材质会对调），另画一张。
- 一张纸卡藏不住里面的东西：船、盒子这类用前后两张卡，东西夹中间（`PaperBoat` 就是这样）。
- 2D 层的锚点每帧用 `projectStage(c, width, height, …)` 现算，`c` 和传给 `PopupStage` 的是同一个。
- 画布里要分段时用 `<Sequence layout="none">`。
