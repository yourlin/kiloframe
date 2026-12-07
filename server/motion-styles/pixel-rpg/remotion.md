# 16-bit 像素 RPG：Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。本文件只讲组件库怎么对上那些规则。

## 开工前

- 先读做片手册 `core-director/SKILL.md（手册上一级目录）` 的第 4 节。
- 组件库在本目录 `kit/`。做片时它位于 `src/kit/pixel-rpg/`，镜头里这样引入：
  ```ts
  import { … } from "../../kit/pixel-rpg";
  ```
  所有组件都从 `index.ts` 导出。组件清单和接口在 `kit/SKILL.md`，写镜头前读完。
- 示范镜头在 `demo/D1～D3`，只用来学写法，不要照搬它们的角色、地名和台词。
- 单位：长度用原生像素（横屏 320×180，竖屏 180×320，放大 6 倍到 1080p）；时间用秒（`t = frame / fps`）。
- 文中【测】= 来自旧版引擎源码的数字；【推】= 这一版推断或新增的。

## 每镜怎么拼

一镜就是一个 `<PixelStage draw={…} captions={…} />`。`draw` 在原生像素缓冲 `fb` 上画，然后返回这一帧用哪张调色板（`Present`）。

```tsx
import { PixelStage, corridor, LUT, cyc, portraitHero } from "../../kit/pixel-rpg";
import { captionsOf } from "../../slate/captions";

export default function S01() {
  return (
    <PixelStage
      captions={captionsOf("01")}
      caption={{ skin: "snes", portrait: portraitHero("wistful") }}
      draw={({ fb, t }) => {
        corridor(fb, t, Math.round(t * 12), { x: 70 + 30 * t, pose: "walk" + cyc(t, 8, 4) });
        return { lut: LUT.faded };
      }}
    />
  );
}
```

- **不要在 `PixelStage` 外面叠 HTML 文字或图形**。字幕和片名也画进像素缓冲。
- `Present` 的字段：
  - `lut`：查找表，默认 `LUT.full`。
  - `lutB` + `pick(x,y)`：逐像素切到第二张表，用于回涨的抖动波。
  - `regions`：区域换表。
  - `post(u32,W,H)`：RGB 后期，用于马赛克、震动。
  - `u32`：直接给整帧 RGB，用于转场。
  - `captions:false`：这一帧不画字幕。
- `draw` 里不缓存跨帧状态，每帧都从 `t` / `frame` 重新算。精灵、字形这类纯函数结果可以缓存。
- 负数取模会索引到 undefined，要用 `mod(n, m)` / `cyc`。

## 风格规则 → 组件对照

### 分辨率与调色板

| 风格规则 | 实现 |
|---|---|
| 320×180 / 180×320 原生，最近邻 ×6 | `PixelStage` 按画面宽高自动建缓冲（`fb.w / fb.h`），每帧清成 `C.ink` |
| 索引色号 | `C.*`：`ink night dslate slate steel silver white`、`umber dbrown brown tan sand`、`rust clay orange amber yellow`、`crimson red hot pink rose plum`、`teal dgreen green lime`、`navy blue cyan`、`skin skinS` |
| 保护色 | `C.scarf / scarfD / scarfL`（红）、`C.xc / xb / xw / xd`（青）、`C.gold / goldD`（金）【推】 |
| 整张表一起换 | 在 `draw` 里返回 `{ lut }`。可用的表：`LUT.full / faded / gb4 / nes / nesKeep / c16 / c8 / c4 / c2` |
| 色深代表年代 | `LUT.gb4`（4 色）→ `LUT.nes`（8-bit 15 色）→ `LUT.full` |
| 4 色场景原生画 | 用 `GBI` 四个编号画在 160×90 的半分辨率缓冲上，再用 `blitDouble(fb, half)` ×2 贴回。不要事后量化 |
| 褪色 7 阶蓝灰 | `LUT.faded`，已经是亮度加 gamma |
| 塌缩序列 | `COLLAPSE = ["full","c16","c8","c4","c2","faded"]`，每 0.9 秒一级 |
| 回涨抖动波 | `{ lut: LUT.faded, lutB: LUT.full, pick: floodPick(cx, cy, R) }`，R 在 1.3 秒内从 0 涨到 360 |
| 4 级步进淡入淡出 / 压暗 / 提白 | `darken(lut, f)` / `whiten(lut, f)`（f 0..1，自动量化成 4 级） |
| 有序抖动 | `bayer(x,y)` / `bayer8(x,y)`、`fb.dither`、`fb.gradV`；确定性随机用 `hash(x,y,z)` |

