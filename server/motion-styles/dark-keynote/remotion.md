# 暗色科技发布 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。这里只讲：用组件库里的哪个组件实现哪条规则、每镜怎么拼、import 路径、哪些不要用、示范镜头在哪。

## 0. 动手前

- 先读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
- 组件库源码在 `kit/`，做片时在 `src/kit/dark-keynote/`。镜头里：`import { … } from "../../kit/dark-keynote";`
- **组件清单、参数和标准写法在 `kit/SKILL.md`，写镜头前读完。**
- 示范镜头 `demo/D1~D3/index.tsx` 只用来学写法，不要照搬它们的产品、文案和镜头。D3 有大数字 + 0~1 秒标尺的写法。
- 所有组件按 `useCurrentFrame()` 计算，可任意跳帧；时间参数是**秒**（镜头内 `T.t`），尺寸是**像素**，一律乘 `useStage().u`（短边 / 1080）。确定性随机用 `hash` / `rnd`，不要用 `Math.random`。
- 本画风没有图片素材，`kit-public/` 为空。

## 1. 每镜怎么拼

图层顺序：`KeynoteShot` → `StageBg` + `Grid`（或直接 `Stage`）→ 内容（`CamLayer` 们、`LightReveal`）→ `Vignette` → `KeynoteCaptions`（永远最上层）。

```tsx
import React from "react";
import { KeynoteShot, Stage, Panel, TypeLine, caretPose, KeynoteCaptions, useShotTime, useStage, back, seg } from "../../kit/dark-keynote";
import { captionsOf } from "../../slate/captions";

export default function Shot() {
  const T = useShotTime();
  const { W, H, u } = useStage();
  const cp = caretPose(T.t, { blinkFrom: 0, solid: [[0.4, 1.6]] });
  const p = back(seg(T.t, 1.0, 1.25));
  return (
    <KeynoteShot accent="#B7F34A">
      <Stage>
        <Panel x={W * 0.3} y={H * 0.35 + (1 - p) * 34 * u} w={W * 0.4} h={H * 0.3} r={14 * u} />
        <TypeLine x={W * 0.34} y={H * 0.5} text="一句话。" t={T.t} start={0.4} px={48 * u} caret={cp} />
      </Stage>
      <KeynoteCaptions captions={captionsOf("01")} />
    </KeynoteShot>
  );
}
```

- 网格跟摄影机：`const g0 = cam.proj(W/2, H/2)`，给 `Grid` 传 `ox={g0.x} oy={g0.y} scale={g0.s} rot={cam.rot}`。插入镜头 `scale` 1.4、`alpha` 0.8。
- 跨镜转场由平台插入（见第 5 节前的「跨镜转场」）；上一镜收进的元素位置，要和下一镜开头展开的位置对上。

## 2. 风格规则 → 组件

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 唯一强调色 | `<KeynoteShot accent>`，取 `ACCENTS.lime / violet / orange` 或品牌色；组件里用 `useAccent()` 取 |
| 色板 | `PAL`（`bg0 bg1 surf surf2 surf3 line hi text dim mute red cool ink`），`FLOW` 三股流向色；`rgba` / `mix` 工具 |
| 近黑舞台 + 冷光 + 暗角 | `StageBg`（`lift` `cool` `dark`）+ `Vignette a≈0.55`；额外光池 `Glow` |
| 发丝网格 | `Grid`（48px，3.2% / 每 4 根 6%） |
| 三级面板 | `Panel`（`fill` 选三级，`shadow`、`hi`、`stroke`）；任意形状用 `LitShape`，路径用 `roundRectPath` / `sparklePath` |
| 界面元件 | `ui.tsx`：`AppIcon` `Badge` `Notif` `FileIcon` `Photo` `WindowBox`（kind: note / inbox / browser / sheet / chat / viewer / code）`StorageBar` `Tile` `Skeleton` `Check` `AccentPill` `SegTabs` `StatusDot` `ThingView` `TileOf` |
| 品牌标志 / 字标 | `BrandMark` / `Wordmark`，只换产品名 |
| 字体 | `FONT.ui / disp / mono`（都是 Noto Sans CJK SC）；标签用 `monoStyle(px, 600, 0.15)`，文件名、状态文字传 `tracking≈0.02` 再覆盖 `textTransform: "none"` |
| 节拍与时长 | `TIMING`（`beat .5` `s16 .125` `bar 2` `blink .5` `toastIn .25` `spawn{drop,fling,slide,pop}=.3` `fly [.26,.4]` `reveal 1.3` `crt .22` `windUp .5`）；`useShotTime()` 的 `beat(n)`、`blink(t0)` |
| 落位缓动 | `back(t, 1.3)`；推拉 `eio`；退出 `ei`；其他 `eo` `ss` `spring01`；区间进度 `seg`，多段关键帧 `keys` |
| 对数空间缩放 | `zoomKeys(t, [[秒, 倍数]…], ease)` |
| 2.5D 摄影机 / 景深 | `useCamera({x, y, zoom, rot, sx, sy})`、`cam.proj`、`cam.scaleAt`、`<CamLayer cam z dof≈6>` |
| 荷兰角 / 手持晃动（只混乱段） | `useCamera` 的 `rot`；`shake(t, amp)` 给 `sx/sy` |
| 分类型出场 / 颤动 | `spawnPose(kind, 出场后秒数, {dir, u, seed})`；`tremble` |
| 生成式堆积 | `ThingView` + `accelTimes` + `spawnPose` |
| 吸附网格 / 类型流 | `snapGrid` → 每类用自己那几行的 slots 调一次 `assignInOrder` → `flyPose(from, to, p, {over: 1.35, bend})`（同一类 `bend` 同号）+ `flyDur(dist)` + `flyTrail` 传给 `<Trail color={FLOW[i]}>`；格子 `Tile lit` |
| 光标表演 | `Caret` + `caretPose`（眨眼、常亮区间、被挤、蓄力、按下、弹回） |
| 打字 | `TypeLine`（每字 0.2 秒淡入升起，光标跟随） |
| 光扫揭幕 | `LightReveal` + `SweepBand` + 窗口背后 `Glow`（`#6F82C8`，10%） |
| 产品转身 | `Turn`（−24°→0°，rotY ≤ 0.42）；窗口放大用 `Turn` 的 `s` 或 `CamLayer` zoom 1.3~5 |
| 乱码滚数字 | `Scramble` + `locksRightToLeft` |
| 收起 | `retract` 逐件收 → `RimLight` → `crtOff`（套在真画面外层） |
| 插入镜头素材 | `WindowBox kind="browser" tabs`、`Badge s≈6`、`StorageBar` |
| 字幕 | `KeynoteCaptions`（混乱段 `dense`），竖屏位置组件自动处理 |

