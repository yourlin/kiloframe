---
name: microgame-kit
description: 「微游戏快闪」组件库接口（src/kit/microgame/）：设计画布、主舞台、HUD（引线、命令词、结果章、生命板、字幕牌）、两位角色、七种媒介外框、转场（电视推进、老虎机、翻牌、按钮特写、即时回放、抽帧）。
---

# microgame 组件库接口

镜头里统一 `import { … } from "../../kit/microgame";`。全部组件只由 `useCurrentFrame()` 驱动，没有 CSS 动画、`Math.random`、外部地址。

## 0. 坐标和外壳

- **设计画布**：横屏 1920×1080，竖屏 1080×1920（按视频宽高自动判断）。所有 x、y、字号、线宽都写设计画布像素。
- `useDesign(): { W, H, portrait, scale }`。
- `<MicroShot bg?>`：镜头外壳，每镜最外层。里面按书写顺序从下到上叠层。
- `<Layer>`：一层全画布 SVG。`<Box>`：一层全画布 HTML（媒介外框自己就是 Box）。
- `<Scaled x y s rot? flip?>`：局部缩放（描边线宽自动保持屏幕恒定），角色和图标在它里面画。
- `useT(): { f, fps, t, dur, s(sec)→frame }`：镜头内时间。**放进 `<Sequence>` 的子组件里 `dur` 仍是整镜时长**，需要关长时显式传。

## 1. 基础件（toon）

| 名称 | 说明 |
|---|---|
| `circ(x,y,r)` `ell(x,y,rx,ry,rot?)` `rrect(x,y,w,h,r)` `poly(pts, closed?)` `smooth(pts, closed?)` `burst(x,y,rx,ry,n?,inner?)` | 路径字符串（SVG d） |
| `limb(x,y,l1,l2,a1,a2)` / `ik(x,y,l1,l2,tx,ty,bend)` | 两段肢体：角度式 / 目标式（够不着自动拉长，卡通橡皮臂） |
| `<Part d fill shade? sh=9 lw=7 stroke? rule?>{高光}</Part>` | **主舞台的核心画法**：阴影色打底，裁剪内把亮面向左上挪 sh 像素，右下留出硬阴影月牙，再描 7px 墨边。children 是裁剪在形状内部的高光、花纹 |
| `<Tube pts w fill>` | 描边管子（手臂、腿） |
| `<Line pts px col? dash?>` `<Dot x y r col>` | 墨线、圆点 |
| `<Outlined text x y size weight? fill stroke lw shadow? sd? anchor? base? ls? glow?>` | 描边粗体字：投影层（同色描边+填充，偏移 sd）→ 可选辉光 → 墨描边 → 填充 |

## 2. 主舞台（Stage）

`useStageLayout()` 给出各件位置（横屏照旧版；竖屏：电视改 9:16 竖屏 450×800、关卡牌和生命板并排在灯牌下、主持人和讲台在地板上）。

```tsx
<HomeStage
  cam={stageCam(t, dur, { inDur: 0.33, outDur: 0.25 })}   // 0 全景 → 1 电视满屏
  screen={<Freeze frame={上一关最后一帧}><上一关 /></Freeze>} // 电视里的画面（全画布镜头，自动缩小）
  lives={2} crack={[2, 0..1]} blink={0..1} stage={3}
  marquee="灯牌文字" title={0..1 逐字点亮} sub?="灯牌下的小字"
  host={{ pose, face, hand, press }} hero?={{ pose, face, ant }} press?={0..1}
  dark?={最后一条命} confetti?={开始秒数} stamp?={{ ok, lt }} podiumLabel?="5" />
```

| 组件 | 参数 |
|---|---|
| `HomeStage` | 见上。固定正面对称机位，只有记分牌在变 |
| `TVCam u` | 推进电视的摄像机（HomeStage 内部已用；自己拼舞台时包住所有层） |
| `Sunburst t dark? n=28` | 放射背景，每秒转 0.12 弧度，中心品红径向光 |
| `Spots t dark? spotX?` | 两束粉/青摇摆光；dark 时只剩一束顶光 |
| `StageFloor` | 透视格线地板 + 品红椭圆台 |
| `Marquee t text lit? sub?` | 灯牌：34 个追逐灯泡（每秒 8 步，每 3 个灭 1 个），逐字点亮（亮字暖黄辉光） |
| `TVSet` / `TVScreen children` | 电视机身 / 屏幕（children = 全画布镜头） |
| `Podium press? label?` | 讲台 + 大红按钮 |
| `Confetti t t0 n? seed?` | 彩纸 |
| `stageCam(t, dur, {inDur, outDur, fromTV, toTV})` | 舞台段的机位曲线：开头缩回（缓出），结尾推进（缓入） |