### 光

| 风格规则 | 实现 |
|---|---|
| 提亮 / 压暗一级 | `LIGHT[i]` / `DARK[i]`；区域压暗用 `shade(fb,x,y,w,h,f)` |
| Bayer 同心光晕 | `glow(fb, cx, cy, R, k, sy)`。中心 2 级、外圈 1 级，R 16～30 |
| 棋盘格光束 | `shaft(fb, x0, y0, y1, w=18, slope=.62)` |
| 火把 | `torch` / `torchGlow`。先画完所有东西再叠光晕 |
| 低色深火光 | `warmLight(fb, fx, fy, R)`。不要用普通提亮 |
| 脚下影子 | `shadowBlob(fb, cx, y, r)` |

### 角色、头像、道具

| 风格规则 | 实现 |
|---|---|
| 骨架角色、三阶明暗、内外描边 | `drawChar(id, pose, {t, flat?, scarf?, wind?})` → 48×48 精灵，原点是脚底中心。贴图：`fb.blit(s, x - s.ox, floorY - s.oy, flip)`，`flip` = 面向左 |
| 8-bit 去高光阶 | `drawChar` 的 `flat: true` + `LUT.nes` |
| 现成角色 | `"hero"`、`"mage"` |
| 新角色 / 新材质 | `defineChar(id, CharDef)`（换头型字符画和材质）；`defineMat(name, [描线,暗,中,亮])` |
| 姿势 | 侧面：`idle breathe walk0..3 ready attack hurt lookup push grip cast kneel sit sitlean`。正 / 背：`front back backlook backbreathe backpush backwalk0..1` |
| 走路 8 fps 四帧 | `cyc(t, 8, 4)` |
| 围巾 3 帧步进 | `scarfTail` / `scarfTailBack`，默认保护红 |
| 4 色年代小孩 | `kidHero(f)`、`kidMage(f)`、`kidMagePoint()` |
| 32×32 头像 | `portraitHero(expr, recolor?)`，表情 `neutral wistful smile sad determined`；同伴用 `portraitMage(expr)`，8-bit 版用 `portraitMage8()`。存档位迷你头像用 `miniHeads.hero / .mage` |
| 旋转水晶、光环、石台、石门 | `crystal(frame, gold?)`（`cyc(t,8,8)`；旧文档里写作 `crystalSprite`）、`halo`、`pedestal`、`door(fb,x0,y0,w,h,open,t)` |
| 新道具 | `sprFromRows(rows, map)` 画字符画 |
| 透明图层 | `layer(w,h)`：先画窗口、片名，再拷回 |

### 界面与文字

| 风格规则 | 实现 |
|---|---|
| 窗口皮肤 | `win(fb, x, y, w, h, skin)`，`skin` 取 `"snes" / "nes" / "gb"` |
| 对话框（0.25 秒长开再打字） | `dialog(...)`。常驻框用 `open:false` |
| 顶部战报窗 | `battleMsg(fb, s, t, skin?)` |
| 菜单 + 手形光标 | `menu(fb, x, y, items, cursor, t, {pressed, bob, w})`。犹豫时 `bob:false`；`cursor` 用小数表示移动中 |
| 光标 / SAVE·QUIT 小菜单 | `hand`、`saveMenu` |
| 存档位 | `fileList(...)` 返回缩略图 `Region[]`，交给 `regions`；每格用 `SaveFile.lut` |
| 队伍状态、名字变灰 | `statusWin(fb, x, y, rows, w=150)`，`ko: true` |
| 数值条 | `bar(...)` |
| 升级、获得道具 | `levelUp`、`itemGet` |
| 窗口滑入 | `slideIn`，或用 `eo` 手算整数像素 |
| 片名 | `titleCard(fb, alpha, 行)`（alpha 0.9 秒升到 1、0.6 秒降回 0）；底层是 `textOutlined(..., sc=2)` |
| 画字 | `text(fb, s, x, y, col, shadow?, sc?)`、`textW`、`wrap`、`lineH`（拉丁 12 / 中文 14）、`hasCJK` |

