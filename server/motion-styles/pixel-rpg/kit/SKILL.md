# 16-bit 像素 RPG 组件库（pixel-rpg）接口

做片时在 `src/kit/pixel-rpg/`，镜头里 `import { … } from "../../kit/pixel-rpg"`。全部从 `index.ts` 导出。
单位：**原生像素**（横屏 320×180，竖屏 180×320，放大 6 倍到 1080p）；时间：**秒**（`t = frame / fps`）。

## 1. 舞台

```tsx
import { PixelStage, corridor, LUT, cyc } from "../../kit/pixel-rpg";
import { captionsOf } from "../../slate/captions";

export default function S01() {
  return (
    <PixelStage
      captions={captionsOf("01")}                          // 底部常驻对话框 = 字幕
      caption={{ skin: "snes", portrait: portraitHero("wistful") }}
      draw={({ fb, t, W, H, portrait }) => {
        corridor(fb, t, Math.round(t * 12), { x: 70 + 30 * t, pose: "walk" + cyc(t, 8, 4) });
        return { lut: LUT.faded };                         // 这一帧用哪张调色板
      }}
    />
  );
}
```

| 名字 | 类型 | 说明 |
|---|---|---|
| `PixelStage` | `{ draw, captions?, caption?, scale?, size? }` | 唯一的画布。每帧新建 `fb`（清成 `C.ink`），调用 `draw`，按返回的 `Present` 转成颜色，最近邻放大。等系统中文字体加载好才画 |
| `draw(p: PixelFrame)` | `{ fb, t, frame, fps, dur, W, H, portrait }` → `Present \| void` | 画这一帧。只用 `t` / `frame` 算，不要存跨帧状态 |
| `Present` | `{ lut?, lutB?, pick?, regions?, post?, u32?, captions? }` | `lut` 查找表（默认 `LUT.full`）；`lutB`+`pick(x,y)` 逐像素换第二张表（回涨的抖动波）；`regions` 区域换表；`post(u32,W,H)` RGB 后期（马赛克、震动）；`u32` 直接给整帧 RGB（转场）；`captions:false` 这一帧不画字幕 |
| `captions` | `Caption[]`（`{text, from, to}` 秒） | 和 `captionsOf()` 同格式。字幕框画在最上层，不受马赛克、震动影响，颜色跟这一帧的 `lut`（或 `caption.lut`） |
| `caption` | `CaptionOpts` | `skin`、`portrait`、`name`（名字牌）、`cps`、`x/y/w`、`lut`（比如画面褪色时字幕用 `LUT.full`）、`persistent`（默认 true：没句子时也留空框） |
| `snap(W, H, paint, lut)` | `→ Uint32Array` | 单独画一个画面得到 RGB，转场两边用。`paint(fb)` 可返回 `Region[]` |

## 2. 像素引擎（px.ts）

| 名字 | 说明 |
|---|---|
| `C` | 调色板编号：`ink night dslate slate steel silver white`（冷灰蓝阶）、`umber dbrown brown tan sand`、`rust clay orange amber yellow`、`crimson red hot pink rose plum`、`teal dgreen green lime`、`navy blue cyan`、`skin skinS`；**保护色** `scarf scarfD scarfL`（红）、`xc xb xw xd`（青水晶）、`gold goldD`（金） |
| `LUT.full / faded / gb4 / nes / nesKeep / c16 / c8 / c4 / c2` | 查找表：16-bit 原色 / 褪色 7 阶蓝灰 / 4 色橄榄 / 8-bit 15 色 / 8-bit 但保留保护色 / 塌缩中间级（都保留保护色） |
| `COLLAPSE` | `["full","c16","c8","c4","c2","faded"]`，塌缩一拍一级 |
| `darken(lut, f)` / `whiten(lut, f)` | 调色板步进压暗 / 提白，f 0..1 量化 4 级 |
| `GBI` | 4 色场景用的四个编号 `[ink, slate, steel, white]`，过 `LUT.gb4` 正好落在四阶 |
| `FB` | 帧缓冲：`px rect hline vline line disc dither gradV blit(spr,x,y,flip?,map?) copy get clear`，`w/h` 是尺寸 |
| `layer(w,h)` | 透明缓冲（先画窗口、片名再拷回） |
| `blitDouble(fb, half)` | 半分辨率缓冲 ×2 贴回（4 色年代） |
| `landBand(fb, paint, {y?, srcX?})` | 竖屏：在 320×180 上画，取中间一条贴到 fb 第 y 行 |
| `sprFromRows(rows, map)` | 字符画 → 精灵 `Spr {w,h,d}` |
| `presentFB(fb, lut, lutB?, pick?, regions?)` | 索引 → RGB |
| `bayer(x,y)` / `bayer8(x,y)` | 4×4 / 8×8 有序抖动阈值 0..1 |
| `hash(x,y,z)` | 确定性散列 0..1（星星、砖块、余烬） |
| `ss(a,b,x)` `eo` `eio` `clamp` `lerp` `mod` | smoothstep、easeOutQuad、easeInOutQuad、负数安全取模 |
| `cyc(t, fps, n)` | 第几帧动画（`cyc(t,8,4)` 走路四帧） |

