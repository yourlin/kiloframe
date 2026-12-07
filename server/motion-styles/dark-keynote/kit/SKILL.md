---
name: remotion-dark-keynote
description: 「暗色科技发布」Remotion 组件库的组件清单和接口：舞台、网格、2.5D 摄影机、面板、光标、UI 元件、吸附飞行、光扫揭幕、转身、乱码滚数字、CRT 收起、产品窗口、字幕气泡。
---

# dark-keynote 组件库

做片时在 `src/kit/dark-keynote/`，镜头里 `import { … } from "../../kit/dark-keynote";`。全部按 `useCurrentFrame()` 计算，可任意跳帧；时间参数一律是**秒**（镜头内 `T.t`），尺寸一律是**像素**。旧版数字都是 1080p 横屏的，用 `useStage().u`（短边 / 1080）乘上去，横竖屏都能用。

## 1. 镜头标准写法

```tsx
import React from "react";
import { KeynoteShot, Stage, Panel, Caret, TypeLine, caretPose, KeynoteCaptions, useShotTime, useStage, back, seg, PAL } from "../../kit/dark-keynote";
import { captionsOf } from "../../slate/captions";

export default function Shot() {
  const T = useShotTime();                 // T.t 秒、T.f 帧、T.dur 总秒数、T.p(a, d, ease)
  const { W, H, u } = useStage();
  const cp = caretPose(T.t, { blinkFrom: 0, solid: [[0.4, 1.6]] });
  const p = back(seg(T.t, 1.0, 1.25));     // 落位：快出、小过冲、马上停稳
  return (
    <KeynoteShot accent="#B7F34A">          {/* 唯一强调色 */}
      <Stage>                               {/* 舞台底 + 网格 + 暗角（children 在暗角下面） */}
        <Panel x={W * 0.3} y={H * 0.35 + (1 - p) * 34 * u} w={W * 0.4} h={H * 0.3} r={14 * u} />
        <TypeLine x={W * 0.34} y={H * 0.5} text="一句话。" t={T.t} start={0.4} px={48 * u} caret={cp} />
      </Stage>
      <KeynoteCaptions captions={captionsOf("01")} />   {/* 永远最上层 */}
    </KeynoteShot>
  );
}
```

图层顺序：`KeynoteShot` → `StageBg` / `Grid`（或 `Stage`）→ 内容（`CamLayer` 们、`LightReveal`）→ `Vignette` → `KeynoteCaptions`。

## 2. 主题和工具（theme.ts、motion.ts）

| 名字 | 说明 |
|---|---|
| `PAL` | `bg0 #0A0B0F` `bg1 #151822` `surf #12151C` `surf2 #1A1E28` `surf3 #222734` `line` 8% 白 `hi` 7% 白 `text #E8EAF0` `dim #8A90A0` `mute #5C6272` `red #FF5A5F`（问题色）`cool #3B4CCA` `ink`（强调色上的深色字） |
| `ACCENTS` | `lime #B7F34A`（默认）、`violet #8B7CFF`、`orange #FF7A1A` |
| `FLOW` | 三股流向色 `#C9D3E6` `#F2A65A` `#7E95FF`，只用在运动中（光尾） |
| `FONT.ui / disp / mono` | 都是 Noto Sans CJK SC |
| `monoStyle(px, weight=600, tracking=0.15)` | 等宽标签的 CSS：大写、宽字距、等宽数字。文件名、状态文字传 `tracking≈0.02` 再覆盖 `textTransform: "none"` |
| `useAccent()` | 当前强调色 |
| `useStage()` | `{W, H, u, portrait, cx, cy}` |
| `rgba(hex, a)`、`mix(h1, h2, t)` | 颜色工具 |
| `clamp lerp seg ss eo ei eio` | 夹紧、插值、区间进度、平滑阶跃、三次缓出 / 缓入 / 缓入缓出 |
| `back(t, s=1.3)` | **标准落位缓动**：快出、一点过冲、马上停稳 |
| `spring01(t, w=9, z=0.42)` | 阻尼弹簧 0→1 |
| `hash(x)`、`rnd(seed)` | 确定性随机（不要用 Math.random） |
| `TIMING` | `beat 0.5` `s16 0.125` `bar 2` `blink 0.5` `toastIn 0.25` `spawn{drop .3, fling .3, slide .3, pop .3}`（任何动作不短于 0.25 秒） `fly [.26,.4]` `reveal 1.3` `crt 0.22` `windUp 0.5` |
| `keys(t, [[秒, 值]…], ease=eio)` | 多段关键帧 |
| `zoomKeys(t, [[秒, 倍数]…], ease)` | **对数空间**的缩放关键帧：后拉、推进、钻进都用它 |
| `useShotTime()` | `{t, f, fps, dur, p(a, d, ease), beat(n), blink(t0)}` |