## 3. HUD

| 组件 | 参数 |
|---|---|
| `CommandWord text lt hold? size? burst? noTag?` | 命令词。`lt` = 砸入后的秒数。0.12 秒 1.9→0.92（缓出）、0.08 秒回 1.0、停 `hold`、0.22 秒缩成左上角标（拉丁 0.3 倍、中文 0.36 倍）。`noTag` = 一次性横幅，停留后 0.15 秒放大淡出。自带 Layer |
| `Fuse p beats t? boss? launch?` | 引线：p = 进度，beats = 结数（= 拍数，火花正好在拍点过结）。放在 Layer 里 |
| `Stamp ok x y lt s? label?` | 结果章：绿 OK! / 红 ✗。0.1 秒 2.2→0.95、0.08 秒回 1 |
| `LivesBoard n x y s? crack? blink? max=3` | 生命板（x,y = 左上角）。crack = [第几个, 0..1] 裂开弹起掉落 |
| `LifeIcon x y s? crack? blink? dead?` | 单个头盔 |
| `StageBadge n x y s? label="STAGE"` | 关卡牌 |
| `MicroCaptions captions icon="host"/"hero" inGame?` | 字幕牌：金色圆角牌 + 硬阴影 + 图标；第一句 12 帧/秒两步弹入，之后常驻只换字（宽度按最长一句定）。`captions` = `[{text, from, to}]`（秒），一般直接传 `captionsOf("NN")` |
| `textW(text, size)` | 文字宽度估算 |

## 4. 一关的外壳

```tsx
<MicroGame cmd="接住！" bpm={120} hold={0.75} dur?={关长秒} beats?={拍数} at?={口令出现秒} fuseP? hideFuse? boss?>
  <某媒介外框>…</某媒介外框>
</MicroGame>
```
= 媒介画面 + 引线（p = t/dur）+ 命令词（第一帧就在砸）。即时回放时传 `fuseP` 冻结引线。

## 5. 角色

- `<Hero x y s pose face ant? arms? look? badge="05" flip?>`：主角（局部坐标脚底 (0,0)，总高约 300）。pose：`stand pump pumpDn salute jump proud reach panic pull`；face：`neutral happy proud determined panic oh ah`；`ant` = 天线摆角，每个动作给一次衰减摆动 `sin(dt*26)*exp(-dt*6)*0.5`。三个记号：**圆头盔、天线橙球、胸牌 05**。
- `<Host x y s pose face hand press>`：秒表头主持人（总高约 470）。pose：`idle present slap shout facepalm serious cheer point press`；face：`grin cheer shout facepalm serious sly wink`；`hand` = 秒针角度（每拍 `TAU/12`）；`press` = 表冠按下。拍表冠开关：`pose:"slap", face:"shout"`，按下前 0.25 秒到按下后 0.15 秒。
- `<WhiteGlove x y a s flip?>`：白手套。
- 只有正面视图。

## 6. 媒介外框（每关一种，children 用该媒介自己的颜色 `MEDIA.*`）