## 3. 字（font.ts）

| 名字 | 说明 |
|---|---|
| `text(fb, s, x, y, col, shadow?, sc?)` | 画字串（拉丁像素字 + 中文像素字混排）；`col` 编号或 `(row,col)=>编号`；`shadow` 右下 1 px 投影；返回右端 x |
| `textOutlined(fb, s, x, y, col, outline, sc=2)` | 片名：8 邻域描边 + 填充 |
| `textW(s, sc?)` / `wrap(s, maxW)` / `lineH(s)` / `hasCJK(s)` | 宽度、换行（中文逐字、句读不放行首）、行高（拉丁 12 / 中文 14） |
| 字符 | 拉丁大小写、数字、`. , ! ? ' - : / × · ( ) = + % ♥ ▶ ▼`；其他字符（中文、全角标点）用系统字体 12 px 粗体二值化 |

拉丁字的 y 是大写字母顶；中文字形比它高出 3 px、约 11 px 高。

## 4. 光（light.ts）

| 名字 | 说明 |
|---|---|
| `LIGHT[i]` / `DARK[i]` | 编号沿色带亮一级 / 暗一级 |
| `glow(fb, cx, cy, R, k=1, sy=1)` | Bayer 光晕：提亮 1～2 级 |
| `shade(fb, x, y, w, h, f)` | Bayer 压暗一级 |
| `shaft(fb, x0, y0, y1, w=18, slope=.62)` | 斜向棋盘格光束（月光、窗光） |
| `torch(fb, x, y, t, lit)` / `torchGlow(...)` | 火把（12 fps 四帧）和它的光晕（先画完所有东西再叠光晕） |
| `warmLight(fb, fx, fy, R)` | 低色深的火光：绿→棕→锈红重映射 |
| `shadowBlob(fb, cx, y, r)` | 脚下影子 |

## 5. 角色和头像（sprites.ts、portraits.ts）

| 名字 | 说明 |
|---|---|
| `drawChar(id, pose, {t, flat?, scarf?, wind?})` | 骨架角色 → `Spr`（48×48，原点 `ox,oy` 是脚底中心）。贴图：`fb.blit(s, x - s.ox, floorY - s.oy, flip)`；`flip` = 面向左。`flat` 去高光阶（8-bit） |
| 角色 id | `"hero"`（刺猬短发、蓝衣、佩剑、呆毛、肩甲）、`"mage"`（齐耳短发、绿袍、长杖）。`defineChar(id, CharDef)` 换头型和材质就是新角色；`defineMat(name, [描线,暗,中,亮])` 加材质 |
| 姿势 | `idle breathe walk0..3 ready attack hurt lookup push grip cast kneel sit sitlean`（侧面）、`front back backlook backbreathe backpush backwalk0..1` |
| `scarfTail(fb, x, y, t, wind, dir, len)` / `scarfTailBack(...)` | 围巾尾巴（侧面 / 背面），8 fps 三帧步进；默认保护红 |
| `kidHero(f)` `kidMage(f)` `kidMagePoint()` | 4 色年代小孩（10×13，两帧走） |
| `portraitHero(expr, recolor?)` | 32×32 头像，`neutral wistful smile sad determined`；`recolor` 字符→编号换色（`h` 头发、`f` 皮肤、`r` 围巾、`t` 衣服） |
| `portraitMage(expr)` / `portraitMage8()` | 同伴头像（16-bit / 8-bit 24×24） |
| `miniHeads.hero / .mage` | 7×7 迷你头像（存档位） |

## 6. 道具（props.ts）

`crystal(frame, gold?)` 旋转水晶精灵（8 帧 = 90°，`cyc(t,8,8)`）；`halo(fb, cx, cy, R, k)` 保护青抖动光环；`pedestal(fb, cx, by)` 石台；`door(fb, x0, y0, w, h, open, t)` 嵌板石门（扇形门楣、楔石、门钉、门环、符文环，`open` 中缝透光）。

## 7. 界面（ui.ts）