## 3. 字幕

- 每镜都放 `<KeynoteCaptions captions={captionsOf("镜号")} />`，放在最上层（示范镜头里没放，做片时必须放）。
- `TypeLine` 打出来的那句，字幕里留空或跳过。
- 字幕出现时内容整体抬高约 25u；大数字那一屏不放 `KeynoteCaptions`。

## 4. 性能和坑

- `LightReveal` 会把子元素画三次：里面别放几百个带模糊阴影的元件，给 `Panel` / `Notif` / `FileIcon` / `Photo` / `WindowBox` 开 `cheap`（只偏移不模糊）。几百个元件同屏时同理。
- 给半透明的东西做 `Turn` 会出现竖向接缝 → 先画不透明的面，再在屏幕空间用 `LightReveal` 打光。
- 就近吸附看起来像闪烁 → 不要自己写最近槽位分配，用 `assignInOrder` 按类分行。
- 元件数和 `snapGrid` 槽位数不一致会留洞 → 生成后按槽位数裁剪或补齐。
- 「关闭」不要用平涂色块，用 `crtOff` 包住真实画面。
- 窗口内容太单调时放 `TileOf` / `ThingView` 作彩色点缀。
- 动作时长不要低于 `TIMING` 里的 0.25 秒下限。

## 跨镜转场

- 镜头之间的转场由平台插入：Root 的 `TransitionSeries` 按分镜 `storyboard.scenes[].transition`（不写则用 kit.json `transitions.default` = `irisExpand`）从 kit 的 `PRESENTATIONS` 取演示组件，长度 `TRANSITION_FRAMES`（15 帧 = 一拍）。可选：`irisExpand`（下一镜从中心一个元件展开成整幅）、`collapseOut`（上一镜像老电视关机压成一条线再缩成一点）。没有淡入淡出和黑帧。
- 转场期间上一镜**停在最后一帧**、下一镜从第 0 帧开始播：镜头组件**不要**自己在结尾做 `crtOff` / 淡出、在开头淡入，最后一帧要是完整画面（收起部件可以收到只剩窗口，但别收成空）。下一镜开头约 0.4 秒会被转场部分遮住，这段里不放关键文字。
- 另有平台通用转场 `fade`、`dipWhite`、`dipBlack`、`slide`、`slideUp`、`wipe`、`zoomIn`（formats.md），画风自带的优先，制作模式要求闪白、推入这类节奏时再用。
- `KeynoteCaptions` 在最后一句说完 0.6 秒后自己消失。

## 5. 不要用

- 不要自己画系统按钮、菜单栏、程序坞，也不要往 `WindowBox` 里塞真实应用截图或图标。
- 不要在镜头里自己写 `TransitionSeries`，也不要在镜头代码里自己做淡入淡出或插黑帧；跨镜转场只由平台按分镜 `transition` 插入（画风自带的优先，制作模式要求节奏时可用平台通用转场）。
- 不要引入颗粒、噪点、扫描线类的滤镜或叠层。
- 不要用图表组件画数据，关键数字一律走 `Scramble`。
- 不要外部图片；`kit-public/` 为空，若引入 AI 生图，只放进 `Photo` / `WindowBox kind="viewer"` / `Notif` 头像这类小容器里（见 gen.treatment）。

## 6. 竖屏【推】

- 尺寸全部乘 `u`（竖屏 u = 宽 / 1080），位置用 `W`、`H` 比例写；`useStage().portrait` 判断。
- 产品窗口 `s = 0.8 × min(W/1920, H/1080)`，偏小时改用 `CamLayer` 钻进去 ×2~3。
- `snapGrid` 改成列少行多（例如 7 列）。
- `KeynoteCaptions` 竖屏自动离底 220u、最宽 90% W。