画字注意：`text` 的 y 是拉丁大写字母的顶，中文字形比它高 3 像素。自绘窗口里，中文行距 ≥ 14，上边距 ≥ 9，数值条的 y 再加 2 左右。

### 字幕

- 字幕组件就是 `PixelStage` 的 `captions={captionsOf("NN")}`，内部用 `captionBox`。它在第一句出现时长开一次，之后常驻只换字。
- `caption` 选项：
  - `skin`：`"gb" | "nes" | "snes"`
  - `portrait`、`name`、`cps`、`x/y/w`
  - `lut`：比如设成 `LUT.full`，画面褪色时字幕仍保持鲜艳
  - `persistent`：默认 true，没有句子时也留空框
- 字幕画在最上层，不受 `post` 里的马赛克和震动影响。白闪那几帧返回 `captions: false`。

### 镜头和场景

| 镜头 | 实现 |
|---|---|
| 横卷 + 视差 | `corridor(fb, t, camX, {x, pose})`，cam 用 `eio` 缓入缓出 |
| 仰摇 | `doorScene` 的 `camY` |
| 战斗 | `battle` + `battleMsg` + `battleUI` |
| 篝火 / 村庄 | `campfire`、`village` |

### 转场

**跨镜转场**由平台插入：Root 的 `TransitionSeries` 按分镜 `storyboard.scenes[].transition`（不写则用 kit.json `transitions.default` = `blockWipe`）从 kit 的 `PRESENTATIONS` 取演示组件，长度 `TRANSITION_FRAMES`（24 帧 = 0.8 s）。可选：`blockWipe`（10 原生像素的方块按对角线顺序换成下一镜）、`pixelDissolve`（方块按固定种子随机换）。整块换，没有透明度。
- 转场期间上一镜**停在最后一帧**、下一镜从第 0 帧开始播：`draw` 里**不要**在镜头结尾做 `darken` / 白闪收尾、在开头 `whiten` 淡入，最后一帧要是完整画面。下一镜开头约 0.4 秒会被方块部分盖住，这段里不放对话框文字。
- 字幕框在最后一句说完 0.6 秒后自己消失（`caption.persistent: true` 才留到结尾，只给单镜预览用）。

**镜内转场**（同一镜里换画面）两边都要画。先用 `snap(W, H, paint, lut)` 分别得到 A、B 的 RGB，再交给下面的函数，最后返回 `{ u32 }`：
- `thumbExpand`：缩略图放大 + 马赛克
- `mosaicCross`：马赛克交叉
- `encounterSwirl`：遇敌旋涡

其他：
- 白闪：`whiten(LUT.full, 1)` 停 2～3 帧。
- 震动：`shake`，经由 `post`。
- 缓动：`ss`、`eo`、`eio`、`clamp`、`lerp`。

## 竖屏

- `PixelStage` 自动建 180×320 缓冲。对话框、窗口、片名、`corridor`、`doorScene` 都按 `fb.w / fb.h` 排版。
- 按 320×180 构图的场景，用 `landBand` 放成一条横带：
  ```ts
  landBand(fb, f => campfire(f, t, lt), { y?, srcX? })
  ```
  带子外铺 `C.ink` 或同一场景的天空色。

## 不要用 / 不要这样做

- 不要在 `PixelStage` 外叠任何 HTML / CSS 文字、图形、opacity 动画、transform 缩放或旋转（平台的跨镜方块转场是对齐像素网格的整块裁切，不算）。
- 不要用 CSS / Remotion 的 `interpolate` 做透明度淡入淡出。要用 `darken` / `whiten` 或换表。
- 不要把全彩画面量化成 4 色。要用 `GBI` + `blitDouble` + `LUT.gb4`。
- 低色深火光不要用 `LIGHT` 普通提亮，要用 `warmLight`。
- 不要接外部图片素材，本组件库全部程序化绘制。

## 尚未做成通用组件

- 芯片音乐 / 音效不在组件库里，声音由平台处理。
- 两段示范叙事只留了场景参数开关：
  - `campfire` 的 `wrapAt`：围巾绕到另一人脖子上
  - `battle` 的 `scarfOnly`：KO 后只剩围巾