## 3. 舞台（Stage.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `KeynoteShot` | `accent?: string` | 镜头外壳：底色、字体、强调色 |
| `StageBg` | `lift?=1` `cool?=1` `dark?=0` | 近黑舞台：上中提亮、右上 8% 冷光 |
| `Grid` | `ox? oy?`（原点屏幕位置）`scale?` `alpha?` `module?` `rect?` `rot?` | 发丝网格 48px，3.2% / 每 4 根 6%。跟摄影机时：`const g0 = cam.proj(W/2, H/2)`，传 `ox={g0.x} oy={g0.y} scale={g0.s} rot={cam.rot}` |
| `Glow` | `x y r color a blend?` | 柔和径向光池 |
| `Vignette` | `a?=0.55` | 四角暗角 |
| `Stage` | `StageBg` 的参数 + `grid?: GridProps \| false` `vignette?` `children` | 底 + 网格 + 内容 + 暗角 |

## 4. 摄影机（camera.tsx）

| 名字 | 说明 |
|---|---|
| `useCamera({x, y, zoom, rot, sx, sy})` → `cam` | 看向世界点 (x, y)（世界坐标 = 画面像素），`zoom` 桌面放大倍数，`rot` 荷兰角（弧度），`sx/sy` 抖动像素 |
| `cam.proj(x, y, z)` | 世界点 → `{x, y, s}` 屏幕位置和缩放（穿过镜头返回 null） |
| `cam.scaleAt(z)` | 深度 z 的缩放：`1 / (1/zoom − z)` |
| `<CamLayer cam z? dof?>` | 子元素放进深度 z 的世界平面（子元素按世界坐标绝对定位）。z>0 朝镜头，视差更大；`dof≈6` 时靠近镜头放大的层自动虚化 |
| `shake(t, amp)` → `{sx, sy}` | 手持晃动，只给混乱段 |

## 5. 面板和光标（Surface.tsx）

| 组件 | 参数 | 说明 |
|---|---|---|
| `Panel` | `x y w h r?=14 fill? shadow? cheap? hi? alpha? stroke? style? children` | 圆角面板（左上锚点），子元素相对面板定位 |
| `LitShape` | `d bbox accent? color? glowR? sweep? alpha?` | 任意 SVG 路径画成本风格：暗色抬起面，或 `accent` 强调色发光实心；`sweep` 0~1 一道光带扫过 |
| `sparklePath(cx, cy, r, k?, rot?)`、`roundRectPath(x, y, w, h, r)` | 路径字符串 |
| `Trail` | `pts: [x,y][] color? width?=6 alpha? caretH?` | 渐隐光尾（叠加发光），旧→新 |
| `Caret` | `x y h sx? sy? on? glow? color? alpha? wr?` | 光标（中心锚点） |
| `BrandMark` | `x y s on? alpha?` | 品牌标志：圆角方块 + 光标 |
| `Wordmark` | `x y px text on? color?` | 产品名 + 光标 |
| `useSvgId(prefix)` | SVG 渐变、滤镜的唯一 id |

## 6. UI 元件（ui.tsx）——全部原创，不画系统按钮、菜单栏、程序坞

| 组件 | 参数 | 说明 |
|---|---|---|
| `AppIcon` | `x y s k` | 7 种彩色渐变小图标（0 气泡 1 日历 2 铃 3 星 4 信封 5 心 6 齿轮），左上锚点 |
| `Badge` | `x y text s?` | 红角标（中心锚点，问题色） |
| `Notif` | `x y w h app? title? body? time? badge? cheap? alpha?` | 通知卡 |
| `FileIcon` | `x y s? name? ext? tint? label? cheap?` | 折角文件图标，中心锚点，s=1 是 44×56 |
| `Photo` | `x y w h seed? border? cheap? r?` | 程序化风景缩略图 |
| `WindowBox` | `x y w h title? app? kind? seed? scroll? tabs? r? bar? cheap? alpha? children` | 普通窗口，`kind`: note / inbox / browser / sheet / chat / viewer / code |
| `StorageBar` | `x y w h p label? value?` | 存储条，p>0.85 变红 |
| `Tile` | `x y s lit? alpha? children` | 统一格子（中心锚点，圆角 20%），`lit` 描边亮成强调色 |
| `Skeleton` | `s` | 格子里的骨架占位 |
| `Check` | `x y r? p?` | 强调色圆勾，p 0~1 弹出 |
| `AccentPill` | `x y w h text glow?` | 强调色按钮（产品的动作） |
| `SegTabs` | `x y items active? px?` | 分段标签 |
| `StatusDot` | `x y r?` | 发光状态点 |
| `ThingView` | `thing: {kind: "file"\|"photo"\|"notif"\|"window", seed, label?, body?}` `x y s? rot? morph? tile? alpha?` | 通用元件（中心锚点）；`morph` 0→1 变成统一格子 |
| `TileOf` | `thing s alpha? lit?` | 一件东西归位后的格子样子（中心在 0,0，外面套一个绝对定位的 div） |