| 外框 | 子组件 / 工具 | 说明 |
|---|---|---|
| `CrayonPage boil? pressure=0.8 wobble=6` | `CrayonHatch d box col gap angle w over`、`CrayonLine d col w`、`CrayonHero x y s arms face ant` | 米白纸 + 纸牙颗粒里的蜡（整层压平再筛纸牙：前面的形状自动挖空后面的蜡）+ 抖线。`boil = Math.floor(t*12)%3` 就是 12 帧/秒的线条抖动。排线故意出界 `over` 像素 |
| `InkPage seed bleed=12 over?` | `InkStroke pts w tone taper`、`InkBlot x y r seed grow tone`、`InkSplatter`、`InkDry dry`（飞白）、`Seal`（朱红印章）、`InkHero` + `InkHeroMarks`（白眼、朱红点、印章放 `over`） | 宣纸 + 湿墨（边缘被纸纤维吃开、墨池）。朱红只放在 `over` 层 |
| `Terminal on glow flicker` | `TermText text col row size inv cursor t`、`AsciiArt lines col row size color`（`@` 自动反白）、`TERM_HERO.idle/happy/oh`、`CW=16 CH=32`、`cellsOf` | 琥珀磷光：两级辉光 + 3px 扫描线 + 暗角 + 圆角屏框。中文占 2 格 |
| `PixelScreen bg` | `Px x y w h c`、`Sprite rows x y flip outline`（自动 1px 墨描边）、`Dither x y w h c level`（Bayer 4×4）、`PixelText text x y c scale shadow`（3×5 点阵，A-Z 0-9 !?.:-+）、`pixelTextW`、`PIXEL_HERO.stand/jump`、`usePixelSize()` | 横屏 240×135、竖屏 135×240 格，1 格 = 8 设计像素；c = `MEDIA.pixel` 下标。只认整数格，中文请用别的媒介写 |
| `RisoPrint kick` | `RisoPlate ink="blue"/"yellow"/"pink"`，children 是函数 `(d) => …`，形状 `fill={d(墨量)}`；`RisoHalo d r`；`RisoHero x y s arm ant` | 三块版乘法叠印（黄+粉=橙、黄+蓝=绿、蓝+粉=紫），每版自己角度的 7px 网点（蓝 15°、黄 0°、粉 75°），固定套印错位，`kick`（0..1）关键动作时版位踢开 |
| `BlueprintPage grid=40` | `BpLine d weight=thick/med/thin/hair kind=solid/center/hidden draw`、`BpText`、`BpDim a b off label`、`BpStamp x y text lt`、`BpHero x y s draw` | 深蓝纸 + 网格 + 双线图框；白线四种线宽；全页只有一个红章 |
| `SwissPage showGrid` | `useSwissGrid(cols=12) → {X(c), span, cw, m, U}`、`SwissText`、`SwissHero x y U ball arm armLen` | 12 栏、黑白 + 信号红 `#e30613`；主角 = 黑圆 + 黑矩形 + 红圆，笑点是一个元素离开网格 |

## 7. 转场和节奏

| 组件 / 函数 | 说明 |
|---|---|
| `stageCam` | 见第 2 节 |
| `SlotReels t items stops labels colors` | 老虎机：三列滚过 `items`（全画布节点，常用 `<Freeze>` 定格前几关），带拖影；`stops` = 三列停下的秒数（一拍一列），停在 `labels` 上并回弹 |
| `SpeedTile` | 滚轮停下后的色块字（老虎机内部用） |
| `TileFlip t cols rows tiles tIn tOut back label` | 翻牌：tiles 依次翻进来（0.08 秒），再按 tOut 翻面（0.12 秒）拼成 `back` |
| `ButtonInsert t hit text` | 大红按钮特写：放射速度线、手套在 hit 秒砸下、60% 白闪、横幅字 |
| `Flash level` | 白闪，最多 60% |
| `InstantReplay opts={{at, len}} caption? focus?` / `replayClock(t, opts, fps)` | 即时回放：定格 3 帧 → 0.5 倍速重放失败前一段 → 回到 at 后继续；1.4 倍推近、上下黑边，caption 用该媒介的字体 |
| `Stepped fps` | 抽帧：children 的帧按 8 / 12 / 24 帧/秒走。只包角色 |
| `LADDER.r1 / r2 / boss` | 速度阶梯：bpm、关拍数、舞台停留拍数、口令停留、角色帧率、推进/缩回时长 |
| `beatAt(bpm,k,t0)` `beatOf(bpm,t,t0)` `stepped(t,fps)` `seg` `eo` `ei` `eio` `back` `lerp` `clamp` `mulberry(seed)` `hash` `TAU` | 时间和缓动工具 |

## 8. 颜色和字体

`P`（主舞台）、`MEDIA.crayon / ink / crt / riso / pixel / blue / swiss`（各媒介）、`FONT.family`（Noto Sans CJK SC）、`FONT.display=900`、`FONT.round=700`、`LW=7`、`SH=9`。