| 名字 | 说明 |
|---|---|
| `win(fb, x, y, w, h, skin)` | 窗口。`skin`：`"snes"` 蓝渐变 + 墨/白/银边（16-bit、现在）、`"nes"` 黑底白框（8-bit）、`"gb"` 浅底深框（4 色） |
| `dialog(fb, {skin, portrait, name, text, t, cps, x, y, w, open?})` | 对话框：默认贴底，宽 = 画面宽 − 16，高 ≥ 42，按行数长高；t 从 0 起先用 `OPEN`（0.25 秒）从中线按整数像素长开，长开后逐字打出、▼ 闪烁（`open:false` 不做展开，常驻框用）。返回 `{x,y,w,h,n,total}` |
| `captionBox(fb, caps, t, opts)` | 字幕版对话框（PixelStage 的 `captions` 就是它）：第一句出现时长开一次，之后常驻只换字 |
| `battleMsg(fb, s, t, skin?)` | 顶部战报窗，居中；前 0.2 秒从中线长开再出字 |
| `menu(fb, x, y, items, cursor, t, {pressed, bob, w})` | 菜单 + 手形光标；`items` 字符串或 `{label, dim}`；`cursor` 小数 = 移动中 |
| `hand(fb, x, y, t, bob)` / `saveMenu(fb, x, y, t, pressed)` | 光标 / SAVE·QUIT 小菜单 |
| `fileList(fb, files: SaveFile[], cursor, t, {title, newLabel, newThumb, newLut, bob, x, y})` | 存档位列表，返回缩略图 `Region[]`（交给 `regions`） |
| `statusWin(fb, x, y, rows: StatusRow[], w=150)` | 队伍状态：`{name, lv, hp:[cur,max], mp, ko}`；`ko` 名字变灰、条变 `---` |
| `bar(fb, x, y, label, f, c1, c2, bw)` | 一条数值条 |
| `savingWin(fb, f, t, x, y)` / `saveCompleteWin(fb, t, label, x, y)` | 存档进度 / 完成 |
| `levelUp(fb, x, y, stats: Stat[], t, title)` | 升级窗：`{label, from, to}`，数值错开 0.25 秒跳到目标，涨了的出 `+n` |
| `itemGet(fb, label, t, icon?)` | 获得道具：中央窗口 0.3 秒滑入 + 闪光 |
| `sparkle(fb, x, y, t, ph)` | 像素闪光星 |
| `slideIn(fb, t, draw, dir, dist, dur=.3)` | 任意窗口整数像素滑入 |

## 8. 环境（scenes.ts）

| 名字 | 说明 |
|---|---|
| `corridor(fb, t, cam, hero, {floor})` | 夜里的柱廊横卷：远墙拱窗 + 月亮（0.35×）、月光束、柱廊 + 横幅 + 火把（0.7×）、透视石板地（1×）、前景黑柱（1.6×）；世界 x≈331 有存档水晶和石台，≈297 远处有大门。`hero {x, pose, who, flare, wind}`（x 是世界坐标），`cam` 0～99 |
| `CORR` | `{crystalX: 331, heroStop: 295}` |
| `doorScene(fb, t, camY, {open, torch, runes, hero, floor})` | 大门正面：门高 452，`camY` 负数 = 镜头上移（-386 到顶看见玫瑰窗）；`torch` 0..1 火把自下而上点燃；`hero.y` 是脚底世界 y，`sil` 溶成白剪影 |
| `village(t, lt, {walkEnd, sunAt})` → `FB(160×90)` | 4 色村庄（半分辨率），两个小孩向右走、登坡、指太阳；`blitDouble` 贴回，过 `LUT.gb4` |
| `campfire(fb, t, lt, {starAt, wrapAt})` | 8-bit 篝火夜：星、月、松林剪影、圆木凳、两人坐着、暖光重映射；过 `LUT.nes` |
| `battle(fb, t, lt, BattleState)` / `BATTLE` | 黄昏废墟战场：影兽（左）、队伍（右朝左）、护盾 `ward`、蓄力 `charge`、光束 `beam`、KO 闪烁 `blink` |
| `battleUI(fb, allyHp, allyKO, heroHp)` / `setPartyNames(a, b)` | 底部 HP 窗 + FIGHT/MAGIC/ITEM/RUN |
| `thumbVillage / thumbCamp / thumbBattle / thumbNow(fb, x, y)` | 40×22 缩略图 |
| `titleCard(fb, alpha, lines, y0, col?)` | 片名：2 倍像素字、描边、逐行渐变，按 Bayer 显现（alpha 0..1） |
| `endCard(fb, t, lt, {title, prompt, line1, line2, scarf})` | 片尾卡：星空、旋转水晶、金色片名、闪烁的 ▶ 提示 |

村庄、篝火、战斗按 320×180 排；竖屏用 `landBand`。走廊、大门、片名、对话框、窗口按 `fb.w / fb.h` 自适应。

## 9. 转场和后期（fx.ts）

全部作用在 RGB 缓冲上，两边先用 `snap()` 画好，返回 `{ u32 }`。

| 名字 | 说明 |
|---|---|
| `thumbExpand(a, b, W, H, u, rect)` | B 从缩略图矩形放大到全屏 + 马赛克 10→1（u 0..1，0.75 秒） |
| `mosaicCross(a, b, W, H, u, peak=16)` | 马赛克交叉，峰值切换（0.8 秒） |
| `mosaic(u32, W, H, n)` | 原地马赛克（放在 `post` 里） |
| `encounterSwirl(a, W, H, u)` | 遇敌旋涡 → 白（0.8 秒；后 40% 用 Bayer 阈值连续溶白），之后硬切 |
| `shake(u32, W, H, dt, amp)` | 屏幕震动（放在 `post`；dt = 撞击后秒数） |
| `floodPick(cx, cy, R, soft)` / `wipePick(W, u)` | 回涨 / 扫过的抖动波：`{ lut: LUT.faded, lutB: LUT.full, pick: floodPick(...) }` |
| `dissolve(a, b, W, H, u)` / `solid(W, H, white)` | Bayer 溶解 / 纯白纯黑 |