## 7. 手法（fx.tsx）

| 名字 | 说明 |
|---|---|
| `snapGrid(cols, rows, tile, gap, x0, y0)` → `Slot[]` | 网格槽位（中心点） |
| `assignInOrder(items, slots)` | 按 y、x 顺序填槽，不交叉。每一类用自己那几行的 slots 各调一次 |
| `flyPose(from, to, p, {over=1.35, bend=0.18})` → `{x, y, rot, s, morph}` | 吸附飞行：弧线 + 终点切线过冲 + 旋转弹簧归零。**同一类 bend 同号** |
| `flyDur(dist, ref=1200)` | 0.26~0.40 秒 |
| `flyTrail(from, to, p, {bend, n=9, span})` | 光尾点，传给 `<Trail color={FLOW[i]}>` |
| `spawnPose(kind, 出场后秒数, {dir, u, seed})` → `{dx, dy, rot, s, alpha}` | 分类型出场：`drop` 文件、`fling` 照片、`slide` 通知、`pop` 窗口 |
| `accelTimes(n, t0, t1, power?, grid?)` | 越来越密的出场时间，吸附十六分音符 |
| `tremble(t, amp, k)` | 绷紧时 ±amp 像素颤动（冻结前 0.5~1 秒，amp≈2.4u） |
| `caretPose(t, {blinkFrom, solid, shoves, windUp, press})` → `{on, sx, sy, dx}` | 光标表演：眨眼、常亮、被挤、蓄力、按下、弹回 |
| `typeTimes(start, text, dt?)`、`<TypeLine x y text t start dt? px weight? color? caret? caretRatio? align?>` | 光标在画面里打字（打出来的字就是字幕，字幕里不再重复）；每个字在 `TYPE_FADE` 0.2 秒里淡入升起、占位宽度同步长出（光标跟着滑过去，不是一帧跳一个字宽），光标眨眼边缘 0.1 秒渐变 |
| `<LightReveal p base?=0.07 angle?=0.62 soft?=700 band?=360 glint?=0.2 w? h?>` | 光扫揭幕，子元素画三次。soft、band 乘 u |
| `<SweepBand p angle? a?=0.045>` | 背景里同步的斜光带 |
| `<Turn cx cy w h s? rotY dist?=2.2>` | 平板绕 Y 轴转身（rotY 弧度，≤0.42） |
| `locksRightToLeft(text, start, step=0.125)`、`<Scramble text t locks start? px weight? color? colorOf? tracking? style?>` | 乱码滚数字 |
| `crtOff(p)` → `{transform, filter, opacity}` | CRT 关机：套在真实面板外层（`transformOrigin` 设成收进去的那一点） |
| `retract(t, start, k, beat?, dur?)` | 一拍收走一件的进度 |
| `<RimLight x y w h r? a>` | 收起前窗口边亮成强调色 |

## 8. 产品窗口（product.tsx）

`PRODUCT_WIN = {w:1920, h:1080, bar:72, side:360, status:56, r:26}`（窗口内坐标）。

`<ProductWindow name tabs? action? sidebar? status? statusRight? appear? out? markOn? children>`：标题栏（标志 + 名字 + 分段标签 + 强调色按钮）、侧栏、状态栏、内容区。`appear` 0→1 三个部件滑入；`out=[侧栏, 状态栏, 标题栏]` 各 0~1，配 `retract()` 一拍收一件。外面用 `Turn`（转身、缩放）或 `CamLayer`（推进）放进画面。`SideLabel {y, text}`、`SideRow {y, label, count?, active?, icon?, right?}` 用来排侧栏。

## 9. 字幕（Captions.tsx）

- `<KeynoteCaptions captions={captionsOf("NN")} dense?>`：底部居中胶囊，框常驻只换字，宽度取这一镜最长的一句。`dense` 0~1 在画面乱时加深底色。
- `<Toast text a? dense? width? px?>`：单个气泡。
- 竖屏时气泡离底 220u，最宽 90% W；横屏离底 72u，最宽 80% W。
